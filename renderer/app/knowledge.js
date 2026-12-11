// Kho tri thức (chỉ Windows): các ngăn tài liệu, quét, tìm và xem đoạn trích. Xử lý nằm ở src/knowledge.
'use strict';

const kb = { info: null, query: '', shelf: '', type: '', results: [], total: 0, files: 0, selected: -1, searching: false, list: '', listed: [], seq: 0, folders: false, renaming: '', adding: false, sub: '', tree: null, tabs: '', editing: '' };
let kbScanning = false, kbPoll, kbTyping;

const KB_TYPES = [['', 'Mọi loại'], ['pdf', 'PDF'], ['word', 'Word'], ['excel', 'Excel'], ['slides', 'PowerPoint'], ['text', 'Văn bản'], ['cad', 'Bản vẽ DWG'], ['model', 'Mô hình ETABS, SAFE, Revit']];
const KB_STATUS = [['ok', 'Đã đọc'], ['drawing', 'Bản vẽ, mô hình (chỉ tên)'], ['scan', 'Chờ nhận dạng (bản scan)'], ['cloud', 'Chỉ trên mạng'], ['unsupported', 'Định dạng cũ (.doc, .xls)'], ['error', 'Không đọc được']];
// Tiêu chuẩn: mã in đậm, tên nối tiếp trên cùng hàng.
const kbHeading = (item) => (item.code ? `<span class="kb-line"><b>${esc(item.code)}</b> <span class="kb-title">${esc(item.name)}</span></span>` : `<b>${esc(item.name)}</b>`);

function kbShelfName(id) {
  for (const shelf of kb.info?.shelves || []) {
    if (shelf.id === id) return shelf.name;
    const niche = shelf.niches.find((item) => item.id === id);
    if (niche) return `${shelf.name} › ${niche.name}`;
  }
  return '';
}

// Ngăn Dự án đi theo tab Dự án: cùng tên, cùng phân loại và nhóm con. Thư mục chỉ là nơi chứa tài liệu của dự án.
const kbTabList = () => projectLists().map((list) => ({ id: list.id, name: list.name }));
function kbRelabel() {
  const names = new Map(kbTabList().map((list) => [list.id, list.name]));
  for (const niche of kb.info?.shelves.find((shelf) => shelf.id === 'projects')?.niches || []) {
    niche.folderName ??= niche.name;
    niche.name = names.get(niche.list) || niche.folderName;
  }
}
// Thư mục chưa gắn với dự án nào đang có bên tab Dự án.
const kbLoose = (shelf) => {
  const ids = new Set(projectLists().map((list) => list.id));
  return shelf.niches.filter((niche) => !ids.has(niche.list));
};
const kbProjectCount = (shelf) => projectLists().filter((list) => !list.project.archived).length + kbLoose(shelf).length;

function kbProjectTree(shelf) {
  const head = (name, level) => `<div class="kb-group level${level}">${esc(name)}</div>`;
  const row = (list) => {
    const niche = shelf.niches.find((item) => item.list === list.id);
    if (!niche) {
      return `<div class="kb-shelf-row niche unlinked"><button type="button" class="kb-shelf" data-kb-bind="${esc(list.id)}" title="Chưa gắn thư mục. Bấm để chọn thư mục của dự án này"><span>${esc(list.name)}</span><small>chưa gắn</small></button>
        <button type="button" class="icon-btn sm" data-kb-bind="${esc(list.id)}" title="Gắn thư mục" aria-label="Gắn thư mục cho ${esc(list.name)}">+</button></div>`;
    }
    const tail = kb.folders ? `<button type="button" class="icon-btn sm" data-kb-unbind="${esc(list.id)}" title="Bỏ gắn thư mục ${esc(niche.path)}" aria-label="Bỏ gắn thư mục của ${esc(list.name)}">×</button>` : '<span class="icon-btn sm kb-gap" aria-hidden="true"></span>';
    return `<div class="kb-shelf-row niche${niche.missing ? ' missing' : ''}"><button type="button" class="kb-shelf${kb.shelf === niche.id ? ' on' : ''}" data-kb-shelf="${niche.id}" title="${esc(niche.path)}"><span>${esc(list.name)}</span><small>${niche.files}</small></button>${tail}</div>`;
  };
  const lists = projectLists(), active = lists.filter((list) => !list.project.archived);
  const groups = ProjectStats.folderTree(active, declaredFolders().categories).filter((group) => group.lists.length);
  const tree = !groups.some((group) => group.key) ? groups.flatMap((group) => group.lists.map(row)).join('')
    : groups.map((group) => head(group.name || 'Chưa phân loại', 1) + ProjectStats.byCategory(group.lists, ProjectStats.subcategoryOf)
      .map((sub) => (sub.key ? head(sub.name, 2) : '') + sub.lists.map(row).join('')).join('')).join('');
  const archived = lists.filter((list) => list.project.archived && shelf.niches.some((niche) => niche.list === list.id));
  const loose = kbLoose(shelf);
  return tree + (archived.length ? head('Lưu trữ', 1) + archived.map(row).join('') : '')
    + (loose.length ? head('Thư mục chưa gắn dự án', 1) + loose.map((niche) => kbShelfRows(niche, true)).join('') : '');
}

// Một ngăn hoặc ngách: dòng chọn và nút thêm thư mục. Thư mục đã chỉ vào chỉ hiện khi quản lý, hoặc khi không còn thấy.
const kbShelfRows = (shelf, niche) => `<div class="kb-shelf-row${niche ? ' niche' : ''}${shelf.missing ? ' missing' : ''}">
  <button type="button" class="kb-shelf${kb.shelf === shelf.id ? ' on' : ''}" data-kb-shelf="${shelf.id}"><span>${esc(shelf.name)}</span><small${shelf.id === 'projects' ? ' title="Số dự án"' : ''}>${shelf.id === 'projects' ? kbProjectCount(shelf) : shelf.files}</small></button>
  ${shelf.project ? '<span class="icon-btn sm kb-gap" aria-hidden="true"></span>' : `<button type="button" class="icon-btn sm" data-kb-add="${shelf.id}" title="Thêm thư mục vào ${niche ? 'ngách' : 'ngăn'}" aria-label="Thêm thư mục vào ${niche ? 'ngách' : 'ngăn'} ${esc(shelf.name)}">+</button>`}
</div>` + (shelf.id === 'projects' && kb.adding ? `<div class="kb-add-choice"><button type="button" class="kb-wide" data-kb-project="one">Thêm một dự án…</button>
  <button type="button" class="kb-wide" data-kb-project="many">Thêm thư mục chứa nhiều dự án…</button></div>` : '') + shelf.folders.filter((folder) => kb.folders || folder.missing).map((folder) => `<div class="kb-folder${niche ? ' niche' : ''}${folder.missing ? ' missing' : ''}" title="${esc(folder.path)}${folder.missing ? ' · ' + esc(folder.error || 'Không thấy thư mục') : ''}">
  <span>${esc(folder.path.split(/[\\/]/).pop())}${folder.oneDriveId ? ' · OneDrive' : ''}</span><button type="button" class="x" data-kb-remove="${esc(folder.path)}" data-od-id="${esc(folder.oneDriveId)}" title="Bỏ khỏi kho (không xoá tệp)" aria-label="Bỏ thư mục ${esc(folder.path)}">×</button></div>`).join('');

// Ngăn hoặc ngách đang chọn; "Tất cả" thì không có.
function kbPicked() {
  const top = kb.info.shelves.find((shelf) => shelf.id === kb.shelf.split('/')[0]);
  const niche = top?.niches.find((item) => item.id === kb.shelf);
  return { top, niche, picked: niche || top };
}

// Nút quét chỉ chạy cho ngăn đang chọn.
function kbScanBox() {
  const { lastScan, scans } = kb.info;
  const { top, niche, picked } = kbPicked();
  // Ngách dùng được thư mục của chính nó hoặc của ngăn chứa nó.
  const ready = !!picked && !picked.missing && (picked.folders.length || (niche ? top.folders.length : top.niches.some((item) => item.folders.length)));
  const last = Math.max(0, ...[lastScan, scans?.[kb.shelf], scans?.[top?.id]].filter(Boolean));
  const note = !picked ? 'Chọn một ngăn ở trên để quét.'
    : picked.missing ? 'Không thấy thư mục dự án (đã chuyển hoặc xoá). Bấm Quản lý thư mục để bỏ, rồi + thêm lại.'
    : !ready ? 'Ngăn này chưa có thư mục. Bấm + để thêm.'
      : last ? 'Quét lần cuối ' + new Date(last).toLocaleString('vi-VN') : 'Chưa quét. Ứng dụng không tự quét.';
  return `<button type="button" class="kb-wide primary" data-kb-scan ${ready ? '' : 'disabled'}>${picked ? `Quét ${niche ? (niche.project ? 'dự án' : 'ngách') : 'ngăn'} ${esc(picked.name)}` : 'Quét ngăn'}</button>
       <p class="kb-note">${note}</p>`;
}

function kbSide() {
  const side = $('#kbSide');
  if (!side || !kb.info) return;
  const { shelves, total, progress } = kb.info;
  const status = kbPicked().picked?.status; // tình trạng đọc cũng theo ngăn đang chọn
  const hasFolders = shelves.some((shelf) => shelf.folders.length || shelf.niches.some((niche) => niche.folders.length));
  side.innerHTML = `<h3>Các ngăn</h3>
    <button type="button" class="kb-shelf${kb.shelf ? '' : ' on'}" data-kb-shelf=""><span>Tất cả</span><small>${total}</small></button>` +
    shelves.map((shelf) => kbShelfRows(shelf) + (shelf.id === 'projects' ? kbProjectTree(shelf) : shelf.niches.map((niche) => kbShelfRows(niche, true)).join(''))).join('') +
    `<button type="button" class="kb-wide" data-kb-create>Tạo bộ ngăn mẫu…</button>
    ${hasFolders ? `<button type="button" class="kb-link" data-kb-folders aria-pressed="${kb.folders}">${kb.folders ? 'Ẩn thư mục đã chọn' : 'Quản lý thư mục'}</button>` : ''}
    <h3>Quét tài liệu</h3>
    ${progress.running
    ? `<p class="kb-note">Đang đọc ${progress.done}/${progress.total || '…'}<br>${esc(progress.file)}</p><button type="button" class="kb-wide" data-kb-stop>Dừng quét</button>`
    : kbScanBox()}
    ${KB_STATUS.filter(([key]) => status?.[key]).map(([key, label]) => `<button type="button" class="kb-shelf${kb.list === key ? ' on' : ''}" data-kb-list="${key}"><span>${label}</span><small>${status[key]}</small></button>`).join('')}`;
}

// Đang chọn một dự án (không tìm, không lọc tình trạng) thì xem theo cây thư mục.
const kbInProject = () => kb.shelf.startsWith('projects/') && !kb.list && !kb.query.trim();
const KB_FOLDER = '<svg class="kb-dir-icon" viewBox="0 0 20 16" aria-hidden="true"><path d="M1 2.5A1.5 1.5 0 0 1 2.5 1H7l2 2.2h8.5A1.5 1.5 0 0 1 19 4.7v8.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 1 13.5z"/></svg>';
const kbFileRow = (item, i, small) => `<button type="button" class="kb-result${i === kb.selected ? ' on' : ''}" data-kb-result="${i}">
  ${kbHeading(item)}<small>${small}</small></button>`;

// Loại tệp kho chỉ ghi tên.
const KB_NAMED = { dwg: 'Bản vẽ DWG', edb: 'Mô hình ETABS', fdb: 'Mô hình SAFE', rvt: 'Mô hình Revit' };
const kbNamed = (file) => KB_NAMED[file.split('.').pop().toLowerCase()] || '';

function kbTree(box) {
  const tree = kb.tree;
  const parts = tree.path ? tree.path.split(/[\\/]/) : [];
  const label = (name) => name.replace(/\.lnk$/i, '');
  const crumbs = [kbShelfName(kb.shelf).split(' › ').pop(), ...parts].map((name, i) => (i === parts.length ? `<b>${esc(label(name))}</b>`
    : `<button type="button" class="kb-crumb" data-kb-dir="${esc(parts.slice(0, i).join('\\'))}">${esc(label(name))}</button>`)).join('<span>›</span>');
  const dirs = tree.folders.map((folder) => `<button type="button" class="kb-dir" data-kb-dir="${esc(folder.rel)}">${KB_FOLDER}<span>${esc(folder.name)}</span><small>${folder.files ? folder.files + ' tệp đã đọc' : ''}</small></button>`).join('')
    + tree.links.map((link) => `<button type="button" class="kb-dir" ${link.followed ? 'data-kb-dir' : 'data-kb-link'}="${esc(link.rel)}" title="${link.followed ? 'Lối tắt đã quét: bấm để xem bên trong' : 'Lối tắt chưa quét: bấm để mở trong Explorer'}">${KB_FOLDER}<span>${esc(link.name)}</span><small>↗ lối tắt${link.files ? ' · ' + link.files + ' tệp đã đọc' : ''}</small></button>`).join('');
  const notes = [tree.missing ? 'Không thấy thư mục này.' : '',
    tree.unread ? `${tree.unread} tệp chưa đọc. Bấm Quét dự án để đưa vào kho.` : '',
    !tree.missing && !tree.unread && !dirs && !tree.files.length ? 'Thư mục trống.' : ''].filter(Boolean);
  box.innerHTML = `<div class="kb-crumbs">${crumbs}<button type="button" class="kb-link" data-kb-explorer="${esc(tree.path)}">Mở trong Explorer</button></div>${dirs}` +
    kb.listed.map((item, i) => kbFileRow(item, i, item.error ? esc(item.error) : kbNamed(item.file) || (/\.pdf$/i.test(item.file) && item.pages ? ` trang` : ''))).join('') +
    notes.map((note) => `<p class="kb-note">${esc(note)}</p>`).join('');
}

function kbResults() {
  const box = $('#kbResults');
  if (!box) return;
  if (kbInProject() && kb.tree && !kb.searching) return kbTree(box);
  if (kb.list) {
    const label = KB_STATUS.find(([key]) => key === kb.list)[1];
    box.innerHTML = `<p class="kb-note">${esc(kbShelfName(kb.shelf))} · ${esc(label)}: ${kb.listed.length} tệp</p>` + kb.listed.map((item, i) => `<button type="button" class="kb-result${i === kb.selected ? ' on' : ''}" data-kb-result="${i}">
      ${kbHeading(item)}<small>${item.error ? esc(item.error) : item.scanPages ? `${item.scanPages}/${item.pages} trang chưa có chữ` : esc(item.file)}</small></button>`).join('');
    return;
  }
  if (!kb.query.trim()) {
    if (!kb.info?.shelves.some((shelf) => shelf.folders.length || shelf.niches.some((niche) => niche.folders.length))) {
      box.innerHTML = `<div class="kb-empty"><p><b>Kho đang trống.</b></p><p>1. Bấm <b>+</b> ở một ngăn để chọn thư mục, hoặc <b>Tạo bộ ngăn mẫu</b>.<br>2. Chép tài liệu vào thư mục.<br>3. Chọn ngăn rồi bấm <b>Quét</b> khi đã sắp xếp xong.</p><p>Ứng dụng chỉ đọc, không sửa hay di chuyển tệp. Chỉ mục nằm trên máy này.</p></div>`;
      return;
    }
    const where = kb.shelf ? kbShelfName(kb.shelf) : 'Tất cả';
    if (kb.searching || !kb.listed.length) {
      box.innerHTML = `<div class="kb-empty"><p>Chưa có tài liệu trong <b>${esc(where)}</b>.${kb.shelf ? ' Thêm thư mục hoặc bấm <b>Quét</b> để đọc tài liệu.' : ' Chọn một ngăn rồi bấm <b>Quét</b>.'}</p></div>`;
      return;
    }
    box.innerHTML = `<p class="kb-note">${esc(where)}: ${kb.listed.length} tài liệu. Gõ vào ô tìm để tìm trong nội dung.</p>` +
      kb.listed.map((item, i) => `<button type="button" class="kb-result${i === kb.selected ? ' on' : ''}" data-kb-result="${i}">
        ${kbHeading(item)}<small>${esc(kbShelfName(item.shelf))}${/\.pdf$/i.test(item.file) && item.pages ? ` · ${item.pages} trang` : ''}</small></button>`).join('');
    return;
  }
  box.innerHTML = `<p class="kb-note">${kb.total} kết quả trong ${kb.files} tệp${kb.total > kb.results.length ? `, hiện ${kb.results.length} kết quả đầu` : ''}</p>` +
    kb.results.map((item, i) => `<button type="button" class="kb-result${i === kb.selected ? ' on' : ''}" data-kb-result="${i}">
      ${kbHeading(item)}<small>${esc(kbShelfName(item.shelf))} · ${esc(item.label)}</small>
      ${item.match ? `<span>${esc(item.before)}<mark>${esc(item.match)}</mark>${esc(item.after)}</span>` : ''}</button>`).join('');
}

const kbSelected = () => (kb.searching ? kb.results : kb.listed)[kb.selected];

// Không gõ từ tìm thì liệt kê tài liệu của ngăn đang chọn.
async function kbBrowse() {
  const seq = kb.seq;
  const failed = (error) => { toast(error.message, true); return null; };
  const tree = kbInProject() ? await ipc('kb:browse', kb.shelf, kb.sub).catch(failed) : null;
  const listed = kbInProject() ? tree && tree.files.filter((item) => !kb.type || item.type === kb.type)
    : await ipc('kb:list', { shelf: kb.shelf, type: kb.type }).catch(failed);
  if (!listed || seq !== kb.seq || kb.list || kb.query.trim()) return;
  kb.tree = tree;
  const rows = listed.map((item) => ({ ...item, page: item.pages ? 0 : -1 }));
  // Đang quét thì hỏi lại mỗi giây; danh sách không đổi thì giữ nguyên khung xem.
  if (!kb.searching && JSON.stringify(rows) === JSON.stringify(kb.listed)) {
    kbResults();
    if (!$('#kbPreview')?.firstChild) void kbPreview();
    return;
  }
  const current = kb.searching ? null : kbSelected()?.file;
  Object.assign(kb, { searching: false, listed: rows, selected: rows.findIndex((item) => item.file === current) });
  kbResults(); void kbPreview();
}

// Khung xem của tiêu chuẩn khi không mở từ một đoạn khớp: mã, tên, lần xuất bản, lời nói đầu, lời giới thiệu.
const kbCard = (card) => `<div class="kb-page kb-card">
  <p class="kb-card-code">${esc(card.code || 'Chưa rõ mã')}</p><p class="kb-card-name">${esc(card.name)}</p>
  <p class="kb-card-edition">${esc(card.edition || 'Bản này không ghi lần xuất bản.')}</p>
  ${[['Lời nói đầu', card.foreword], ['Lời giới thiệu', card.intro]].map(([heading, text]) => `<h4>${heading}</h4><p>${esc(text || `Không có mục ${heading} trong bản này.`)}</p>`).join('')}
  ${card.note ? `<h4>Ghi chú</h4><p>${esc(card.note)}</p>` : ''}</div>`;

// Ô bổ sung thông tin: điền sẵn chữ đang hiện; để trống thì lấy lại chữ đọc được từ tài liệu.
const kbExtraForm = (card) => `<form class="kb-extra">
  <label>Lần xuất bản<input name="edition" maxlength="100" value="${esc(card.edition)}" placeholder="Ví dụ: Xuất bản lần 2"></label>
  ${[['foreword', 'Lời nói đầu'], ['intro', 'Lời giới thiệu'], ['note', 'Ghi chú']].map(([name, label]) => `<label>${label}<textarea name="${name}" maxlength="8000" rows="${name === 'note' ? 4 : 6}">${esc(card[name])}</textarea></label>`).join('')}
  <div class="kb-actions"><button type="submit" class="btn">Lưu</button><button type="button" class="btn ghost" data-kb-cancel>Huỷ</button></div>
  <p class="kb-note">Chỉ lưu trong kho, tệp gốc giữ nguyên. Để trống một ô để lấy lại chữ đọc được từ tài liệu.</p></form>`;

async function kbPreview() {
  const box = $('#kbPreview'), item = kbSelected(), seq = kb.seq;
  if (!box) return;
  if (!item) { box.innerHTML = ''; return; }
  // Đang điền thì không vẽ đè.
  if (kb.editing === item.file && $('.kb-extra', box)) return;
  const card = item.shelf?.startsWith('standards') && !item.match ? await ipc('kb:standard', item.file).catch(() => null) : null;
  const page = !card && item.page >= 0 ? await ipc('kb:page', item.file, item.page).catch(() => null) : null;
  if (seq !== kb.seq || kbSelected() !== item || !box.isConnected) return;
  // Đang gõ tên mới thì không vẽ đè (lúc quét, màn hình cập nhật mỗi giây).
  if (kb.renaming === item.file && $('.kb-rename', box)) return;
  let text = '';
  if (page) {
    const at = item.match ? page.text.indexOf(item.match) : -1;
    text = at < 0 ? esc(page.text) : esc(page.text.slice(0, at)) + `<mark>${esc(item.match)}</mark>` + esc(page.text.slice(at + item.match.length));
  }
  const standard = item.shelf?.startsWith('standards');
  const title = kb.renaming === item.file
    ? `<form class="kb-rename">${standard
      ? `<label>Mã tiêu chuẩn<input id="kbCode" maxlength="60" value="${esc(item.code)}"></label><label>Tên tiêu chuẩn<input id="kbName" maxlength="200" value="${esc(item.name)}"></label>`
      : `<input id="kbName" maxlength="200" aria-label="Tên hiển thị" value="${esc(item.name)}">`}
      <button type="submit" class="btn">Lưu</button><button type="button" class="btn ghost" data-kb-cancel>Huỷ</button></form>
      <p class="kb-note">Chỉ đổi trong kho, tệp gốc giữ nguyên. Để trống để lấy lại ${standard ? 'giá trị tự nhận' : 'tên tệp'}.</p>`
    : `<div class="kb-head">${kbHeading(item)}${page ? `<small>${esc(page.label)}</small>` : ''}</div>`;
  box.innerHTML = `${title}
    <div class="kb-actions"><button type="button" class="btn" data-kb-open>Mở tệp</button><button type="button" class="btn ghost" data-kb-reveal>Mở thư mục</button>
    <button type="button" class="btn ghost" data-kb-copy>Chép trích dẫn</button><button type="button" class="btn ghost" data-kb-name>Đổi tên</button>${card && kb.editing !== item.file ? '<button type="button" class="btn ghost" data-kb-extra>Bổ sung thông tin</button>' : ''}</div>
    <p class="kb-path">${esc(item.file)}</p>${kbNamed(item.file) ? `<p class="kb-note">${kbNamed(item.file)}: kho chỉ ghi tên tệp. Bấm Mở tệp để xem.</p>` : ''}${card ? (kb.editing === item.file ? kbExtraForm(card) : kbCard(card)) : text ? `<pre class="kb-page">${text}</pre>` : ''}`;
  $('.kb-page mark', box)?.scrollIntoView({ block: 'center' });
  const extra = $('.kb-extra', box);
  if (extra) {
    $('input', extra).focus();
    extra.oninput = () => { extra.dataset.dirty = '1'; };
    extra.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); kbEndRename(); } };
    extra.onsubmit = async (event) => {
      event.preventDefault();
      const input = Object.fromEntries(new FormData(extra));
      const saved = await ipc('kb:annotate', item.file, input).catch((error) => { toast(error.message, true); return null; });
      if (saved) kbEndRename();
    };
  }
  const form = $('.kb-rename', box);
  if (!form) return;
  const input = $('#kbName', form), code = $('#kbCode', form);
  input.focus(); input.select();
  form.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); kbEndRename(); } };
  form.onsubmit = async (event) => {
    event.preventDefault();
    const label = await ipc('kb:rename', item.file, input.value, code?.value || '').catch((error) => { toast(error.message, true); return null; });
    if (!label) return;
    for (const row of [...kb.results, ...kb.listed]) if (row.file === item.file) Object.assign(row, label);
    kbEndRename();
    kbResults();
  };
}

function kbEndRename() {
  kb.renaming = ''; kb.editing = '';
  const box = $('#kbPreview');
  if (box) box.innerHTML = '';
  void kbPreview();
}

async function kbSearch() {
  const seq = ++kb.seq;
  kb.list = '';
  const found = await ipc('kb:search', kb.query, { shelf: kb.shelf, type: kb.type }).catch((error) => { toast(error.message, true); return null; });
  if (!found || seq !== kb.seq) return;
  Object.assign(kb, { searching: true, results: found.results, total: found.total, files: found.files, selected: found.results.length ? 0 : -1 });
  kbSide(); kbResults(); void kbPreview();
}

// Cập nhật cột ngăn; đang quét thì hỏi tiến độ mỗi giây, kể cả khi đã sang màn hình khác.
function kbApply(info) {
  const finished = kbScanning && !info.progress.running;
  kb.info = info;
  kbRelabel();
  // Dự án đang chọn đã bị bỏ thì về ngăn Dự án.
  if (kb.shelf.includes('/') && !kbPicked().niche) { kb.shelf = kb.shelf.split('/')[0]; kb.sub = ''; kb.tree = null; }
  kbScanning = info.progress.running;
  clearTimeout(kbPoll);
  if (kbScanning) kbPoll = setTimeout(() => ipc('kb:info').then(kbApply).catch((error) => { kbScanning = false; toast(error.message, true); }), 1000);
  kbSide();
  if (finished) {
    toast('Đã quét xong.');
    if (kb.query.trim()) void kbSearch();
  } else if (!kb.query.trim() && !kb.list) kbResults();
  if (!kb.query.trim() && !kb.list) void kbBrowse();
}
const kbRun = (channel, ...args) => ipc(channel, ...args).then(kbApply).catch((error) => toast(error.message, true));

// Thư mục không hiện ra nên báo bằng lời là đã thêm.
async function kbAdd(shelf, many, source) {
  const count = () => (kb.info?.shelves || []).flatMap((item) => [item, ...item.niches]).map((item) => item.folders.map((folder) => item.id + folder.path).join()).join();
  const before = count();
  await kbRun('kb:add-folder', shelf, many, source);
  if (count() !== before) toast(`Đã thêm thư mục. Chọn ${shelf === 'projects' ? 'dự án' : 'ngăn đó'} rồi bấm Quét để đọc tài liệu.`);
  if (shelf === 'projects') await kbRun('kb:match', kbTabList());
}

function kbAddOneDrive(shelf) {
  modal(`<h2>Thêm thư mục · ${esc(kbShelfName(shelf))}</h2>
    <label for="kb_one_drive">Đường dẫn dùng chung trên OneDrive</label>
    <input id="kb_one_drive" type="text" maxlength="500" placeholder="OneDrive\\Kho\\01_TieuChuan">
    <p class="note">Bạn có thể dán đường dẫn hoặc chọn thư mục đã đồng bộ trên máy này.</p>
    <div class="actions"><button type="button" class="btn ghost" data-kb-pick-folder>Chọn thư mục…</button>
      <button type="button" class="btn" data-kb-save-folder>Lưu đường dẫn</button></div>`, (m) => {
    $('[data-kb-pick-folder]', m).onclick = () => { closeModal(); void kbAdd(shelf); };
    const input = $('#kb_one_drive', m), save = $('[data-kb-save-folder]', m);
    save.onclick = async () => {
      const value = input.value.trim();
      if (save.disabled || !value) return;
      save.disabled = true;
      try {
        kbApply(await ipc('kb:add-folder', shelf, false, value));
        if (m.isConnected) closeModal();
        toast('Đã lưu thư mục OneDrive. Chọn ngăn rồi bấm Quét để đọc tài liệu.');
      } catch (error) { toast(error.message, true); save.disabled = false; }
    };
    input.onkeydown = (event) => { if (event.key === 'Enter') save.click(); };
  });
}

// Gắn thư mục cho một dự án của tab Dự án rồi mở luôn dự án đó.
async function kbBind(list) {
  const linked = () => kb.info?.shelves.find((shelf) => shelf.id === 'projects')?.niches.find((niche) => niche.list === list);
  const before = linked()?.id;
  await kbRun('kb:bind', list);
  const niche = linked();
  if (!niche || niche.id === before) return;
  kb.seq++; kb.shelf = niche.id; kb.list = ''; kb.sub = ''; kb.tree = null; kbSide();
  if (!niche.files) toast('Đã gắn thư mục. Bấm Quét dự án để đọc tài liệu.');
  return kb.query.trim() ? kbSearch() : kbBrowse();
}

async function kbClick(event) {
  const target = event.target.closest('button');
  if (!target) return;
  const data = target.dataset;
  if (data.kbShelf !== undefined) {
    kb.seq++; kb.shelf = data.kbShelf; kb.list = ''; kb.sub = ''; kb.tree = null; kbSide();
    return kb.query.trim() ? kbSearch() : kbBrowse();
  }
  if (data.kbFolders !== undefined) { kb.folders = !kb.folders; return kbSide(); }
  if (data.kbDir !== undefined) { kb.seq++; kb.sub = data.kbDir; kb.selected = -1; kb.listed = []; kb.searching = false; void kbPreview(); return kbBrowse(); }
  if (data.kbLink !== undefined || data.kbExplorer !== undefined) return ipc('kb:open-folder', kb.shelf, data.kbLink ?? data.kbExplorer).catch((error) => toast(error.message, true));
  if (data.kbAdd === 'projects') { kb.adding = !kb.adding; return kbSide(); }
  if (data.kbAdd) return kbAddOneDrive(data.kbAdd);
  if (data.kbProject) { kb.adding = false; kbSide(); return kbAdd('projects', data.kbProject === 'many'); }
  if (data.kbRemove) return kbRun('kb:remove-folder', data.kbRemove, data.odId);
  if (data.kbBind) return kbBind(data.kbBind);
  if (data.kbUnbind) return kbRun('kb:unbind', data.kbUnbind);
  if (data.kbCreate !== undefined) return kbRun('kb:create-shelves');
  if (data.kbScan !== undefined) return kbRun('kb:scan', kb.shelf);
  if (data.kbStop !== undefined) return kbRun('kb:stop');
  if (data.kbList) {
    const seq = ++kb.seq;
    const listed = await ipc('kb:list', { status: data.kbList, shelf: kb.shelf });
    if (seq !== kb.seq) return;
    Object.assign(kb, { searching: false, list: data.kbList, listed: listed.map((item) => ({ ...item, page: -1 })), selected: -1 });
    kbSide(); kbResults(); void kbPreview();
    return;
  }
  if (data.kbCancel !== undefined) return kbEndRename();
  if (data.kbResult !== undefined) { kb.renaming = ''; kb.editing = ''; kb.selected = Number(data.kbResult); kb.seq++; kbResults(); void kbPreview(); return; }
  const item = kbSelected();
  if (!item) return;
  if (data.kbName !== undefined) { kb.editing = ''; kb.renaming = item.file; $('#kbPreview').innerHTML = ''; return kbPreview(); }
  if (data.kbExtra !== undefined) { kb.renaming = ''; kb.editing = item.file; return kbPreview(); }
  if (data.kbOpen !== undefined) return ipc('kb:open', item.file).catch((error) => toast(error.message, true));
  if (data.kbReveal !== undefined) return ipc('kb:reveal', item.file).catch((error) => toast(error.message, true));
  if (data.kbCopy !== undefined) {
    const label = item.match ? ', ' + item.label : '';
    const cite = item.code ? [item.code, item.name === item.file.split(/[\\/]/).pop() ? '' : item.name].filter(Boolean).join(' – ') : item.name;
    return navigator.clipboard.writeText(cite + label).then(() => toast('Đã chép trích dẫn.'), () => toast('Không chép được.', true));
  }
}

// render() chạy lại sau mỗi lần đồng bộ; giữ nguyên màn hình kho để không mất chữ đang gõ.
function renderKnowledge(main) {
  const tabs = JSON.stringify([kbTabList(), projectLists().map((list) => [list.project.category, list.project.subcategory, !!list.project.archived])]);
  const portable = JSON.stringify(S.local.knowledgeFolders || []);
  if ($('.kb', main)) {
    if (kb.portable !== portable) { kb.portable = portable; kbRun('kb:info'); }
    // Dự án bên tab đổi (đồng bộ từ máy khác): cập nhật tên và nhóm tại chỗ.
    if (tabs !== kb.tabs) { kb.tabs = tabs; kbRelabel(); kbSide(); kbRun('kb:match', kbTabList()); }
    return;
  }
  kb.tabs = tabs;
  kb.portable = portable;
  main.innerHTML = `<div class="kb">
    <nav id="kbSide" class="kb-side" aria-label="Các ngăn tài liệu"></nav>
    <section class="kb-center">
      <div class="kb-search"><input id="kbQuery" type="search" placeholder="Tìm trong tài liệu… (Ctrl+K)" aria-label="Tìm trong kho tri thức">
        <select id="kbType" aria-label="Loại tệp">${KB_TYPES.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select></div>
      <div id="kbResults" class="kb-results"></div>
    </section>
    <aside id="kbPreview" class="kb-preview" aria-label="Xem đoạn trích"></aside>
  </div>`;
  const input = $('#kbQuery', main), type = $('#kbType', main);
  input.value = kb.query;
  type.value = kb.type;
  input.oninput = () => {
    kb.query = input.value;
    clearTimeout(kbTyping);
    kbTyping = setTimeout(() => {
      if (kb.query.trim()) return void kbSearch();
      kb.seq++; kb.list = ''; kbSide(); void kbBrowse();
    }, 250);
  };
  type.onchange = () => { kb.seq++; kb.type = type.value; kb.list = ''; kbSide(); void (kb.query.trim() ? kbSearch() : kbBrowse()); };
  $('.kb', main).onclick = kbClick;
  kbSide(); kbResults(); void kbPreview();
  kbRun('kb:match', kbTabList());
}

if (document.documentElement.classList.contains('web')) $('#modeKb')?.remove();
else $('#modeKb').onclick = () => { closeModal(); S.mode = 'kb'; render(); $('#kbQuery')?.focus(); };
