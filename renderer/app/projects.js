// Dự án, danh sách công việc, xoá lịch/danh sách/cột.
'use strict';

let selectedProjectId = null;
const projectDrafts = new Map();
const projectLists = () => S.local.taskLists.filter((list) => Array.isArray(list.project?.columns) && list.project.columns.length);
const projectDate = (day) => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) ? parseYmd(day) : null;

/* --- xoá lịch, danh sách, dự án, cột --- */
// Hỏi chuyển mục bên trong sang nơi khác hay xoá cùng.
function removalFields({ count, noun, targets, allowDelete = true, hint = '' }) {
  if (!count) return `<p class="note">Không có ${noun} nào bên trong.</p>`;
  const options = targets.map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
  return `<p class="note">Bên trong có ${count} ${noun}${hint}.</p><div class="scope">
    ${targets.length ? `<label><input type="radio" name="rm_mode" value="move" checked> Chuyển sang</label><select id="rm_target" aria-label="Nơi nhận">${options}</select>` : ''}
    ${allowDelete ? `<label><input type="radio" name="rm_mode" value="delete" ${targets.length ? '' : 'checked'}> Xoá cả ${noun}</label>` : ''}
  </div>`;
}
// Mã nơi nhận, hoặc null nếu xoá cùng.
const removalChoice = (root) => ($('input[name=rm_mode]:checked', root)?.value === 'move' ? $('#rm_target', root).value : null);
const backupNote = (file) => `Đã xoá. Bản trước khi xoá: ${String(file).split(/[\\/]/).pop()}`;
function confirmRemoval({ title, confirmLabel, run, ...fields }) {
  modal(`<h2>${esc(title)}</h2>${removalFields(fields)}
    <p class="note">Dữ liệu được sao lưu trước khi xoá.</p>
    <div class="actions"><button type="button" class="btn ghost" id="rm_cancel">Huỷ</button><button type="button" class="btn danger" id="rm_ok">${esc(confirmLabel)}</button></div>`, (m) => {
    $('#rm_cancel', m).onclick = closeModal;
    $('#rm_cancel', m).focus();
    const ok = $('#rm_ok', m);
    ok.onclick = async () => {
      ok.disabled = true;
      try {
        await run(removalChoice(m));
        if (m.isConnected) closeModal();
        render();
      } catch (error) { toast(error.message, true); ok.disabled = false; }
    };
  });
}
const plainLists = (except) => S.local.taskLists.filter((l) => !l.project && l.id !== except).map((l) => [l.id, l.name]);
function openRemoveList(list) {
  const noun = list.project ? 'thẻ' : 'công việc', kind = list.project ? 'dự án' : 'danh sách';
  confirmRemoval({
    title: `Xoá ${kind} “${list.name}”?`, confirmLabel: `Xoá ${kind}`, noun, targets: plainLists(list.id),
    count: S.local.tasks.filter((t) => t.listId === list.id).length,
    run: async (moveTo) => {
      const result = await ipc('list:delete', { id: list.id, moveTo });
      S.local = result.local;
      if (S.tlist === 'local|' + list.id) S.tlist = '*';
      if (selectedProjectId === list.id) selectedProjectId = null;
      toast(backupNote(result.backup));
    },
  });
}
function openRemoveColumn(list, column) {
  confirmRemoval({
    title: `Xoá cột “${column.name}”?`, confirmLabel: 'Xoá cột', noun: 'thẻ', allowDelete: false,
    targets: list.project.columns.filter((c) => c.id !== column.id).map((c) => [c.id, c.name]),
    count: S.local.tasks.filter((t) => t.listId === list.id && t.project?.columnId === column.id).length,
    run: async (moveTo) => { S.local = await ipc('project:delete-column', { id: list.id, columnId: column.id, moveTo }); },
  });
}
function openList(list) {
  modal(`<h2>${list ? 'Sửa danh sách' : 'Danh sách mới'}</h2>
    <label for="list_name">Tên danh sách</label><input type="text" id="list_name" maxlength="100" value="${esc(list?.name)}">
    <div class="actions">${list && list.id !== 'local' ? '<button type="button" class="btn danger" id="list_delete">Xoá</button><span style="flex:1"></span>' : ''}<button type="button" class="btn ghost" id="list_close">Đóng</button><button type="button" class="btn" id="list_save">Lưu</button></div>`, (m) => {
    $('#list_close', m).onclick = closeModal;
    if ($('#list_delete', m)) $('#list_delete', m).onclick = () => openRemoveList(list);
    const save = $('#list_save', m);
    save.onclick = async () => {
      if (save.disabled) return;
      save.disabled = true;
      try {
        const result = await ipc('list:save', { id: list?.id, name: $('#list_name', m).value });
        S.local = result.local;
        S.tlist = 'local|' + result.id;
        if (m.isConnected) closeModal();
        render();
      } catch (error) { toast(error.message, true); }
      finally { save.disabled = false; }
    };
    $('#list_name', m).onkeydown = (event) => { if (event.key === 'Enter') save.click(); };
  });
}

function projectColorPicker(root, initial) {
  const preview = $('[data-color-preview]', root);
  const code = $('[data-color-code]', root);
  const channels = $$('[data-color-channel]', root);
  const hexField = $('[data-color-hex]', root);
  const modes = $$('[name=project_color_mode]', root);
  const panels = $$('[data-color-panel]', root);
  const reset = $('[data-color-reset]', root);
  const board = $('[data-color-board]', root);
  let color = safeColor(initial)?.toLowerCase() || null;
  let mode = 'rgb';

  const updateDisplay = (source) => {
    const hex = color || TASK_DEFAULT;
    preview.style.backgroundColor = color || '';
    code.textContent = color ? color.toUpperCase() : 'Màu lịch';
    reset.disabled = !color;
    if (source !== 'board') board.value = hex.toLowerCase();
    if (source !== 'rgb') {
      channels.forEach((field, index) => {
        field.value = String(parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16));
        field.setCustomValidity('');
      });
    }
    if (source !== 'hex') {
      hexField.value = hex.toUpperCase();
      hexField.setCustomValidity('');
    }
  };
  const setColor = (hex, source) => {
    color = hex;
    updateDisplay(source);
  };

  modes.forEach((radio) => {
    radio.onchange = () => {
      mode = radio.value;
      panels.forEach((panel) => { panel.hidden = panel.dataset.colorPanel !== mode; });
      updateDisplay();
    };
  });
  channels.forEach((field) => {
    field.oninput = () => {
      const valid = channels.map((input) => {
        const value = input.value.trim();
        const validChannel = /^\d{1,3}$/.test(value) && Number(value) <= 255;
        input.setCustomValidity(validChannel ? '' : 'Nhập số nguyên từ 0 đến 255.');
        return validChannel;
      });
      if (valid.every(Boolean)) {
        const hex = channels.map((input) => Number(input.value).toString(16).padStart(2, '0')).join('');
        setColor('#' + hex, 'rgb');
      }
    };
  });
  hexField.oninput = () => {
    const value = hexField.value.trim();
    const hex = safeColor(value.startsWith('#') ? value : '#' + value);
    hexField.setCustomValidity(hex ? '' : 'Nhập mã HEX gồm 6 ký tự, ví dụ #3D7577.');
    if (hex) setColor(hex.toLowerCase(), 'hex');
  };
  // Bảng pha màu của hệ thống: chọn màu bất kỳ.
  board.oninput = () => setColor(board.value.toLowerCase(), 'board');
  reset.onclick = () => setColor(null);
  updateDisplay();
  return {
    get: () => color,
    isValid: () => (mode === 'rgb' ? channels.every((field) => field.reportValidity()) : hexField.reportValidity()),
  };
}

function editProject(list, showColor = false) {
  const board = list?.project;
  modal(`<h2>${board ? 'Cài đặt dự án' : 'Tạo dự án'}</h2>
    <label for="project_name">Tên dự án</label><input type="text" id="project_name" maxlength="100" value="${esc(list?.name)}">
    <label for="project_category">Phân loại</label><input type="text" id="project_category" maxlength="40" list="project_categories" placeholder="Chọn loại đã khai báo hoặc gõ tên mới; có thể để trống" value="${esc(board?.category)}">
    <datalist id="project_categories">${optionList(categoryChoices())}</datalist>
    <label for="project_subcategory">Nhóm con</label><input type="text" id="project_subcategory" maxlength="40" list="project_subcategories" placeholder="Cấp dưới của phân loại; có thể để trống" value="${esc(board?.subcategory)}">
    <datalist id="project_subcategories">${optionList(subcategoryChoices(board?.category || ''))}</datalist>
    <details class="project-color-picker" ${showColor ? 'open' : ''}>
      <summary><span class="project-color-preview" data-color-preview aria-hidden="true"></span><span>Màu dự án</span><span class="project-color-code" data-color-code></span></summary>
      <div class="project-color-body">
        <div class="project-color-tools">
          <div class="project-color-modes" role="group" aria-label="Cách chọn màu">
            <label><input type="radio" name="project_color_mode" value="rgb" checked><span>RGB</span></label>
            <label><input type="radio" name="project_color_mode" value="hex"><span>HEX</span></label>
          </div>
          <button type="button" class="btn ghost" data-color-reset title="Dùng màu lịch">Mặc định</button>
        </div>
        <div class="project-color-rgb" data-color-panel="rgb">
          ${['R', 'G', 'B'].map((channel) => `<label>${channel}<input type="text" data-color-channel inputmode="numeric" maxlength="3" autocomplete="off"></label>`).join('')}
        </div>
        <div data-color-panel="hex" hidden>
          <input type="text" data-color-hex maxlength="7" aria-label="Mã màu HEX" spellcheck="false" autocomplete="off" placeholder="#3D7577">
        </div>
        <label class="project-color-board"><input type="color" data-color-board><span>Bảng pha màu: bấm ô này để chọn màu bất kỳ</span></label>
      </div>
    </details>
    <label for="project_description">Mô tả</label><textarea id="project_description" rows="3" maxlength="4000">${esc(board?.description)}</textarea>
    ${board ? `<label><input type="checkbox" id="project_archive" ${board.archived ? 'checked' : ''}> Lưu trữ dự án</label>` : ''}
    <div class="actions">${board ? '<button type="button" class="btn danger" id="project_delete">Xoá dự án</button><span style="flex:1"></span>' : ''}<button type="button" class="btn ghost" id="project_close">Đóng</button><button type="button" class="btn" id="project_save">Lưu</button></div>`, (m) => {
    const picker = projectColorPicker($('.project-color-picker', m), board?.color);
    $('#project_close', m).onclick = closeModal;
    if (board) $('#project_delete', m).onclick = () => openRemoveList(list);
    const category = $('#project_category', m), subcategory = $('#project_subcategory', m);
    const syncFolders = () => {
      subcategory.disabled = !category.value.trim();
      $('#project_subcategories', m).innerHTML = optionList(subcategoryChoices(category.value));
    };
    category.oninput = syncFolders;
    syncFolders();
    const save = $('#project_save', m);
    save.onclick = async () => {
      if (!picker.isValid()) return;
      save.disabled = true;
      // Cột được thêm, đổi tên, xoá ngay trên bảng; ở đây gửi lại đúng các cột đang có.
      const columns = (projectLists().find((entry) => entry.id === list?.id)?.project.columns || []).map(({ id, name }) => ({ id, name }));
      try {
        // Bảng mới luôn đánh dấu hoàn thành trên thẻ.
        const free = !board;
        const result = await ipc('project:save', { id: list?.id, name: $('#project_name', m).value, freeDone: free || undefined,
          description: $('#project_description', m).value, color: picker.get(), category: category.value, subcategory: subcategory.value, archived: !!$('#project_archive', m)?.checked, columns });
        S.local = result.local;
        selectedProjectId = result.id;
        projectPortfolio = false;
        if (!list) projectTab = 'board';
        if (m.isConnected) closeModal();
        render();
      } catch (error) { toast(error.message, true); }
      finally { save.disabled = false; }
    };
  });
}

const cardItems = (value) => Array.isArray(value) ? value : [];
function projectLabel(label) {
  const color = /^#[0-9a-f]{6}$/i.test(label?.color) ? label.color : '#4285f4';
  return `<span class="project-label" style="--project-label:${color}">${esc(label?.name)}</span>`;
}

function openArchivedProjectCards(list) {
  const cards = S.local.tasks.filter((task) => task.listId === list.id && task.project?.archived);
  modal(`<h2>Thẻ lưu trữ</h2>
    ${cards.length ? cards.map((task) => `<div class="project-archived-row"><span>${esc(task.title)}</span>
      <button type="button" class="btn ghost" data-restore-card="${esc(task.id)}">Khôi phục</button></div>`).join('') : '<p class="note">Chưa có thẻ lưu trữ.</p>'}
    <div class="actions"><button type="button" class="btn ghost" id="project_archive_close">Đóng</button></div>`, (m) => {
    $('#project_archive_close', m).onclick = closeModal;
    m.onclick = async (event) => {
      const action = event.target.closest('[data-restore-card]');
      if (!action || action.disabled) return;
      const task = S.local.tasks.find((entry) => entry.id === action.dataset.restoreCard);
      if (!task?.project?.archived) return;
      action.disabled = true;
      const saved = await saveTask({ ...task, project: { ...task.project, archived: false } });
      if (saved && m.isConnected) openArchivedProjectCards(list);
      else action.disabled = false;
    };
  });
}

/* --- Công việc --- */
let taskStatsOpen = true;
const taskStatsTitles = [
  ['done', 'Đã hoàn thành'], ['scheduled', 'Chưa đến hạn'], ['overdue', 'Quá hạn'], ['unscheduled', 'Chưa ấn định']
];

function summarizeTaskView(items, today) {
  const totals = { total: items.length, done: 0, scheduled: 0, overdue: 0, unscheduled: 0 };
  for (const task of items) {
    if (task.done) totals.done++;
    else if (!task._d) totals.unscheduled++;
    else if (task._d < today) totals.overdue++;
    else totals.scheduled++;
  }
  return totals;
}

function renderTaskStats(items, lists, today) {
  const total = summarizeTaskView(items, today);
  const fmt = new Intl.NumberFormat('vi');
  const percent = (value) => total.total ? (100 * value) / total.total : 0;
  let cumulative = 0;
  const slices = taskStatsTitles.filter(([key]) => total[key]).map(([key]) => {
    const start = percent(cumulative);
    cumulative += total[key];
    return `var(--task-stat-${key}) ${start}% ${percent(cumulative)}%`;
  });
  if (slices.length === 1) slices.push('transparent 100%');
  const ringStyle = slices.length ? `style="--task-stats-ring:conic-gradient(from -90deg,${slices.join(',')})"` : '';
  const legend = taskStatsTitles.map(([key, label]) => `<div><dt><i data-status="${key}" aria-hidden="true"></i>${label}</dt><dd>${fmt.format(total[key])}</dd></div>`).join('');
  const listNames = new Map(lists.map((list) => [listKey(list), list.name]));
  const byList = new Map();
  const priorities = [];
  for (const task of items) {
    const key = `${task.accountId}|${task.listId}`;
    if (!byList.has(key)) byList.set(key, []);
    byList.get(key).push(task);
    if (!task.done && (!task._d || task._d <= today)) priorities.push(task);
  }
  const ranked = priorities.sort((a, b) => (a._d ? +a._d : Infinity) - (b._d ? +b._d : Infinity) ||
    Number(b.priority === 'high') - Number(a.priority === 'high'));
  const priorityRows = ranked.slice(0, 6).map((task) => {
    const status = !task._d ? 'unscheduled' : task._d < today ? 'overdue' : 'scheduled';
    const label = status === 'scheduled' ? 'Hôm nay' : taskStatsTitles.find(([key]) => key === status)[1];
    const date = task._d ? `${task._d.getDate()}/${task._d.getMonth() + 1}` : '—';
    const list = listNames.get(`${task.accountId}|${task.listId}`);
    return `<tr><th scope="row"><button type="button" data-task="${esc(task._key)}">${esc(task.title)}</button>${list ? `<small>${esc(list)}</small>` : ''}</th>
      <td>${date}</td><td><span class="task-stats-status" data-status="${status}">${label}</span></td></tr>`;
  }).join('');
  const listRows = [...byList].map(([key, tasks]) => ({
    key, name: listNames.get(key) || 'Danh sách không xác định', counts: summarizeTaskView(tasks, today)
  })).sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const cells = (counts) => [counts.total, counts.done, counts.total - counts.done, counts.overdue, counts.unscheduled]
    .map((value) => `<td>${fmt.format(value)}</td>`).join('');
  return `<details class="task-stats" ${taskStatsOpen ? 'open' : ''}>
    <summary>Tổng quan công việc</summary>
    <div class="task-stats-body">
      <section class="task-stats-panel task-stats-priorities" aria-label="Việc cần chú ý">
        <h3>Việc cần chú ý trước</h3>
        ${priorityRows ? `<table><thead><tr><th scope="col">Công việc</th><th scope="col">Hạn chót</th><th scope="col">Trạng thái</th></tr></thead><tbody>${priorityRows}</tbody></table>` : '<p class="task-stats-empty">Không có việc quá hạn, đến hạn hôm nay hoặc chưa ấn định.</p>'}
      </section>
      <section class="task-stats-panel task-stats-chart" aria-label="Biểu đồ theo trạng thái">
        <h3>Phân bổ trạng thái</h3>
        <div class="task-stats-ring" ${ringStyle}><div><strong>${Math.round(percent(total.done))}%</strong><span>Hoàn thành</span></div></div>
        <dl class="task-stats-key">${legend}</dl>
      </section>
    </div>
    ${listRows.length ? `<details class="task-stats-breakdown"><summary>Thống kê theo danh sách</summary>
      <div class="task-stats-table" tabindex="0" role="region" aria-label="Bảng thống kê theo danh sách">
        <table><thead><tr><th scope="col">Danh sách</th><th scope="col">Tổng</th><th scope="col">Đã xong</th>
          <th scope="col">Chưa xong</th><th scope="col">Quá hạn</th><th scope="col">Chưa ấn định</th></tr></thead>
          <tbody>${listRows.map(({ key, name, counts }) => `<tr><th scope="row">${listNames.has(key) && S.tlist === '*' ? `<button type="button" data-tl="${esc(key)}">${esc(name)}</button>` : esc(name)}</th>${cells(counts)}</tr>`).join('')}</tbody>
          <tfoot><tr><th scope="row">${S.tlist === '*' ? 'Tất cả' : 'Tổng danh sách'}</th>${cells(total)}</tr></tfoot>
        </table>
      </div>
    </details>` : ''}
  </details>`;
}

function renderTasksView(m) {
  const lists = [...S.local.taskLists.map((l) => ({ ...l, accountId: 'local' })), ...S.rLists];
  const all = tasks().map((task) => ({ ...task, _d: projectDate(task.project?.deadline) || task._d }));
  const today = sod(new Date()), nextW = addDays(today, 7);
  const inList = (t) => S.tlist === '*' || `${t.accountId}|${t.listId}` === S.tlist;
  const scoped = all.filter(inList);
  const counts = { all: scoped.filter((t) => !t.done).length };
  const pass = { all: (t) => !t.done, today: (t) => !t.done && t._d && sameDay(t._d, today), soon: (t) => !t.done && t._d && t._d >= today && t._d < nextW, over: (t) => !t.done && t._d && t._d < today, done: (t) => t.done };
  const F = [['all', 'Chưa xong'], ['today', 'Hôm nay'], ['soon', '7 ngày tới'], ['over', 'Quá hạn'], ['done', 'Đã hoàn thành']];
  const rows = scoped.filter(pass[S.tfilter]);
  const groups = S.tfilter === 'all' ? [['Quá hạn', rows.filter((t) => t._d && t._d < today)], ['Hôm nay', rows.filter((t) => t._d && sameDay(t._d, today))], ['Sắp tới', rows.filter((t) => t._d && t._d > today)], ['Không có hạn', rows.filter((t) => !t._d)]] : [[F.find((f) => f[0] === S.tfilter)[1], rows]];
  const pri = { high: 0, normal: 1, low: 2 }; const sorter = (a, b) => (a._d || 1e15) - (b._d || 1e15) || pri[a.priority || 'normal'] - pri[b.priority || 'normal'];
  const row = (t) => { const over = t._d && t._d < today && !t.done; return `<div class="t-row" ${taskData(t)}><div class="chk ${t.done ? 'on' : ''}" data-chk="${esc(t._key)}" style="${t.done ? '' : 'border-color:' + esc(t._c)}">${t.done ? '✓' : ''}</div><span class="t-title ${t.done ? 'done' : ''}">${esc(t.title)}</span><div class="t-meta">${t.priority === 'high' ? '<span class="tag high">Cao</span>' : t.priority === 'low' ? '<span class="tag low">Thấp</span>' : ''}${t._d ? `<span class="tag ${over ? 'over' : ''}">${t._d.getDate()}/${t._d.getMonth() + 1}</span>` : ''}<span class="dot" style="background:${esc(t._c)}" title="${esc((listOf(t) || {}).name || '')}"></span></div></div>`; };
  m.innerHTML = `<div class="t-wrap"><div class="t-side"><h4>Bộ lọc</h4>${F.map(([k, l]) => `<button data-tf="${k}" class="${S.tfilter === k ? 'on' : ''}">${l}</button>`).join('')}<div class="t-lists-head"><h4>Danh sách</h4><button type="button" class="icon-btn sm" data-list-new title="Danh sách mới" aria-label="Danh sách mới">＋</button></div><button data-tl="*" class="${S.tlist === '*' ? 'on' : ''}">Tất cả (${counts.all})</button>${lists.map((l) => `<div class="t-list"><button data-tl="${esc(l.accountId + '|' + l.id)}" class="${S.tlist === l.accountId + '|' + l.id ? 'on' : ''}">${esc(l.name)}</button>${l.accountId === 'local' && !l.project ? `<button type="button" class="icon-btn sm" data-list-edit="${esc(l.id)}" title="Sửa danh sách" aria-label="Sửa danh sách ${esc(l.name)}">✎</button>` : ''}</div>`).join('')}</div>` +
    `<div class="t-main"><div class="t-add"><input id="quickTask" placeholder="Thêm công việc mới rồi nhấn Enter…"><button class="btn" id="quickAdd">Thêm</button><button class="btn ghost" data-new="task">Chi tiết…</button></div>` +
    renderTaskStats(scoped, lists, today) +
    (groups.every(([, r]) => !r.length) ? '<div class="empty">Không có công việc nào.</div>' : groups.map(([name, r]) => r.length ? `<div class="t-group"><h3>${name} (${r.length})</h3>${r.sort(sorter).map(row).join('')}</div>` : '').join('')) + '</div></div>';
  const stats = $('.task-stats', m);
  stats.ontoggle = () => { taskStatsOpen = stats.open; };
  const qi = $('#quickTask'); qi.onkeydown = (e) => { if (e.key === 'Enter') quickAdd(); }; $('#quickAdd').onclick = quickAdd;
}
async function quickAdd() {
  const i = $('#quickTask'); const title = i.value.trim(); if (!title) return;
  let accountId = 'local', listId = 'local'; if (S.tlist !== '*') [accountId, listId] = S.tlist.split('|');
  i.value = ''; await saveTask({ accountId, listId, title, due: S.tfilter === 'today' ? ymd(new Date()) : null, done: false, priority: 'normal', notes: '' });
}
