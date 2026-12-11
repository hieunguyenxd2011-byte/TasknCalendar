// Giao diện dự án kiểu Trello: cột trái, đầu bảng, danh sách, thẻ, kéo thả.
'use strict';

// Tuỳ chọn hiển thị riêng của máy đang dùng; mất cũng không ảnh hưởng dữ liệu.
function viewPref(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem('tnc-' + key));
    localStorage.setItem('tnc-' + key, JSON.stringify(value));
  } catch { /* trình duyệt chặn bộ nhớ cục bộ */ }
  return null;
}
const collapsedLanes = new Set(cardItems(viewPref('collapsed')));
// Chỉ dùng trên màn hình hẹp: danh sách dự án mở đè lên bảng.
let sideOpen = false;
const closedCategories = new Set(cardItems(viewPref('closedCategories')));

function projectCard(task, project) {
  const meta = task.project || {};
  const checks = ProjectStats.checks(task);
  const labels = cardItems(meta.labels), members = ProjectStats.members(task);
  const image = safeImage(meta.cover), color = safeColor(meta.cover);
  const boardColor = safeColor(project.color);
  const comments = cardItems(meta.comments).length, links = cardItems(meta.links).length + cardItems(meta.files).length;
  const badges = [
    dateBadge(task),
    task.notes ? '<span class="tl-badge" title="Có mô tả">≡</span>' : '',
    comments ? `<span class="tl-badge" title="Nhận xét">💬 ${comments}</span>` : '',
    links ? `<span class="tl-badge" title="Tệp, đường dẫn, liên kết đính kèm">📎 ${links}</span>` : '',
    checks.total ? `<span class="tl-badge ${checks.done === checks.total ? 'good' : ''}" title="Việc cần làm">☑ ${checks.done}/${checks.total}</span>` : '',
    task.priority === 'high' ? '<span class="tl-badge bad">Ưu tiên cao</span>' : '',
    projectDate(task.due) && task.due !== ProjectStats.deadlineOf(task) ? `<button type="button" class="tl-badge project-calendar-link" data-project-date="${esc(task.due)}" title="Xem trên lịch">📅 ${trelloDay(task.due)}</button>` : '',
  ].join('');
  return `<article class="project-card ${task.done ? 'is-done' : ''}" data-project-card="${esc(task.id)}"${boardColor ? ` data-project-color style="--project-accent:${boardColor}"` : ''}${project.archived ? '' : ' draggable="true"'}>
    ${image ? `<img class="tl-cover" src="${esc(image)}" alt="" draggable="false">` : color ? `<div class="tl-cover plain" style="background:${color}"></div>` : ''}
    ${project.archived ? '' : `<button type="button" class="tl-edit" data-card-menu="${esc(task.id)}" title="Thao tác nhanh" aria-label="Thao tác nhanh với ${esc(task.title)}">✎</button>`}
    <div class="tl-card-main">
      ${labels.length ? `<div class="tl-bars">${labels.map((label) => `<span style="background:${safeColor(label.color) || '#579dff'}" title="${esc(label.name)}"><em>${esc(label.name)}</em></span>`).join('')}</div>` : ''}
      <div class="tl-title-row">
        ${project.archived ? '' : `<button type="button" class="tl-check ${task.done ? 'on' : ''}" data-card-done="${esc(task.id)}" aria-pressed="${!!task.done}" title="${task.done ? 'Bỏ đánh dấu hoàn thành' : 'Đánh dấu hoàn thành'}">✓</button>`}
        <button type="button" class="project-card-title" data-card-open="${esc(task.id)}">${esc(task.title)}</button>
      </div>
      ${badges ? `<div class="tl-badges">${badges}</div>` : ''}
      ${members.length ? `<div class="tl-avatars end">${members.map(avatar).join('')}</div>` : ''}
    </div>
  </article>`;
}

// Sự kiện trên lịch đã gắn với dự án: sắp tới trước (gần nhất trên cùng), đã qua xếp sau.
function projectEvents(listId) {
  const now = sod(new Date()), calendars = new Map(allCals().map((c) => [calKey(c), c])), query = S.q.toLowerCase();
  const rows = S.local.events.filter((event) => event.projectId === listId && (!query || event.title.toLowerCase().includes(query))).map((event) => {
    const next = event.recurrence ? Recur.expand(event, now, addDays(now, 730))[0] : null;
    return deco(next ? occurrence(event, next) : event, calendars.get(event.accountId + '|' + event.calId));
  }).map((event) => ({ event, past: +event._e <= +now }));
  return rows.sort((a, b) => a.past - b.past || (a.past ? b.event._s - a.event._s : a.event._s - b.event._s));
}

function eventLane(list) {
  const rows = projectEvents(list.id), archived = list.project.archived;
  if (archived && !rows.length) return '';
  const collapsed = collapsedLanes.has(list.id + '|events');
  return `<section class="project-lane tl-events ${collapsed ? 'collapsed' : ''}">
    <header class="project-lane-header"><h3>Sự kiện trên lịch</h3><span class="tl-count">${rows.length}</span>
      <button type="button" class="icon-btn sm" data-lane-collapse="events" title="${collapsed ? 'Mở rộng' : 'Thu gọn'}" aria-label="${collapsed ? 'Mở rộng' : 'Thu gọn'} cột sự kiện" aria-expanded="${!collapsed}">${collapsed ? '⇤⇥' : '⇥⇤'}</button></header>
    <div class="project-cards">${rows.map(({ event, past }) => `<button type="button" class="project-card tl-event ${past ? 'past' : ''}" data-board-event="${esc(event.id)}" style="--event:${safeColor(event._c) || '#4f8cff'}">
      <b>${esc(event.title)}</b><small>${esc(previewRange(event._s, event._e, event.allDay))}${event._rec ? ' · Lặp lại' : ''}</small></button>`).join('') || '<p class="tl-hint">Sự kiện gắn với dự án này sẽ hiện ở đây.</p>'}</div>
    ${archived ? '' : '<button type="button" class="project-add-card" data-board-event-new>＋ Thêm sự kiện</button>'}
  </section>`;
}

function boardMarkup(list) {
  const project = list.project, today = ymd(new Date());
  const rows = ProjectStats.filter(ProjectStats.rows([list], S.local.tasks), { ...projectTable, column: '', query: S.q }, today);
  return `<div class="project-board" data-board-id="${esc(list.id)}">
    ${eventLane(list)}
    ${project.columns.map((column, index) => {
    const visible = rows.filter((row) => row.columnIndex === index).map((row) => row.task)
      .sort((a, b) => (a.project?.position || 0) - (b.project?.position || 0) || a.id.localeCompare(b.id));
    const key = list.id + '|' + column.id, draft = projectDrafts.get(key), collapsed = collapsedLanes.has(key);
    const color = safeColor(column.color);
    return `<section class="project-lane ${collapsed ? 'collapsed' : ''} ${color ? 'tinted' : ''}" data-project-column="${esc(column.id)}"${color ? ` style="--lane:${color}"` : ''}>
      <header class="project-lane-header" ${project.archived ? '' : 'draggable="true"'}>
        <h3>${project.archived ? esc(column.name) : `<button type="button" class="tl-lane-name" data-lane-rename="${esc(column.id)}" title="Bấm để đổi tên, kéo để đổi chỗ">${esc(column.name)}</button>`}${column.done ? ' <i title="Thẻ vào đây được tính là hoàn thành">✓</i>' : ''}</h3>
        <span class="tl-count">${visible.length}</span>
        <button type="button" class="icon-btn sm" data-lane-collapse="${esc(column.id)}" title="${collapsed ? 'Mở rộng' : 'Thu gọn'}" aria-label="${collapsed ? 'Mở rộng' : 'Thu gọn'} danh sách ${esc(column.name)}" aria-expanded="${!collapsed}">${collapsed ? '⇤⇥' : '⇥⇤'}</button>
        ${project.archived ? '' : `<button type="button" class="icon-btn sm" data-lane-menu="${esc(column.id)}" title="Thao tác danh sách" aria-label="Thao tác danh sách ${esc(column.name)}">⋯</button>`}
      </header>
      <div class="project-cards">${visible.map((task) => projectCard(task, project)).join('')}</div>
      ${project.archived ? '' : `<button type="button" class="project-add-card" data-project-add="${esc(column.id)}" ${draft !== undefined ? 'hidden' : ''}>＋ Thêm thẻ</button>
      <form class="project-inline-card" data-project-compose="${esc(column.id)}" ${draft === undefined ? 'hidden' : ''}>
        <input type="text" name="title" maxlength="160" aria-label="Tiêu đề thẻ" placeholder="Nhập tiêu đề thẻ…" value="${esc(draft)}" required>
        <div><button type="submit" class="btn">Thêm thẻ</button><button type="button" class="icon-btn sm" data-project-cancel-add title="Đóng" aria-label="Đóng">×</button></div>
      </form>`}
    </section>`;
  }).join('')}
    ${project.archived ? '' : `<form class="project-new-lane">
      <input type="text" name="columnName" maxlength="64" aria-label="Tên danh sách mới" placeholder="＋ Thêm danh sách khác" required>
      <button type="submit" class="btn">Thêm</button></form>`}
  </div>`;
}

// Cột trái: danh sách dự án.
function boardListMarkup(lists, current, portfolio) {
  const item = (list) => {
    const open = S.local.tasks.filter((task) => task.listId === list.id && !task.done && !task.project?.archived).length;
    return `<button type="button" class="tl-board-item" data-project-select="${esc(list.id)}" ${!portfolio && list.id === current?.id ? 'aria-current="page"' : ''}>
      ${projectColorMark(list.project.color)}<span>${esc(list.name)}</span><small title="Thẻ chưa xong">${open}</small></button>`;
  };
  const archived = lists.filter((list) => list.project.archived);
  const groups = ProjectStats.folderTree(lists.filter((list) => !list.project.archived), declaredFolders().categories);
  // Cây ba cấp: loại › nhóm con › dự án. Chỉ chia khi đã có ít nhất một dự án được phân loại.
  const folder = (key, name, count, children, path) => {
    const closed = closedCategories.has(key);
    return `<div class="tl-node"><div class="tl-folder-row"><button type="button" class="tl-folder" data-category-toggle="${esc(key)}" aria-expanded="${!closed}"><i>${closed ? '▸' : '▾'}</i>${projectIcon(path?.[1] ? 'subcategory' : 'category')}<span>${esc(name)}</span><small title="Số dự án">${count}</small></button>
      ${path ? `<button type="button" class="icon-btn sm tl-rename" data-folder-rename="${esc(path[0])}" data-folder-sub="${esc(path[1])}" title="Đổi tên" aria-label="Đổi tên ${esc(name)}">✎</button>` : ''}</div>
      ${closed ? '' : `<div class="tl-children">${children()}</div>`}</div>`;
  };
  const tree = !groups.some((group) => group.key) ? groups.flatMap((group) => group.lists.map(item)).join('')
    : groups.map((group) => folder(group.key, group.name || 'Chưa phân loại', group.lists.length, () =>
      ProjectStats.byCategory(group.lists, ProjectStats.subcategoryOf).map((sub) => sub.key
        ? folder(group.key + '|' + sub.key, sub.name, sub.lists.length, () => sub.lists.map(item).join(''), [group.name, sub.name])
        : sub.lists.map(item).join('')).join(''), group.key ? [group.name, ''] : null)).join('');
  return `<nav class="tl-boards" aria-label="Danh sách dự án">
    <header><h2>${projectIcon('projects')} Dự án</h2><span><button type="button" class="icon-btn sm" data-folder-manage title="Khai báo phân loại, nhóm con" aria-label="Khai báo phân loại, nhóm con">${projectIcon('manage')}</button><button type="button" class="icon-btn sm" data-project-new title="Tạo bảng mới" aria-label="Tạo bảng mới">＋</button><button type="button" class="icon-btn sm tl-side-toggle" data-side="close" title="Đóng" aria-label="Đóng danh sách dự án">×</button></span></header>
    <div class="tl-board-list">
      ${lists.length ? `<button type="button" class="tl-board-item" data-project-all ${portfolio ? 'aria-current="page"' : ''}><i>▦</i><span>Tất cả dự án</span></button>` : '<p class="tl-hint">Chưa có dự án.</p>'}
      ${tree}
      ${archived.length ? `<details ${!portfolio && current?.project.archived ? 'open' : ''}><summary>Lưu trữ (${archived.length})</summary>${archived.map(item).join('')}</details>` : ''}
    </div>
  </nav>`;
}

const sideButton = `<button type="button" class="tl-tool tl-side-toggle" data-side="open" title="Danh sách dự án" aria-label="Mở danh sách dự án">${projectIcon('projects')}</button>`;

function headMarkup(list, portfolio) {
  if (portfolio) return `<header class="tl-head">${sideButton}<h2>Tất cả dự án</h2></header>`;
  const project = list.project, filters = ['column', 'priority'].filter((key) => projectTable[key]).length + (projectTable.status !== 'all') + (projectTable.assignee !== null) + (projectTable.label !== null);
  const members = knownMembers(list.id);
  return `<header class="tl-head">
    ${sideButton}
    <h2><button type="button" data-project-settings title="${esc(project.description || 'Cài đặt dự án')}">${esc(list.name)}</button>${project.archived ? ' <small>(lưu trữ)</small>' : ''}</h2>
    <button type="button" class="tl-tool project-color-control" data-project-settings="color" title="Cài đặt màu dự án" aria-label="Cài đặt màu dự án">${projectColorMark(project.color, true)}</button>
    <button type="button" class="tl-tool tl-category" data-category-pick title="Phân loại dự án">${projectIcon('category')} ${esc(projectPath(list) || 'Phân loại')}</button>
    ${projectTabBar()}
    <span class="tl-space"></span>
    <div class="tl-avatars filter">${members.slice(0, 8).map((name) => `<button type="button" data-member="${esc(name)}" aria-pressed="${projectTable.assignee?.toLowerCase() === name.toLowerCase()}" aria-label="Lọc theo ${esc(name)}">${avatar(name)}</button>`).join('')}${members.length > 8 ? `<span class="tl-more">+${members.length - 8}</span>` : ''}</div>
    <button type="button" class="tl-tool ${filters ? 'on' : ''}" data-board-filter title="Lọc thẻ">☰ Lọc${filters ? ` (${filters})` : ''}</button>
    <button type="button" class="tl-tool" data-project-archived title="Thẻ đã lưu trữ">🗄 Lưu trữ</button>
    <button type="button" class="tl-tool" data-project-settings title="Cài đặt dự án" aria-label="Cài đặt dự án">⋯</button>
  </header>`;
}

function openBoardFilter(anchor, list, redraw) {
  const items = ProjectStats.rows([list], S.local.tasks);
  const labels = [...new Set(items.flatMap(({ task }) => cardItems(task.project?.labels).map((label) => label.name)))];
  const option = (value, name, selected) => `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(name)}</option>`;
  const field = (name, title, options) => `<label>${title}<select data-project-filter="${name}">${options.join('')}</select></label>`;
  projectPop(anchor, 'Lọc thẻ', `
    ${field('status', 'Trạng thái', PROJECT_STATUS.map(([value, name]) => option(value, name, projectTable.status === value)))}
    ${field('assignee', 'Thành viên', [option('', 'Mọi người', projectTable.assignee === null), option('=', 'Chưa giao', projectTable.assignee === ''), ...knownMembers(list.id).map((name) => option('=' + name, name, projectTable.assignee?.toLowerCase() === name.toLowerCase()))])}
    ${field('label', 'Nhãn', [option('', 'Mọi nhãn', projectTable.label === null), ...labels.map((name) => option('=' + name, name, projectTable.label === name))])}
    ${field('priority', 'Ưu tiên', [option('', 'Mọi ưu tiên', !projectTable.priority), ...Object.entries(PRIORITY_NAMES).map(([value, name]) => option(value, name, projectTable.priority === value))])}
    <button type="button" class="btn ghost" data-clear>Bỏ lọc</button>`, (pop) => {
    pop.onchange = (event) => {
      const { projectFilter } = event.target.dataset;
      const value = event.target.value;
      // Tiền tố "=" phân biệt "tất cả" với "chưa giao".
      projectTable[projectFilter] = projectFilter === 'assignee' || projectFilter === 'label' ? (value ? value.slice(1) : null) : value;
      redraw();
    };
    $('[data-clear]', pop).onclick = () => { resetProjectFilters(); closeProjectPop(); redraw(); };
  });
}

function renameColumn(list, column) {
  modal(`<h2>Đổi tên danh sách</h2><label for="pc_column_name">Tên danh sách</label>
    <input id="pc_column_name" type="text" maxlength="64" value="${esc(column.name)}">
    <div class="actions"><button type="button" class="btn ghost" id="pc_column_close">Đóng</button><button type="button" class="btn" id="pc_column_save">Lưu</button></div>`, (m) => {
    $('#pc_column_close', m).onclick = closeModal;
    const save = async () => {
      const name = $('#pc_column_name', m).value.trim();
      if (!name) return toast('Hãy nhập tên danh sách.', true);
      if (await saveBoard(list.id, (current) => ({ columns: current.project.columns.map((c) => (c.id === column.id ? { ...c, name } : c)) })) && m.isConnected) closeModal();
    };
    $('#pc_column_save', m).onclick = save;
    $('#pc_column_name', m).onkeydown = (event) => { if (event.key === 'Enter') save(); };
  });
}

function moveColumn(listId, columnId, targetIndex) {
  return saveBoard(listId, (current) => {
    const columns = [...current.project.columns];
    const from = columns.findIndex((column) => column.id === columnId);
    if (from >= 0 && targetIndex >= 0 && targetIndex < columns.length) columns.splice(targetIndex, 0, ...columns.splice(from, 1));
    return { columns };
  });
}

function openLaneMenu(anchor, list, column, showComposer) {
  const index = list.project.columns.findIndex((entry) => entry.id === column.id);
  projectPop(anchor, 'Thao tác', `<button type="button" data-do="add">Thêm thẻ</button><button type="button" data-do="rename">Đổi tên danh sách</button>
    <button type="button" data-do="left" ${index ? '' : 'disabled'}>Chuyển sang trái</button><button type="button" data-do="right" ${index < list.project.columns.length - 1 ? '' : 'disabled'}>Chuyển sang phải</button>
    <h4>Màu danh sách</h4><div class="tl-swatches">${LIST_COLORS.map(([color, name]) => `<button type="button" data-color="${color}" style="background:${color}" title="${name}" aria-label="${name}"></button>`).join('')}</div>
    <button type="button" data-color="">Bỏ màu</button>
    ${list.project.columns.length > 1 ? '<button type="button" class="danger" data-do="delete">Xoá danh sách…</button>' : ''}`, (pop) => {
    pop.classList.add('menu-pop');
    pop.onclick = (event) => {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      closeProjectPop();
      const { color } = button.dataset, action = button.dataset.do;
      if (color !== undefined) saveBoard(list.id, (current) => ({ columns: current.project.columns.map((c) => (c.id === column.id ? { ...c, color: color || null } : c)) }));
      if (action === 'add') showComposer();
      if (action === 'rename') renameColumn(list, column);
      if (action === 'left' || action === 'right') moveColumn(list.id, column.id, index + (action === 'left' ? -1 : 1));
      if (action === 'delete') openRemoveColumn(list, column);
    };
  });
}

function openCardMenu(anchor, list, task) {
  projectPop(anchor, 'Thao tác nhanh', `<button type="button" data-do="open">Mở thẻ</button><button type="button" data-do="edit">Sửa đầy đủ</button>
    <h4>Chuyển đến</h4>${list.project.columns.filter((column) => column.id !== task.project?.columnId).map((column) => `<button type="button" data-move="${esc(column.id)}">${esc(column.name)}</button>`).join('')}
    <h4></h4><button type="button" data-do="archive">Lưu trữ</button><button type="button" class="danger" data-do="delete">Xoá thẻ</button>`, (pop) => {
    pop.classList.add('menu-pop');
    pop.onclick = async (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      closeProjectPop();
      const action = button.dataset.do;
      if (button.dataset.move) {
        try { await moveProjectTask({ id: task.id, columnId: button.dataset.move }); render(); }
        catch (error) { toast(error.message, true); }
      }
      if (action === 'open') openProjectCard(task, list);
      if (action === 'edit') openTask(task);
      if (action === 'archive') saveTask({ ...task, project: { ...task.project, archived: true } });
      if (action === 'delete') deleteTask(task);
    };
  });
}

// Giữ chuột ở vùng trống rồi kéo để cuộn bảng sang ngang. Cảm ứng đã tự cuộn nên chỉ xử lý chuột.
function bindBoardPan(board) {
  board.onpointerdown = (start) => {
    const { target } = start;
    if (start.pointerType !== 'mouse' || start.button !== 0
      || target.closest('[data-project-card],.project-card,.project-lane-header,button,input,textarea,select,a,form')) return;
    // Bấm trên thanh cuộn của bảng hay của cột thì để trình duyệt xử lý.
    const box = target.getBoundingClientRect();
    if (start.clientX - box.left >= target.clientLeft + target.clientWidth || start.clientY - box.top >= target.clientTop + target.clientHeight) return;
    const from = board.scrollLeft;
    const end = () => {
      for (const type of ['pointerup', 'pointercancel']) window.removeEventListener(type, end);
      window.removeEventListener('pointermove', move);
      board.classList.remove('project-panning');
    };
    function move(event) {
      if (!(event.buttons & 1)) return end();
      const distance = event.clientX - start.clientX;
      if (Math.abs(distance) >= 4) board.classList.add('project-panning');
      if (board.classList.contains('project-panning')) board.scrollLeft = from - distance;
    }
    window.addEventListener('pointermove', move);
    for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, end);
  };
}

// Kéo thả thẻ và danh sách.
function bindBoardDrag(workspace, board, list, main) {
  let dragging = null;
  const marks = ['project-drop', 'project-drop-before', 'project-drop-left', 'project-drop-right', 'project-dragging'];
  const clear = (names) => { for (const element of $$(names.map((name) => '.' + name).join(','), workspace)) element.classList.remove(...names); };
  const reset = () => { dragging = null; clear(marks); };
  function dropPoint(event) {
    const lane = event.target.closest('[data-project-column]');
    if (!lane) return;
    if (dragging.lane) {
      if (dragging.lane === lane.dataset.projectColumn) return;
      const rect = lane.getBoundingClientRect();
      return { lane, after: event.clientX >= rect.left + rect.width / 2 };
    }
    const cards = $$('[data-project-card]', lane).filter((element) => element.dataset.projectCard !== dragging.card);
    const before = cards.find((element) => {
      const rect = element.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    });
    return { lane, before };
  }
  workspace.ondragstart = (event) => {
    const source = event.target.closest('[data-project-card],.project-lane-header');
    if (!source) return;
    if (source.dataset.projectCard) dragging = { card: source.dataset.projectCard };
    else dragging = { lane: source.closest('[data-project-column]').dataset.projectColumn };
    closeProjectPop();
    (dragging.lane ? source.closest('.project-lane') : source).classList.add('project-dragging');
    event.dataTransfer.setData('text/plain', 'project');
    event.dataTransfer.effectAllowed = 'move';
  };
  workspace.ondragover = (event) => {
    if (!dragging) return;
    clear(marks.slice(0, 4));
    const target = dropPoint(event);
    if (!target) return;
    event.preventDefault();
    if (dragging.lane) return target.lane.classList.add(target.after ? 'project-drop-right' : 'project-drop-left');
    target.lane.classList.add('project-drop');
    target.before?.classList.add('project-drop-before');
  };
  workspace.ondrop = async (event) => {
    if (!dragging) return;
    event.preventDefault();
    const moved = dragging, target = dropPoint(event);
    reset();
    if (!target) return;
    const columnId = target.lane.dataset.projectColumn, beforeId = target.before?.dataset.projectCard;
    if (moved.lane) {
      const rest = list.project.columns.filter((column) => column.id !== moved.lane);
      return moveColumn(list.id, moved.lane, rest.findIndex((column) => column.id === columnId) + Number(target.after));
    }
    try {
      await moveProjectTask({ id: moved.card, columnId, beforeId });
      render();
    } catch (error) { toast(error.message, true); renderProjects(main); }
  };
  workspace.ondragend = reset;
}

function renderProjects(main) {
  const previousBoard = $('.project-board', main);
  const previousScroll = previousBoard?.scrollLeft || 0;
  const laneScroll = new Map($$('[data-project-column]', main).map((lane) => [lane.dataset.projectColumn, $('.project-cards', lane).scrollTop]));
  const sideScroll = $('.tl-board-list', main)?.scrollTop || 0;
  const previousView = $('.project-view', main);
  const previousViewScroll = [previousView?.scrollTop || 0, previousView?.dataset.viewKey];
  const lists = projectLists();
  const list = lists.find((entry) => entry.id === selectedProjectId) || lists.find((entry) => !entry.project.archived) || lists[0];
  selectedProjectId = list?.id || null;
  const portfolio = projectPortfolio && !!list;
  const tab = portfolio ? 'portfolio' : projectTab;
  const project = list?.project;
  let content;
  if (!list) content = '<div class="tl-empty"><p>Tạo bảng đầu tiên cho dự án của bạn.</p><button type="button" class="btn" data-project-new>＋ Tạo bảng mới</button></div>';
  else if (portfolio) content = portfolioOverview(lists);
  else if (tab === 'table') content = projectTableView(list);
  else if (tab === 'overview') content = projectOverview(list);
  else content = boardMarkup(list);
  main.innerHTML = `<div class="project-workspace ${sideOpen ? 'side-open' : ''}">
    <div class="tl-side">${boardListMarkup(lists, list, portfolio)}</div>
    <section class="project-content">
      ${list ? headMarkup(list, portfolio) : ''}
      ${content}
    </section>
  </div>`;
  const workspace = $('.project-workspace', main);
  const board = $('.project-board', workspace);
  if (board && previousBoard?.dataset.boardId === list.id) {
    board.scrollLeft = previousScroll;
    for (const lane of $$('[data-project-column]', board)) $('.project-cards', lane).scrollTop = laneScroll.get(lane.dataset.projectColumn) || 0;
  }
  $('.tl-board-list', workspace).scrollTop = sideScroll;
  const view = $('.project-view', workspace);
  if (view) {
    view.dataset.viewKey = tab + '|' + (portfolio ? '' : list.id);
    if (previousViewScroll[1] === view.dataset.viewKey) view.scrollTop = previousViewScroll[0];
  }
  if (list && tab === 'table') ganttAttach(workspace, list);
  const redraw = () => renderProjects(main);
  const draftKey = (columnId) => list.id + '|' + columnId;
  function showComposer(columnId) {
    const lane = $$('[data-project-column]', main).find((item) => item.dataset.projectColumn === columnId);
    if (!lane) return;
    if (collapsedLanes.delete(draftKey(columnId))) { viewPref('collapsed', [...collapsedLanes]); lane.classList.remove('collapsed'); }
    const form = $('.project-inline-card', lane);
    projectDrafts.set(draftKey(columnId), form.elements.namedItem('title').value);
    form.hidden = false;
    $('[data-project-add]', lane).hidden = true;
    form.elements.namedItem('title').focus();
  }
  const card = (id) => S.local.tasks.find((task) => task.id === id && task.listId === list?.id);
  const column = (id) => project?.columns.find((item) => item.id === id);

  workspace.onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) {
      const element = event.target.closest('[data-project-card]');
      if (element) openProjectCard(card(element.dataset.projectCard), list);
      return;
    }
    const data = button.dataset;
    if (data.side) { sideOpen = data.side === 'open'; return redraw(); }
    if (data.boardEvent) {
      const row = projectEvents(list.id).find((item) => item.event.id === data.boardEvent);
      return row && openEventPreview(row.event, button);
    }
    if ('boardEventNew' in data) {
      const local = writableCalendars().find((calendar) => calendar.accountId === 'local');
      const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1);
      return openEvent(null, { projectId: list.id, cal: local && calKey(local), start, end: new Date(+start + (+S.settings.defDur || 60) * 60000) });
    }
    if ('projectNew' in data) return editProject();
    if ('categoryPick' in data) return openCategoryPicker(button, list);
    if ('folderManage' in data) return openFolderManager();
    if (data.folderRename) return openRenameFolder(data.folderRename, data.folderSub);
    if (data.categoryToggle !== undefined) {
      if (!closedCategories.delete(data.categoryToggle)) closedCategories.add(data.categoryToggle);
      viewPref('closedCategories', [...closedCategories]);
      return redraw();
    }
    if ('projectSettings' in data) return editProject(list, data.projectSettings === 'color');
    if ('projectArchived' in data) return openArchivedProjectCards(list);
    if ('boardFilter' in data) return openBoardFilter(button, list, redraw);
    if (data.member) {
      projectTable.assignee = projectTable.assignee?.toLowerCase() === data.member.toLowerCase() ? null : data.member;
      return redraw();
    }
    if (data.cardDone) {
      const task = card(data.cardDone);
      return task && saveTask({ ...task, done: !task.done });
    }
    if (data.cardMenu) return openCardMenu(button, list, card(data.cardMenu));
    if (data.laneCollapse) {
      const key = draftKey(data.laneCollapse);
      if (!collapsedLanes.delete(key)) collapsedLanes.add(key);
      viewPref('collapsed', [...collapsedLanes]);
      return redraw();
    }
    if (data.laneMenu) return openLaneMenu(button, list, column(data.laneMenu), () => showComposer(data.laneMenu));
    if (data.laneRename) return renameColumn(list, column(data.laneRename));
    // Chọn dự án xong thì đóng cột đang che bảng (màn hình hẹp).
    if (data.projectSelect || 'projectAll' in data) sideOpen = false;
    if (projectViewClick(data, list, redraw)) return;
    if (data.projectAdd) return showComposer(data.projectAdd);
    if ('projectCancelAdd' in data) {
      const form = button.closest('form');
      projectDrafts.delete(draftKey(form.dataset.projectCompose));
      form.elements.namedItem('title').value = '';
      form.hidden = true;
      $('[data-project-add]', button.closest('.project-lane')).hidden = false;
    }
    if (data.projectDate) goto(parseYmd(data.projectDate), 'day');
  };
  workspace.onchange = (event) => projectViewChange(event.target, redraw);
  workspace.oninput = (event) => {
    const form = event.target.closest('.project-inline-card');
    if (form) projectDrafts.set(draftKey(form.dataset.projectCompose), event.target.value);
  };
  let submitting = false;
  workspace.onsubmit = async (event) => {
    event.preventDefault();
    const form = event.target;
    if (submitting) return;
    submitting = true;
    try {
      if (form.matches('.project-new-lane')) {

        const name = form.elements.namedItem('columnName').value.trim();
        if (name && await saveBoard(list.id, (current) => ({ columns: [...current.project.columns, { name }] }))) {
          const updated = $('.project-board', main);
          if (updated?.dataset.boardId === list.id) updated.scrollLeft = updated.scrollWidth;
        }
      } else if (form.matches('.project-inline-card')) {
        const title = form.elements.namedItem('title').value.trim();
        if (!title) return;
        const columnId = form.dataset.projectCompose;
        projectDrafts.set(draftKey(columnId), '');
        const saved = await saveTask({ accountId: 'local', listId: list.id, title, project: { columnId } });
        if (!saved) projectDrafts.set(draftKey(columnId), title);
        if (selectedProjectId === list.id) showComposer(columnId);
      }
    } finally { submitting = false; }
  };
  if (board) bindBoardPan(board);
  if (board && !project.archived) bindBoardDrag(workspace, board, list, main);
}
