// Cửa sổ chi tiết thẻ kiểu Trello: tiêu đề, thành viên, nhãn, ngày, mô tả, checklist, bìa, liên kết, tệp, nhận xét.
'use strict';

// Ảnh bìa tối đa ngần này ký tự (khớp COVER_LIMIT trong src/projectsvc.js).
const COVER_LIMIT_CHARS = 90000;
const commentTime = (value) => { const date = new Date(value); return Number.isNaN(+date) ? '' : `${date.getDate()}/${date.getMonth() + 1}/${date.getFullYear()} ${hhmm(date)}`; };

// Tệp đính kèm là tên hoặc đường dẫn. "D:\…" thì mở được trên máy Windows.
const fileName = (value) => String(value).replace(/[\\/]+$/, '').split(/[\\/]/).pop() || String(value);
const isLocalPath = (value) => /^[a-z]:[\\/]/i.test(value);
function fileRow(item, index) {
  const value = String(item?.path || '');
  if (!value) return '';
  const name = fileName(value);
  const act = (type, label) => `<button type="button" class="btn ghost" data-pc-file="${type}" data-pc-index="${index}">${label}</button>`;
  return `<div class="pc-file"><div><b>${esc(name)}</b>${name === value ? '' : `<small>${esc(value)}</small>`}</div>
    <span>${isLocalPath(value) ? `<span class="pc-win">${act('open', 'Mở')}${act('reveal', 'Mở thư mục')}</span>` : ''}${act('copy', 'Chép')}<button type="button" class="icon-btn sm" data-pc-remove="files" data-pc-index="${index}" aria-label="Gỡ tệp" title="Gỡ khỏi thẻ (không xoá tệp)">×</button></span></div>`;
}
// Thư mục của dự án đã gắn trong Kho tri thức, làm chỗ mở đầu khi chọn tệp.
async function projectFolder(listId) {
  const info = await ipc('kb:info').catch(() => null);
  return info?.shelves.find((shelf) => shelf.id === 'projects')?.niches.find((niche) => niche.list === listId && !niche.missing)?.path || '';
}

function openProjectCard(task, list, focusItem) {
  if (!task) return;
  let saving = false, editingNotes = false;
  const taskId = task.id, listId = list.id;
  const drafts = { notes: null, comment: null, check: {} }; // comment: nháp nhận xét (cây RichText)
  // check: bản nháp ô thêm mục, theo mã danh sách
  let addingTo = null; // mã danh sách đang mở ô thêm mục
  let editingItem = null; // mục việc đang sửa tại chỗ: { at, index, text }
  let drawing = false, dragging = false, pointerDown = false;
  let textSave = Promise.resolve(); // lần lưu chữ vừa sửa; thao tác khác trên danh sách chờ nó xong
  const find = () => S.local.tasks.find((entry) => entry.id === taskId && entry.listId === listId);
  const board = () => projectLists().find((entry) => entry.id === listId);

  modal('<div class="tl-card-body"></div>', (m) => {
    m.classList.add('project-card-modal');
    const root = $('.tl-card-body', m);

    function draw() {
      const current = find(), owner = board();
      if (!current || !owner) { closeModal(); return; }
      if (dragging) return; // đang kéo thì không vẽ lại, thả xong mới vẽ
      const meta = current.project || {};
      const members = ProjectStats.members(current), labels = cardItems(meta.labels), lists = ProjectStats.checklists(current);
      const links = cardItems(meta.links), files = cardItems(meta.files), comments = cardItems(meta.comments);
      const image = safeImage(meta.cover), color = safeColor(meta.cover);
      const scheduled = projectDate(current.due);
      const remove = (type, index, name) => `<button type="button" class="icon-btn sm" data-pc-remove="${type}" data-pc-index="${index}" aria-label="${name}" title="${name}">×</button>`;
      // Mỗi mục: tay nắm để kéo, ô đánh dấu, chữ (bấm để sửa tại chỗ), ngày, nút gỡ.
      const today = ymd(new Date());
      // Hai ô ngày trong suốt nằm trên nhãn: bấm vào là mở bảng chọn ngày (bảng có nút Gỡ ngày).
      // `min`/`max` làm mờ những ngày khiến bắt đầu rơi sau hạn chót.
      const itemDates = (item, key) => {
        const start = projectDate(item.start) ? item.start : '', end = projectDate(item.date) ? item.date : '';
        const chip = (field, day, name, short, limit, late) => `<span class="pc-date ${day ? 'set' : ''} ${late ? 'late' : ''}" title="${name}${day ? '' : ' (chưa đặt)'}"><span aria-hidden="true">${day ? ganttDay(day, today) : short}</span><input type="date" data-clearable data-pc-item-date="${key}" data-field="${field}" value="${day}" ${limit} aria-label="${name} của mục: ${esc(item.text)}"></span>`;
        return `<span class="pc-dates ${start || end ? 'set' : ''}">${chip('start', start, 'Ngày bắt đầu', '◷ Bắt đầu', end ? `max="${end}"` : '', false)}<i aria-hidden="true">→</i>${chip('date', end, 'Hạn chót', '◷ Hạn', start ? `min="${start}"` : '', end && !item.done && end < today)}</span>`;
      };
      const itemRow = (item, at, index) => {
        const key = `${at}:${index}`;
        const text = editingItem?.at === at && editingItem.index === index
          ? `<textarea data-pc-edit rows="1" maxlength="300" aria-label="Sửa mục việc">${esc(editingItem.text)}</textarea>`
          : `<button type="button" class="pc-item-text ${item.done ? 'done' : ''}" data-pc-item-edit="${key}" title="Bấm để sửa, kéo để đổi chỗ">${esc(item.text)}</button>`;
        return `<div class="project-detail-row pc-item" data-pc-item="${key}"><span class="pc-grip" aria-hidden="true">⠿</span><input type="checkbox" data-pc-check="${key}" aria-label="Đánh dấu: ${esc(item.text)}" ${item.done ? 'checked' : ''}>${text}${itemDates(item, key)}<button type="button" class="pc-item-time" data-pc="item-time" data-pc-item-time="${key}" aria-label="Khung giờ trên lịch · ${esc(item.text)}" title="Xem hoặc thêm khung giờ">${item.sessions?.length ? item.sessions.length + ' khung' : item.time ? esc(item.time) : '+ Giờ'}</button><button type="button" class="icon-btn sm" data-pc-item-remove="${key}" aria-label="Gỡ mục" title="Gỡ mục">×</button></div>`;
      };
      const checklistBlock = (entry, at) => {
        const finished = entry.items.filter((item) => item.done).length, percent = ProjectStats.percent(finished, entry.items.length);
        return `<section class="tl-checklist">
          <div class="tl-checklist-head"><span class="tl-check-icon" aria-hidden="true">☑</span>
            <input class="tl-check-name" data-pc-list-title="${at}" maxlength="100" aria-label="Tên danh sách việc" value="${esc(entry.title)}">
            <button type="button" class="btn ghost" data-pc-list-remove="${at}">Xoá</button></div>
          <div class="tl-check-progress"><span>${percent}%</span><progress max="100" value="${percent}" aria-label="Tiến độ ${esc(entry.title)}" title="${finished}/${entry.items.length}"></progress></div>
          <div class="pc-items" data-pc-items="${at}">${entry.items.map((item, index) => itemRow(item, at, index)).join('')}</div>
          ${addingTo === entry.id
    ? `<form class="project-detail-form" data-pc-form="check" data-cl="${esc(entry.id)}"><input name="value" maxlength="300" aria-label="Mục việc mới" placeholder="Thêm một mục" value="${esc(drafts.check[entry.id] || '')}"><button class="btn ghost">Thêm</button><button type="button" class="btn ghost" data-pc-add-cancel>Huỷ</button></form>`
    : `<button type="button" class="btn ghost tl-check-add" data-pc-add="${at}">Thêm một mục</button>`}
        </section>`;
      };
      const scroll = m.scrollTop;
      drawing = true; // thay cả giao diện làm ô đang sửa mất tiêu điểm: không phải người dùng rời ô
      root.innerHTML = `
        ${image ? `<img class="tl-detail-cover" src="${esc(image)}" alt="Ảnh bìa">` : color ? `<div class="tl-detail-cover plain" style="background:${color}"></div>` : ''}
        <header class="tl-detail-top">
          <button type="button" class="icon-btn sm" data-pc="close" title="Đóng thẻ" aria-label="Đóng thẻ">×</button>
        </header>
        <div class="tl-detail-title">
          <button type="button" class="tl-check ${current.done ? 'on' : ''}" data-pc="done" aria-pressed="${!!current.done}" title="${current.done ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}">✓</button>
          <input type="text" data-pc-title maxlength="160" aria-label="Tiêu đề thẻ" value="${esc(current.title)}">
        </div>
        ${parentProgressLabel(current) ? `<p class="pc-parent-progress">${esc(parentProgressLabel(current))}</p>` : ''}
        <div class="tl-detail-grid">
          <main>
            <div class="tl-detail-actions">
              <button type="button" class="btn ghost" data-pc="members">👤 Thành viên</button>
              <button type="button" class="btn ghost" data-pc="labels">🏷 Nhãn</button>
              <button type="button" class="btn ghost" data-pc="dates">◷ Ngày</button>
              <button type="button" class="btn ghost" data-pc="checklist">☑ Việc cần làm</button>
              <button type="button" class="btn ghost" data-pc="cover">▣ Bìa</button>
              <button type="button" class="btn ghost" data-pc="link">📎 Đính kèm</button>
            </div>
            <div class="tl-detail-facts">
              ${members.length ? `<div><h4>Thành viên</h4><div class="tl-avatars">${members.map(avatar).join('')}</div></div>` : ''}
              ${labels.length ? `<div><h4>Nhãn</h4><div class="project-card-labels">${labels.map(projectLabel).join('')}</div></div>` : ''}
              ${meta.start || meta.deadline ? `<div><h4>Ngày</h4>${dateBadge(current)}</div>` : ''}
              ${current.priority === 'high' ? '<div><h4>Ưu tiên</h4><span class="tag high">Cao</span></div>' : ''}
              ${scheduled && (current.time || current.due !== meta.deadline) ? `<div><h4>Trên lịch</h4><button type="button" class="project-link" data-pc="calendar">${esc(previewDay.format(scheduled) + (current.time ? ' · ' + current.time : ''))}</button></div>` : ''}
            </div>
            <section><div class="project-detail-heading"><h3>≡ Mô tả</h3>${editingNotes || !current.notes ? '' : '<button type="button" class="btn ghost" data-pc="edit-notes">Chỉnh sửa</button>'}</div>
              ${editingNotes ? `<textarea data-pc-notes rows="6" aria-label="Mô tả">${esc(drafts.notes ?? current.notes)}</textarea>
                <div class="tl-inline"><button type="button" class="btn" data-pc="save-notes">Lưu</button><button type="button" class="btn ghost" data-pc="cancel-notes">Huỷ</button></div>`
        : current.notes ? `<p class="project-description">${esc(current.notes)}</p>` : '<button type="button" class="tl-placeholder" data-pc="edit-notes">Thêm mô tả chi tiết hơn…</button>'}
            </section>
            ${links.length ? `<section><h3>📎 Liên kết đính kèm</h3>${links.map((item, index) => {
    const url = shortcutUrl(item?.url);
    return url ? `<div class="project-detail-row"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${remove('links', index, 'Gỡ liên kết')}</div>` : '';
  }).join('')}</section>` : ''}
            ${files.length ? `<section><h3>📁 Tệp và đường dẫn</h3>${files.map(fileRow).join('')}</section>` : ''}
            ${lists.map(checklistBlock).join('')}
          </main>
          <aside>
            <h3>💬 Nhận xét</h3>
            ${commentEditorHtml(drafts.comment)}
            <ul class="tl-comments">${comments.map((comment, index) => ({ comment, index })).reverse().map(({ comment, index }) => `<li><div class="tl-rt-body">${RichText.html(comment.rich, { coverKey: index }) || `<p>${esc(comment.text)}</p>`}</div><small>${esc(commentTime(comment.at))}</small>${remove('comments', index, 'Xoá nhận xét')}</li>`).join('')}</ul>
            <div class="project-detail-actions">
              <button type="button" class="btn ghost" data-pc="edit">Sửa đầy đủ (lịch, giờ, màu…)</button>
              <button type="button" class="btn ghost" data-pc="archive">Lưu trữ thẻ</button>
              <button type="button" class="btn danger" data-pc="delete">Xoá thẻ</button>
            </div>
          </aside>
        </div>`;
      drawing = false;
      m.scrollTop = scroll;
      const field = $('[data-pc-edit]', root);
      if (field) { fitItem(field); field.focus({ preventScroll: true }); field.setSelectionRange(field.value.length, field.value.length); }
      mountCommentEditor($('[data-pc-editor]', root), { onChange: (blocks) => { drafts.comment = blocks; }, onSend: sendComment });
    }

    async function patch(change, projectChange) {
      const current = find();
      if (saving || !current) return false;
      saving = true;
      m.setAttribute('aria-busy', 'true');
      try {
        const saved = await saveTask({ ...current, ...change, project: { ...current.project, ...projectChange } });
        return !!saved;
      } finally {
        saving = false;
        m.removeAttribute('aria-busy');
        if (m.isConnected) draw();
      }
    }
    const project = (change) => patch({}, change);
    // Gửi nhận xét: nháp được giữ lại nếu lưu không được.
    async function sendComment(blocks) {
      drafts.comment = null;
      const saved = await addItem('comments', { rich: blocks, at: new Date().toISOString() }, 60);
      if (!saved) drafts.comment = blocks;
      if (m.isConnected) { draw(); $('.tl-rt-edit', m)?.focus(); }
    }
    // Ảnh dán hoặc chọn làm bìa thẻ (thu nhỏ để vẫn đồng bộ được).
    async function setCover(file) {
      try {
        const cover = await shrinkImage(file, 520, COVER_LIMIT_CHARS);
        if (await project({ cover })) toast('Đã đặt ảnh làm bìa.');
      } catch (error) { toast(error.message || 'Không đọc được ảnh.', true); }
    }
    // Dán ảnh (Ctrl+V) ở bất cứ đâu trong thẻ, trừ các ô đang gõ, thì ảnh trở thành bìa.
    const onPaste = (event) => {
      if (!m.isConnected) return document.removeEventListener('paste', onPaste, true);
      if (event.target.closest?.('[contenteditable], input, textarea, select')) return;
      const file = [...(event.clipboardData?.files || [])].find((entry) => /^image\//.test(entry.type));
      if (!file) return;
      event.preventDefault();
      setCover(file);
    };
    document.addEventListener('paste', onPaste, true);
    const saveLists = (change) => {
      const next = ProjectStats.checklists(find()).map((entry) => ({ ...entry, items: entry.items.map((item) => ({ ...item })) }));
      return change(next) === false ? Promise.resolve(false) : project({ checklists: next });
    };
    const editLists = async (change) => { await textSave; return saveLists(change); };
    const fitItem = (field) => { field.style.height = 'auto'; field.style.height = field.scrollHeight + 2 + 'px'; };
    // Lưu chỉ khi đã nhả chuột, để cú bấm làm rời ô (sang mục khác, ô đánh dấu, nút ×) không bị vẽ lại nuốt mất.
    const released = () => new Promise((done) => {
      if (!pointerDown) return done();
      const up = () => { window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); setTimeout(done); };
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
    });
    function commitItem(field) {
      const edit = editingItem;
      if (!edit) return;
      editingItem = null;
      const text = edit.text.replace(/\s*\n\s*/g, ' ').trim();
      const item = ProjectStats.checklists(find())[edit.at]?.items[edit.index];
      if (!item || !text || text === item.text) {
        // Không đổi gì: chỉ trả dòng này về chữ, không vẽ lại cả thẻ.
        const label = document.createElement('button');
        label.type = 'button';
        label.className = 'pc-item-text' + (item?.done ? ' done' : '');
        label.dataset.pcItemEdit = `${edit.at}:${edit.index}`;
        label.textContent = item?.text || '';
        field.replaceWith(label);
        return;
      }
      field.readOnly = true;
      textSave = released().then(() => saveLists((next) => (next[edit.at]?.items[edit.index] ? void (next[edit.at].items[edit.index].text = text) : false))).catch(() => {});
    }
    // Kéo một mục lên xuống (kể cả sang danh sách khác trong thẻ). Chuột kéo ở đâu trên dòng cũng được, cảm ứng kéo bằng tay nắm.
    function startDrag(row, start) {
      let scroller = row.parentElement;
      while (scroller && scroller !== document.body && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
      const move = (event) => {
        if (event.pointerId !== start.pointerId) return;
        if (!dragging) {
          if (Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5) return;
          dragging = true;
          row.classList.add('dragging');
          m.classList.add('pc-sorting');
        }
        event.preventDefault();
        if (scroller && scroller !== document.body) {
          const box = scroller.getBoundingClientRect();
          if (event.clientY < box.top + 36) scroller.scrollTop -= 14;
          else if (event.clientY > box.bottom - 36) scroller.scrollTop += 14;
        }
        const under = document.elementFromPoint(event.clientX, event.clientY);
        const over = under?.closest('.pc-item'), holder = under?.closest('.pc-items');
        if (over && over !== row && m.contains(over)) {
          const box = over.getBoundingClientRect();
          over.parentElement.insertBefore(row, event.clientY < box.top + box.height / 2 ? over : over.nextSibling);
        } else if (!over && holder && m.contains(holder) && !holder.querySelector('.pc-item')) holder.append(row);
      };
      const end = (event) => {
        if (event.pointerId !== start.pointerId) return;
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', end, true);
        window.removeEventListener('pointercancel', end, true);
        if (!dragging) return;
        dragging = false;
        m.classList.remove('pc-sorting');
        // Cú bấm sinh ra khi thả chuột không được mở ô sửa.
        const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
        window.addEventListener('click', swallow, true);
        setTimeout(() => window.removeEventListener('click', swallow, true));
        if (event.type === 'pointercancel' || !m.isConnected) return draw();
        dropItems();
      };
      window.addEventListener('pointermove', move, true);
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    }
    async function dropItems() {
      const order = $$('.pc-items', m).map((holder) => $$('.pc-item', holder).map((row) => row.dataset.pcItem));
      const unchanged = order.every((keys, at) => keys.every((key, index) => key === `${at}:${index}`));
      if (unchanged) return draw();
      const saved = await editLists((next) => {
        const source = next.map((entry) => entry.items);
        const moved = order.map((keys) => keys.map((key) => { const [at, index] = key.split(':').map(Number); return source[at]?.[index]; }));
        if (moved.length !== next.length || moved.some((items) => items.includes(undefined))) return false;
        if (moved.some((items) => items.length > 250)) { toast('Danh sách đã đạt giới hạn số mục.', true); return false; }
        next.forEach((entry, at) => { entry.items = moved[at]; });
      });
      if (!saved && m.isConnected) draw();
    }
    const focusAdd = () => { if (m.isConnected) $('[data-pc-form=check] [name=value]', m)?.focus(); };
    async function addChecklist(title) {
      if (ProjectStats.checklists(find()).length >= 12) return void toast('Thẻ đã đạt giới hạn số danh sách việc.', true);
      if (await editLists((next) => void next.push({ title, items: [] }))) { addingTo = ProjectStats.checklists(find()).at(-1)?.id ?? null; if (m.isConnected) { draw(); focusAdd(); } }
    }
    function addFiles(paths) {
      const items = cardItems(find()?.project?.files);
      const have = new Set(items.map((item) => String(item.path).toLowerCase()));
      const fresh = paths.map((value) => String(value).trim().replace(/^"(.*)"$/, '$1').trim()).filter((value) => value && !have.has(value.toLowerCase()));
      if (!fresh.length) return Promise.resolve(false);
      if (items.length + fresh.length > 20) { toast('Mỗi thẻ đính kèm tối đa 20 tệp hoặc đường dẫn.', true); return Promise.resolve(false); }
      return project({ files: [...items, ...fresh.map((value) => ({ path: value }))] });
    }
    async function pickFiles(kind) {
      const picked = await ipc('file:pick', kind, await projectFolder(listId)).catch((error) => { toast(error.message, true); return []; });
      if (picked.length) await addFiles(picked);
    }
    function fileAction(type, index) {
      const value = cardItems(find()?.project?.files)[index]?.path;
      if (!value) return;
      if (type === 'copy') return navigator.clipboard.writeText(value).then(() => toast('Đã chép.'), () => toast('Không chép được.', true));
      return ipc(type === 'open' ? 'file:open' : 'file:reveal', value).catch((error) => toast(error.message, true));
    }
    function addItem(type, entry, limit) {
      const items = cardItems(find()?.project?.[type]);
      if (items.length >= limit) { toast('Thẻ đã đạt giới hạn mục này.', true); return Promise.resolve(false); }
      return project({ [type]: [...items, entry] });
    }

    const popovers = {
      members(anchor) {
        const current = find(), chosen = ProjectStats.members(current), has = (name) => chosen.some((item) => item.toLowerCase() === name.toLowerCase());
        const names = knownMembers();
        projectPop(anchor, 'Thành viên', `${names.map((name) => `<label class="tl-choice"><input type="checkbox" value="${esc(name)}" ${has(name) ? 'checked' : ''}> ${avatar(name)} <span>${esc(name)}</span></label>`).join('')}
          <form class="project-detail-form"><input name="value" maxlength="40" aria-label="Tên thành viên mới" placeholder="Tên thành viên mới"><button class="btn ghost">Thêm</button></form>`, (pop) => {
          const save = async (next) => { closeProjectPop(); await project({ assignee: next.join(', ') }); };
          pop.onchange = (event) => { if (event.target.type === 'checkbox') save(event.target.checked ? [...chosen, event.target.value] : chosen.filter((name) => name.toLowerCase() !== event.target.value.toLowerCase())); };
          $('form', pop).onsubmit = (event) => {
            event.preventDefault();
            const name = event.target.elements.namedItem('value').value.replace(/[,;]/g, ' ').trim();
            if (name && !has(name)) save([...chosen, name]);
          };
        });
      },
      labels(anchor) {
        const owned = cardItems(find().project?.labels);
        const all = new Map();
        for (const entry of S.local.tasks) if (entry.listId === listId) for (const label of cardItems(entry.project?.labels)) all.set(label.name + '|' + label.color, label);
        const has = (label) => owned.some((item) => item.name === label.name && item.color === label.color);
        const choices = [...all.values()];
        projectPop(anchor, 'Nhãn', `${choices.map((label, index) => `<label class="tl-choice"><input type="checkbox" value="${index}" ${has(label) ? 'checked' : ''}> ${projectLabel(label)}</label>`).join('')}
          <form><input name="value" maxlength="40" aria-label="Tên nhãn mới" placeholder="Tên nhãn mới" required>
          <div class="tl-swatches">${LABEL_COLORS.map((color, index) => `<label><input type="radio" name="color" value="${color}" ${index ? '' : 'checked'}><i style="background:${color}"></i></label>`).join('')}</div><button class="btn">Tạo nhãn</button></form>`, (pop) => {
          const save = async (next) => { closeProjectPop(); if (next.length > 12) return toast('Thẻ đã đạt giới hạn nhãn.', true); await project({ labels: next }); };
          pop.onchange = (event) => {
            if (event.target.type !== 'checkbox') return;
            const label = choices[+event.target.value];
            save(event.target.checked ? [...owned, label] : owned.filter((item) => !(item.name === label.name && item.color === label.color)));
          };
          $('form', pop).onsubmit = (event) => {
            event.preventDefault();
            const form = event.target, label = { name: form.elements.namedItem('value').value.trim(), color: form.elements.namedItem('color').value };
            if (label.name && !has(label)) save([...owned, label]);
          };
        });
      },
      'item-time'(anchor) {
        const key = anchor.dataset.pcItemTime, [at, index] = key.split(':').map(Number);
        const current = find(), entry = ProjectStats.checklists(current)[at], item = entry?.items[index];
        if (!item) return;
        const ref = ProjectStats.checklistRef(entry, item, index);
        const slots = ProjectStats.checklistSlots(item).filter((slot) => slot.sessionId || slot.time)
          .sort((a, b) => a.first.localeCompare(b.first) || (a.time || '').localeCompare(b.time || ''));
        const slotLabel = (slot) => {
          const date = previewDay.format(parseYmd(slot.first));
          if (slot.time) return date + ' · ' + slot.time + (slot.endTime ? ' – ' + slot.endTime : '');
          const end = slot.last !== slot.first ? ' – ' + previewDay.format(parseYmd(slot.last)) : '';
          return date + end + ' · Cả ngày';
        };
        projectPop(anchor, 'Khung giờ việc con', `
          ${slots.length ? `<ul class="pc-session-list">${slots.map((slot, i) => `<li>
            <button type="button" data-session-edit="${i}" class="btn ghost" title="Chỉnh sửa">${esc(slotLabel(slot))}</button>
            <button type="button" data-session-remove="${i}" class="icon-btn sm" aria-label="Gỡ ${esc(slotLabel(slot))}" title="Gỡ khung giờ">×</button>
          </li>`).join('')}</ul>` : ''}
          <form><label>Ngày<input type="date" name="day" value="${esc(item.start || item.date || ymd(new Date()))}" required></label>
            <label>Giờ bắt đầu<input type="time" name="time" required></label>
            <label>Giờ kết thúc<input type="time" name="endTime"></label>
            <div class="tl-inline"><button class="btn" data-session-submit>Thêm khung giờ</button>
            <button type="button" class="btn ghost" data-session-reset hidden>Thêm khung khác</button></div>
          </form>`, (pop) => {
          let editing = null;
          const form = $('form', pop), { day, time, endTime } = form.elements;
          const initialDay = day.value;
          const choose = (slot) => {
            editing = slot;
            day.value = slot?.first || initialDay;
            time.value = slot?.time || '';
            endTime.value = slot?.endTime || '';
            $('[data-session-submit]', form).textContent = slot ? 'Lưu thay đổi' : 'Thêm khung giờ';
            $('[data-session-reset]', form).hidden = !slot;
          };
          const save = async (slot, value, remove = false) => {
            if (saving) return;
            saving = true;
            pop.setAttribute('aria-busy', 'true');
            const sessionId = slot && (slot.sessionId || 'primary');
            try {
              if (!await writeChecklistItem('project:checklist-session', current, ref, { sessionId, value, remove, before: slot })) return;
              if (m.isConnected) {
                const reopen = pop.isConnected;
                if (reopen) closeProjectPop();
                draw();
                const button = $(`[data-pc-item-time="${key}"]`, m);
                if (reopen && button) popovers['item-time'](button);
              }
            } finally { saving = false; pop.removeAttribute('aria-busy'); }
          };
          form.onsubmit = (event) => {
            event.preventDefault();
            if (endTime.value && endTime.value <= time.value) return toast('Giờ kết thúc phải sau giờ bắt đầu.', true);
            save(editing, { day: day.value, time: time.value, endTime: endTime.value });
          };
          pop.onclick = (event) => {
            const edit = event.target.closest('[data-session-edit]');
            const remove = event.target.closest('[data-session-remove]');
            if (edit) choose(slots[+edit.dataset.sessionEdit]);
            if (remove) save(slots[+remove.dataset.sessionRemove], null, true);
            if (event.target.closest('[data-session-reset]')) choose(null);
          };
        });
      },
      dates(anchor) {
        const meta = find().project || {};
        projectPop(anchor, 'Ngày', `<form><label>Ngày bắt đầu<input type="date" name="start" value="${esc(meta.start)}"></label><label>Hạn chót<input type="date" name="deadline" value="${esc(meta.deadline || find().due)}"></label>
          ${ProjectStats.checks(find()).total ? `<label class="tl-choice"><input type="checkbox" name="allDayParent" ${meta.showOnCalendar && !find().time ? 'checked' : ''}> Hiện thẻ cha ở hàng Cả ngày</label>` : ''}
          <div class="tl-inline"><button class="btn">Lưu</button><button type="button" class="btn ghost" data-clear>Gỡ ngày</button></div></form>`, (pop) => {
          const save = async (start, deadline, showOnCalendar = false) => {
            closeProjectPop();
            await patch(showOnCalendar ? { time: null, durationMinutes: null } : {}, { start: start || null, deadline: deadline || null, showOnCalendar });
          };
          $('form', pop).onsubmit = (event) => {
            event.preventDefault();
            const start = event.target.elements.namedItem('start').value, deadline = event.target.elements.namedItem('deadline').value;
            if (start && deadline && start > deadline) return toast('Ngày bắt đầu phải trước ngày hết hạn.', true);
            const show = event.target.elements.namedItem('allDayParent');
            if (show?.checked && !deadline) return toast('Hãy chọn ngày cho thẻ cha.', true);
            save(start, deadline, show?.checked ?? !!meta.showOnCalendar);
          };
          $('[data-clear]', pop).onclick = () => save();
        });
      },
      cover(anchor) {
        projectPop(anchor, 'Bìa thẻ', `<p class="note">Dán ảnh bằng Ctrl+V khi đang mở thẻ (ngoài ô nhận xét), hoặc bấm “Dùng làm bìa” dưới ảnh trong nhận xét.</p><div class="tl-swatches">${LABEL_COLORS.map((color) => `<button type="button" data-cover="${color}" style="background:${color}" aria-label="Bìa màu"></button>`).join('')}</div>
          <button type="button" class="btn" data-upload>Chọn ảnh từ máy…</button><button type="button" class="btn ghost" data-cover="">Gỡ bìa</button>`, (pop) => {
          pop.onclick = (event) => {
            const choice = event.target.closest('[data-cover]');
            if (choice) { closeProjectPop(); project({ cover: choice.dataset.cover || null }); }
            if (event.target.closest('[data-upload]')) { closeProjectPop(); pickImage(520, COVER_LIMIT_CHARS, (cover) => project({ cover })); }
            if (event.target.closest('[data-pop-close]')) closeProjectPop();
          };
        });
      },
      checklist(anchor) {
        projectPop(anchor, 'Thêm danh sách việc', `<form><input name="value" maxlength="100" aria-label="Tên danh sách việc" value="Việc cần làm" required><button class="btn">Thêm</button></form>`, (pop) => {
          const field = $('input', pop);
          field.select();
          $('form', pop).onsubmit = (event) => {
            event.preventDefault();
            const title = field.value.trim();
            if (!title) return;
            closeProjectPop();
            addChecklist(title);
          };
        });
      },
      link(anchor) {
        projectPop(anchor, 'Đính kèm', `<form data-add-file><label>Tên tệp hoặc đường dẫn<input type="text" name="value" maxlength="600" placeholder="D:\\Du an\\Ban ve  hoặc  KC-01.dwg" required></label><button class="btn">Đính kèm</button></form>
          <div class="tl-inline pc-win"><button type="button" class="btn ghost" data-pick="file">Chọn tệp…</button><button type="button" class="btn ghost" data-pick="folder">Chọn thư mục…</button></div>
          <p class="note">Thẻ chỉ ghi tên hoặc đường dẫn, không chép tệp vào thẻ.</p>
          <h4>Liên kết web</h4>
          <form data-add-link><input type="url" name="value" maxlength="2048" aria-label="Địa chỉ HTTPS" placeholder="https://" required><button class="btn">Đính kèm liên kết</button></form>`, (pop) => {
          for (const button of pop.querySelectorAll('[data-pick]')) button.onclick = () => { closeProjectPop(); pickFiles(button.dataset.pick); };
          $('[data-add-file]', pop).onsubmit = (event) => {
            event.preventDefault();
            const value = event.target.elements.namedItem('value').value;
            closeProjectPop();
            addFiles([value]);
          };
          $('[data-add-link]', pop).onsubmit = (event) => {
            event.preventDefault();
            const url = shortcutUrl(event.target.elements.namedItem('value').value.trim());
            if (!url) return toast('Hãy nhập địa chỉ HTTPS hợp lệ.', true);
            closeProjectPop();
            addItem('links', { url }, 20);
          };
        });
      },
    };

    m.onpointerdown = (event) => {
      pointerDown = true;
      const up = () => { pointerDown = false; window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); };
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', up, true);
      const row = event.target.closest('.pc-item');
      if (!row || event.button !== 0 || event.target.closest('input, textarea, [data-pc-item-remove]')) return;
      if (event.pointerType !== 'mouse' && !event.target.closest('.pc-grip')) return;
      startDrag(row, event);
    };
    m.addEventListener('focusout', (event) => { if (!drawing && event.target.matches('[data-pc-edit]')) commitItem(event.target); });
    m.onclick = async (event) => {
      const itemEdit = event.target.closest('[data-pc-item-edit]');
      if (itemEdit) {
        const [at, index] = itemEdit.dataset.pcItemEdit.split(':').map(Number);
        const item = ProjectStats.checklists(find())[at]?.items[index];
        if (!item) return;
        editingItem = { at, index, text: item.text };
        return draw();
      }
      const removal = event.target.closest('[data-pc-remove]');
      if (removal) {
        const { pcRemove, pcIndex } = removal.dataset;
        return project({ [pcRemove]: cardItems(find()?.project?.[pcRemove]).filter((_, index) => index !== +pcIndex) });
      }
      const fileButton = event.target.closest('[data-pc-file]');
      if (fileButton) return fileAction(fileButton.dataset.pcFile, +fileButton.dataset.pcIndex);
      const fromComment = event.target.closest('[data-pc-cover-from]');
      if (fromComment) {
        const [commentIndex, blockIndex] = fromComment.dataset.pcCoverFrom.split(':').map(Number);
        const picture = cardItems(find()?.project?.comments)[commentIndex]?.rich?.[blockIndex]?.s;
        return picture ? project({ cover: picture }) : undefined;
      }
      const itemRemoval = event.target.closest('[data-pc-item-remove]');
      if (itemRemoval) {
        const [at, index] = itemRemoval.dataset.pcItemRemove.split(':').map(Number);
        return editLists((next) => (next[at] ? void next[at].items.splice(index, 1) : false));
      }
      const listRemoval = event.target.closest('[data-pc-list-remove]');
      if (listRemoval) {
        const at = +listRemoval.dataset.pcListRemove, entry = ProjectStats.checklists(find())[at];
        // Danh sách còn mục thì cần bấm hai lần để khỏi xoá nhầm.
        if (entry?.items.length && !listRemoval.dataset.armed) {
          listRemoval.dataset.armed = '1';
          listRemoval.textContent = 'Bấm lần nữa';
          setTimeout(() => { if (listRemoval.isConnected) { delete listRemoval.dataset.armed; listRemoval.textContent = 'Xoá'; } }, 4000);
          return;
        }
        if (addingTo === entry?.id) addingTo = null;
        return editLists((next) => (next[at] ? void next.splice(at, 1) : false));
      }
      const adding = event.target.closest('[data-pc-add]');
      if (adding) { addingTo = ProjectStats.checklists(find())[+adding.dataset.pcAdd]?.id ?? null; draw(); return focusAdd(); }
      if (event.target.closest('[data-pc-add-cancel]')) { drafts.check[addingTo] = ''; addingTo = null; return draw(); }
      const button = event.target.closest('[data-pc]');
      if (!button) return;
      const action = button.dataset.pc, current = find();
      if (action === 'close') return closeModal();
      if (!current) return;
      if (popovers[action]) return popovers[action](button);
      if (action === 'done') return patch({ done: !current.done }, {});
      if (action === 'edit-notes') { editingNotes = true; draw(); return $('[data-pc-notes]', m).focus(); }
      if (action === 'cancel-notes') { editingNotes = false; drafts.notes = null; return draw(); }
      if (action === 'save-notes') {
        const notes = $('[data-pc-notes]', m).value;
        editingNotes = false;
        if (await patch({ notes }, {})) drafts.notes = null;
        else { editingNotes = true; drafts.notes = notes; if (m.isConnected) draw(); }
        return;
      }
      if (saving) return;
      if (action === 'edit') return openTask(current);
      if (action === 'calendar') { closeModal(); return goto(projectDate(current.due), 'day'); }
      if (action === 'archive') { if (await project({ archived: true }) && m.isConnected) closeModal(); return; }
      if (action === 'delete') { closeModal(); return deleteTask(current); }
    };
    m.oninput = (event) => {
      if (event.target.matches('[data-pc-notes]')) drafts.notes = event.target.value;
      if (event.target.matches('[data-pc-edit]') && editingItem) { editingItem.text = event.target.value; fitItem(event.target); }
      const form = event.target.closest('[data-pc-form]');
      if (form?.dataset.pcForm === 'check') drafts.check[form.dataset.cl] = event.target.value;
    };
    m.onchange = async (event) => {
      const target = event.target;
      if (target.matches('[data-pc-title]')) {
        const title = target.value.trim();
        if (title) return patch({ title }, {});
        target.value = find()?.title || '';
        return;
      }
      if (target.matches('[data-pc-check]')) {
        if (saving) return draw();
        const [at, index] = target.dataset.pcCheck.split(':').map(Number), done = target.checked;
        await textSave;
        const current = find();
        const entry = ProjectStats.checklists(current)[at], item = entry?.items[index];
        if (!item || saving) return draw();
        saving = true;
        m.setAttribute('aria-busy', 'true');
        try { await setChecklistCompletion(current, ProjectStats.checklistRef(entry, item, index), done); }
        finally { saving = false; m.removeAttribute('aria-busy'); if (m.isConnected) draw(); }
        return;
      }
      if (target.matches('[data-pc-item-date]')) {
        const [at, index] = target.dataset.pcItemDate.split(':').map(Number), day = target.value, field = target.dataset.field;
        return editLists((next) => {
          const item = next[at]?.items[index];
          if (!item) return false;
          if (day) item[field] = day;
          else delete item[field];
        });
      }
      if (target.matches('[data-pc-list-title]')) {
        const at = +target.dataset.pcListTitle, title = target.value.trim();
        if (title) return editLists((next) => (next[at] ? void (next[at].title = title) : false));
        target.value = ProjectStats.checklists(find())[at]?.title || '';
      }
    };
    m.onkeydown = (event) => {
      if (event.key === 'Enter' && event.target.matches('[data-pc-title]')) event.target.blur();
      if (!event.target.matches('[data-pc-edit]') || event.isComposing) return;
      if (event.key === 'Enter') { event.preventDefault(); event.target.blur(); }
      // Esc chỉ bỏ sửa mục này, không đóng thẻ.
      else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); editingItem = null; draw(); }
    };
    m.onsubmit = async (event) => {
      event.preventDefault();
      const type = event.target.dataset.pcForm;
      if (type === 'check') {
        const id = event.target.dataset.cl, value = (drafts.check[id] || '').trim();
        if (!value) return;
        const at = ProjectStats.checklists(find()).findIndex((entry) => entry.id === id);
        const full = ProjectStats.checklists(find())[at]?.items.length >= 250;
        if (at < 0 || full) return void toast(full ? 'Danh sách đã đạt giới hạn số mục.' : 'Không tìm thấy danh sách.', true);
        drafts.check[id] = '';
        if (await editLists((next) => void next[at].items.push({ text: value, done: false }))) focusAdd();
        else { drafts.check[id] = value; if (m.isConnected) draw(); }
        return;
      }

    };
    draw();
    if (focusItem) requestAnimationFrame(() => {
      if (!m.isConnected) return;
      const lists = ProjectStats.checklists(find()), at = lists.findIndex((entry) => entry.id === focusItem.listId);
      if (at < 0) return;
      const entry = lists[at];
      const index = focusItem.id ? entry.items.findIndex((item) => item.id === focusItem.id) : focusItem.index;
      const item = entry.items[index];
      if (!item || (!focusItem.id && ProjectStats.checklistRef(entry, item, index).signature !== focusItem.signature)) return;
      const check = $(`[data-pc-check="${at}:${index}"]`, m);
      check?.scrollIntoView({ block: 'center' });
      check?.focus({ preventScroll: true });
    });
  });
}
