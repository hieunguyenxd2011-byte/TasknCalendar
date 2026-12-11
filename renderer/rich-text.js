// Văn bản định dạng của nhận xét: đậm, nghiêng, liên kết, danh sách, ảnh (dùng chung cho giao diện, máy chủ và kiểm thử bằng Node).
// Dữ liệu là cây JSON chứ không phải HTML, nên không thể chứa thẻ hay mã chạy được:
//   [{ t: 'p', c: [{ s: 'chữ', b: true, i: true, h: 'https://…' }] }, { t: 'ul' | 'ol', i: [[run…], …] }, { t: 'img', s: 'data:image/…' }]
(function (root) {
  'use strict';
  // Giới hạn để mỗi thẻ vẫn đồng bộ được qua máy chủ (tối đa 256.000 ký tự cho cả thẻ).
  const LIMITS = { blocks: 100, runs: 200, items: 100, text: 2000, images: 3, image: 60000, link: 500 };
  const IMAGE = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
  const list = (value) => (Array.isArray(value) ? value : []);

  function link(value) {
    if (typeof value !== 'string' || value.length > LIMITS.link) return null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }

  function runs(value, budget) {
    const out = [];
    for (const run of list(value).slice(0, LIMITS.runs)) {
      const s = (typeof run?.s === 'string' ? run.s.replace(/\r/g, '') : '').slice(0, Math.max(0, budget.text));
      if (!s) continue;
      budget.text -= s.length;
      const href = link(run.h);
      out.push({ s, ...(run.b ? { b: true } : {}), ...(run.i ? { i: true } : {}), ...(href ? { h: href } : {}) });
    }
    return out.some((run) => run.s.trim()) ? out : [];
  }

  // Chỉ giữ phần hợp lệ. Trả về null nếu không còn gì.
  function clean(value) {
    const budget = { text: LIMITS.text, images: LIMITS.images };
    const blocks = [];
    for (const block of list(value).slice(0, LIMITS.blocks)) {
      if (block?.t === 'p') {
        const c = runs(block.c, budget);
        if (c.length) blocks.push({ t: 'p', c });
      } else if (block?.t === 'ul' || block?.t === 'ol') {
        const items = list(block.i).slice(0, LIMITS.items).map((item) => runs(item, budget)).filter((item) => item.length);
        if (items.length) blocks.push({ t: block.t, i: items });
      } else if (block?.t === 'img' && budget.images > 0 && typeof block.s === 'string' && block.s.length <= LIMITS.image && IMAGE.test(block.s)) {
        budget.images--;
        blocks.push({ t: 'img', s: block.s });
      }
    }
    return blocks.length ? blocks : null;
  }

  const line = (items) => items.map((run) => run.s).join('');
  // Bản chữ thường, dùng khi hiện ở nơi không có định dạng.
  const plain = (blocks) => list(blocks).map((block) => {
    if (block.t === 'img') return '[Ảnh]';
    if (block.t === 'p') return line(block.c);
    return block.i.map((item, index) => (block.t === 'ol' ? `${index + 1}. ` : '• ') + line(item)).join('\n');
  }).join('\n');

  const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function inline(items) {
    return items.map((run) => {
      let out = escape(run.s).replace(/\n/g, '<br>');
      if (run.i) out = `<i>${out}</i>`;
      if (run.b) out = `<b>${out}</b>`;
      if (run.h) out = `<a href="${escape(run.h)}" target="_blank" rel="noopener noreferrer">${out}</a>`;
      return out;
    }).join('');
  }
  // HTML an toàn từ cây đã làm sạch. editing: dùng trong ô soạn; coverKey: thêm nút "Dùng làm bìa" dưới mỗi ảnh.
  function html(blocks, { editing = false, coverKey = null } = {}) {
    return list(blocks).map((block, index) => {
      if (block.t === 'p') return `<p>${inline(block.c)}</p>`;
      if (block.t === 'img') {
        const image = `<img src="${escape(block.s)}" alt="Ảnh">`;
        if (editing) return `<p>${image}</p>`;
        return `<figure class="tl-rt-fig">${image}${coverKey === null ? '' : `<button type="button" class="btn ghost" data-pc-cover-from="${escape(coverKey)}:${index}">Dùng làm bìa</button>`}</figure>`;
      }
      return `<${block.t}>${block.i.map((item) => `<li>${inline(item)}</li>`).join('')}</${block.t}>`;
    }).join('');
  }

  const api = { LIMITS, link, clean, plain, html };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RichText = api;
})(typeof window !== 'undefined' ? window : globalThis);
