// Ô soạn nhận xét có định dạng: đậm, nghiêng, danh sách, liên kết, ảnh (dán, kéo thả hoặc chọn). Kết quả là cây của RichText.
'use strict';

const COMMENT_IMAGE_WIDTH = 640;

// Nội dung ô soạn (DOM) → cây RichText. Chỉ lấy những gì RichText hiểu; mọi thứ khác bị bỏ.
function commentBlocks(editor) {
  const blocks = [];
  let line = [];
  const flush = () => { if (line.length) blocks.push({ t: 'p', c: line }); line = []; };
  const styleOf = (node, style) => {
    const next = { ...style };
    const tag = node.tagName, css = node.style || {};
    if (tag === 'B' || tag === 'STRONG' || css.fontWeight === 'bold' || +css.fontWeight >= 600) next.b = true;
    if (tag === 'I' || tag === 'EM' || css.fontStyle === 'italic') next.i = true;
    if (tag === 'A') next.h = node.getAttribute('href') || undefined;
    return next;
  };
  const BLOCK = /^(DIV|P|H[1-6]|BLOCKQUOTE|PRE|FIGURE)$/;
  // Mục danh sách chỉ gồm chữ: khối con trong mục được ngăn bằng xuống dòng.
  function text(node, style, out) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) { if (child.nodeValue) out.push({ s: child.nodeValue.replace(/ /g, ' '), ...style }); continue; }
      if (child.nodeType !== 1 || child.tagName === 'IMG') continue;
      if (child.tagName === 'BR') { out.push({ s: '\n', ...style }); continue; }
      if (BLOCK.test(child.tagName) && out.length) out.push({ s: '\n', ...style });
      text(child, styleOf(child, style), out);
    }
  }
  function walk(node, style) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) { if (child.nodeValue) line.push({ s: child.nodeValue.replace(/ /g, ' '), ...style }); continue; }
      if (child.nodeType !== 1) continue;
      const tag = child.tagName;
      if (tag === 'BR') { line.push({ s: '\n', ...style }); continue; }
      if (tag === 'IMG') { flush(); blocks.push({ t: 'img', s: child.getAttribute('src') || '' }); continue; }
      if (tag === 'UL' || tag === 'OL') {
        flush();
        const items = [...child.children].filter((item) => item.tagName === 'LI').map((item) => { const out = []; text(item, style, out); return out; });
        blocks.push({ t: tag.toLowerCase(), i: items });
        continue;
      }
      const isBlock = BLOCK.test(tag);
      if (isBlock) flush();
      walk(child, styleOf(child, style));
      if (isBlock) flush();
    }
  }
  walk(editor, {});
  flush();
  return RichText.clean(blocks);
}

// Thanh công cụ và ô soạn; nội dung nháp (cây RichText) được dựng lại bằng RichText.html nên không nhận HTML lạ.
function commentEditorHtml(draft) {
  const button = (action, label, shown, extra = '') => `<button type="button" class="icon-btn sm" data-rt="${action}" title="${label}" aria-label="${label}" ${extra}>${shown}</button>`;
  return `<div class="tl-rt" data-pc-editor>
    <div class="tl-rt-bar" role="toolbar" aria-label="Định dạng nhận xét">
      ${button('bold', 'Đậm (Ctrl+B)', '<b>B</b>')}${button('italic', 'Nghiêng (Ctrl+I)', '<i>I</i>')}
      ${button('ul', 'Danh sách gạch đầu dòng', '•')}${button('ol', 'Danh sách đánh số', '1.')}
      ${button('link', 'Chèn liên kết', '🔗')}${button('image', 'Chèn ảnh', '🖼')}
    </div>
    <form class="tl-rt-link" hidden><input type="url" name="url" maxlength="${RichText.LIMITS.link}" placeholder="https://" aria-label="Địa chỉ liên kết (HTTPS)" required><button class="btn">Chèn</button><button type="button" class="btn ghost" data-rt="link-cancel">Huỷ</button></form>
    <div class="tl-rt-edit" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Viết nhận xét" data-placeholder="Viết bình luận… (dán ảnh bằng Ctrl+V)">${RichText.html(draft, { editing: true })}</div>
    <button type="button" class="btn" data-pc-send>Gửi</button>
  </div>`;
}

// onChange(cây hoặc null) khi nội dung đổi; onSend(cây) khi bấm Gửi hoặc Ctrl+Enter.
function mountCommentEditor(box, { onChange, onSend }) {
  const edit = $('.tl-rt-edit', box), linkForm = $('.tl-rt-link', box);
  let saved = null; // vị trí con trỏ lúc mở ô nhập liên kết hoặc hộp chọn ảnh
  const changed = () => onChange(commentBlocks(edit));
  const remember = () => { const selection = getSelection(); saved = selection.rangeCount && edit.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null; };
  const restore = () => {
    edit.focus();
    if (!saved) return;
    const selection = getSelection();
    selection.removeAllRanges(); selection.addRange(saved);
  };
  const command = (name) => { edit.focus(); document.execCommand(name); changed(); };

  async function insertImage(file) {
    if ($$('img', edit).length >= RichText.LIMITS.images) return toast(`Mỗi nhận xét tối đa ${RichText.LIMITS.images} ảnh.`, true);
    try {
      const data = await shrinkImage(file, COMMENT_IMAGE_WIDTH, RichText.LIMITS.image);
      restore();
      document.execCommand('insertImage', false, data);
      changed();
    } catch (error) { toast(error.message || 'Không đọc được ảnh.', true); }
  }
  const imageOf = (transfer) => [...(transfer?.files || [])].find((file) => /^image\//.test(file.type));

  box.addEventListener('mousedown', (event) => { if (event.target.closest('.tl-rt-bar')) event.preventDefault(); }); // giữ vùng chọn trong ô soạn
  box.onclick = (event) => {
    const action = event.target.closest('[data-rt]')?.dataset.rt;
    if (!action) return;
    if (action === 'bold' || action === 'italic') return command(action);
    if (action === 'ul') return command('insertUnorderedList');
    if (action === 'ol') return command('insertOrderedList');
    if (action === 'link') { remember(); linkForm.hidden = !linkForm.hidden; if (!linkForm.hidden) $('input', linkForm).focus(); return; }
    if (action === 'link-cancel') { linkForm.hidden = true; return restore(); }
    if (action === 'image') {
      remember();
      const input = document.createElement('input');
      input.type = 'file'; input.accept = 'image/*';
      input.onchange = () => { if (input.files[0]) insertImage(input.files[0]); };
      input.click();
    }
  };
  linkForm.onsubmit = (event) => {
    event.preventDefault();
    const url = RichText.link($('input', linkForm).value.trim());
    if (!url) return toast('Hãy nhập địa chỉ HTTPS hợp lệ.', true);
    linkForm.hidden = true; linkForm.reset();
    restore();
    if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`);
    else document.execCommand('createLink', false, url);
    changed();
  };
  edit.oninput = changed;
  // Dán: ảnh thành ảnh trong nhận xét, còn lại chỉ nhận chữ thường để không kéo theo định dạng lạ.
  edit.onpaste = (event) => {
    event.preventDefault();
    const image = imageOf(event.clipboardData);
    if (image) return void insertImage(image);
    const text = event.clipboardData?.getData('text/plain');
    if (text) document.execCommand('insertText', false, text);
  };
  edit.ondrop = (event) => {
    event.preventDefault();
    const image = imageOf(event.dataTransfer);
    if (image) insertImage(image);
  };
  edit.ondragover = (event) => event.preventDefault();
  edit.onkeydown = (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const blocks = commentBlocks(edit);
      if (blocks) onSend(blocks);
    }
  };
  $('[data-pc-send]', box).onclick = () => { const blocks = commentBlocks(edit); if (blocks) onSend(blocks); };
  return { focus: () => edit.focus() };
}
