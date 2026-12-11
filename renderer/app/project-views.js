// Dự án dạng bảng danh sách, tổng quan từng dự án và tổng quan tất cả dự án.
'use strict';

let projectTab = 'board';
let projectPortfolio = false;
// Loại đang xem ở trang Tất cả dự án: null = mọi loại, '' = chưa phân loại.
let portfolioCategory = null;
const projectTable = { key: 'start', direction: 1, status: 'all', column: '', assignee: null, label: null, priority: '' };
const resetProjectFilters = () => Object.assign(projectTable, { status: 'all', column: '', assignee: null, label: null, priority: '' });

const PROJECT_TABS = [['board', 'Bảng'], ['table', 'Danh sách'], ['overview', 'Tổng quan']];
const PROJECT_STATUS = [['all', 'Mọi trạng thái'], ['open', 'Chưa xong'], ['overdue', 'Quá hạn'], ['soon', 'Đến hạn trong 7 ngày'], ['nodate', 'Chưa đặt hạn'], ['done', 'Đã hoàn thành']];
const PRIORITY_NAMES = { high: 'Cao', normal: 'Bình thường', low: 'Thấp' };
const shortDay = (day) => (projectDate(day) ? day.slice(8, 10) + '/' + day.slice(5, 7) + '/' + day.slice(0, 4) : '—');

const projectTabBar = () => `<div class="project-tabs" role="group" aria-label="Cách xem dự án">${PROJECT_TABS.map(([key, name]) =>
  `<button type="button" data-project-tab="${key}" aria-pressed="${projectTab === key}">${name}</button>`).join('')}</div>`;

const progressBar = (percent, label) => `<div class="project-progress"><progress max="100" value="${percent}" aria-label="${esc(label)}"></progress><span>${percent}%</span></div>`;

// Ô số liệu; có `status` thì bấm vào mở danh sách đã lọc.
function statTile(name, value, { status, alert, note } = {}) {
  const inner = `<span>${name}</span><strong>${value}</strong>${note ? `<small>${note}</small>` : ''}`;
  return status ? `<button type="button" class="project-stat ${alert ? 'alert' : ''}" data-project-status="${status}">${inner}</button>`
    : `<div class="project-stat ${alert ? 'alert' : ''}">${inner}</div>`;
}

function attentionList(items, today, showProject) {
  if (!items.length) return '<p class="note">Không có thẻ quá hạn hoặc đến hạn trong 7 ngày tới.</p>';
  return `<ul class="project-attention">${items.map(({ task, list, column }) => {
    const over = ProjectStats.isOverdue(task, today), meta = [showProject ? list.name : column.name, ProjectStats.assigneeOf(task)].filter(Boolean);
    return `<li><button type="button" data-card-open="${esc(task.id)}"><span class="project-attention-day ${over ? 'over' : ''}">${over ? 'Quá hạn' : 'Đến hạn'} ${shortDay(ProjectStats.deadlineOf(task))}</span>
      <span class="project-attention-title">${esc(task.title)}</span><small>${esc(meta.join(' · '))}</small></button></li>`;
  }).join('')}</ul>`;
}

function peopleTable(people) {
  if (!people.length) return '<p class="note">Chưa có thẻ.</p>';
  return `<div class="project-table-wrap"><table class="project-table compact"><thead><tr><th>Người phụ trách</th><th class="num">Chưa xong</th><th class="num">Quá hạn</th><th class="num">Đã xong</th></tr></thead>
    <tbody>${people.map((person) => `<tr><td><button type="button" class="project-link" data-project-person="${esc(person.name)}">${esc(person.name || 'Chưa giao')}</button></td>
      <td class="num">${person.open}</td><td class="num ${person.overdue ? 'over' : ''}">${person.overdue}</td><td class="num">${person.done}</td></tr>`).join('')}</tbody></table></div>`;
}

function projectOverview(list) {
  const today = ymd(new Date());
  const items = ProjectStats.rows([list], S.local.tasks);
  const sum = ProjectStats.summarize(items, today);
  if (!sum.total) return '<div class="project-view"><p class="empty">Dự án chưa có thẻ.</p></div>';
  const columns = ProjectStats.byColumn(list.project, items);
  return `<div class="project-view">
    <div class="project-stats">
      ${statTile('Hoàn thành', sum.percent + '%', { note: `${sum.done}/${sum.total} thẻ` })}
      ${statTile('Chưa xong', sum.open, { status: 'open' })}
      ${statTile('Quá hạn', sum.overdue, { status: 'overdue', alert: sum.overdue > 0 })}
      ${statTile('Đến hạn trong 7 ngày', sum.soon, { status: 'soon' })}
      ${statTile('Chưa đặt hạn', sum.noDeadline, { status: 'nodate' })}
      ${sum.checkTotal ? statTile('Checklist', ProjectStats.percent(sum.checkDone, sum.checkTotal) + '%', { note: `${sum.checkDone}/${sum.checkTotal} mục` }) : ''}
    </div>
    <div class="project-panels">
      <section class="project-panel"><h3>Cần chú ý</h3>${attentionList(ProjectStats.attention(items, today), today, false)}</section>
      <section class="project-panel"><h3>Thẻ theo cột</h3>${columns.map((column) => `<button type="button" class="project-column-stat" data-project-lane="${esc(column.id)}">
        <span>${esc(column.name)}</span><progress max="${sum.total}" value="${column.count}" aria-hidden="true"></progress><b>${column.count}</b></button>`).join('')}</section>
      <section class="project-panel"><h3>Theo người phụ trách</h3>${peopleTable(ProjectStats.byAssignee(items, today))}</section>
    </div>
  </div>`;
}

function portfolioOverview(lists) {
  const today = ymd(new Date()), query = S.q.toLowerCase();
  const everyActive = lists.filter((entry) => !entry.project.archived);
  const groups = ProjectStats.byCategory(everyActive), classified = groups.some((group) => group.key);
  if (!classified || !groups.some((group) => group.key === portfolioCategory)) portfolioCategory = null;
  const active = portfolioCategory === null ? everyActive : groups.find((group) => group.key === portfolioCategory).lists;
  const chip = (key, name, count) => `<button type="button" ${key === null ? 'data-category-all' : `data-category="${esc(key)}"`} aria-pressed="${portfolioCategory === key}">${esc(name)} <small>${count}</small></button>`;
  const items = ProjectStats.rows(active, S.local.tasks);
  const sum = ProjectStats.summarize(items, today);
  const projects = active.filter((entry) => !query || entry.name.toLowerCase().includes(query))
    .map((entry) => ({ list: entry, sum: ProjectStats.summarize(items.filter((row) => row.list.id === entry.id), today) }))
    .sort((a, b) => b.sum.overdue - a.sum.overdue || b.sum.soon - a.sum.soon || a.list.name.localeCompare(b.list.name, 'vi'));
  const attention = ProjectStats.filter(ProjectStats.attention(items, today), { query }, today);
  return `<div class="project-view">
      ${classified ? `<div class="project-categories" role="group" aria-label="Lọc theo phân loại">${chip(null, 'Tất cả', everyActive.length)}${groups.map((group) => chip(group.key, group.name || 'Chưa phân loại', group.lists.length)).join('')}</div>` : ''}
      <span class="project-board-count">${active.length} dự án đang làm · ${sum.total} thẻ</span>
      <div class="project-stats">
        ${statTile('Hoàn thành', sum.percent + '%', { note: `${sum.done}/${sum.total} thẻ` })}
        ${statTile('Chưa xong', sum.open)}
        ${statTile('Quá hạn', sum.overdue, { alert: sum.overdue > 0 })}
        ${statTile('Đến hạn trong 7 ngày', sum.soon)}
      </div>
      <section class="project-panel"><h3>Tiến độ các dự án</h3>
        ${projects.length ? `<div class="project-table-wrap"><table class="project-table"><thead><tr><th>Dự án</th><th>Màu</th>${classified ? '<th>Phân loại</th>' : ''}<th>Tiến độ</th><th class="num">Chưa xong</th><th class="num">Quá hạn</th><th class="num">Trong 7 ngày</th><th>Hạn tiếp theo</th></tr></thead>
        <tbody>${projects.map((row) => `<tr><td><button type="button" class="project-link" data-project-select="${esc(row.list.id)}">${esc(row.list.name)}</button></td>
          <td>${projectColorMark(row.list.project.color, true)}</td>${classified ? `<td>${esc(projectPath(row.list) || '—')}</td>` : ''}
          <td>${progressBar(row.sum.percent, 'Tiến độ ' + row.list.name)}</td><td class="num">${row.sum.open}</td>
          <td class="num ${row.sum.overdue ? 'over' : ''}">${row.sum.overdue}</td><td class="num">${row.sum.soon}</td><td>${shortDay(row.sum.next)}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="note">Không có dự án phù hợp.</p>'}
      </section>
      <section class="project-panel"><h3>Cần chú ý</h3>${attentionList(attention, today, true)}</section>
    </div>`;
}

// Bảng tiến độ (kiểu MS Project): mỗi sự kiện hoặc công việc một dòng, kèm thanh thời gian theo ngày.
const GANTT_DAY = 26; // bề rộng một cột ngày (px)
const gantt = (() => {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem('taskncalendar.gantt')) || {}; } catch {}
  return { skipSunday: !!saved.skipSunday, closed: new Set(Array.isArray(saved.closed) ? saved.closed : []), scroll: null, events: new Map() };
})();
const ganttSave = () => localStorage.setItem('taskncalendar.gantt', JSON.stringify({ skipSunday: gantt.skipSunday, closed: [...gantt.closed].slice(-200) }));
const ganttDay = (day, today) => (day ? day.slice(8, 10) + '/' + day.slice(5, 7) + (day.slice(0, 4) === today.slice(0, 4) ? '' : '/' + day.slice(2, 4)) : '—');

// Sự kiện của dự án gộp theo tên: mỗi tên một dòng, các buổi là các đoạn trên cùng dòng.
function ganttEventRows(list, today) {
  const query = S.q.toLowerCase(), horizon = addDays(parseYmd(today), 120);
  const calendars = new Map(allCals().map((c) => [calKey(c), c])), groups = new Map();
  for (const event of S.local.events) {
    if (event.projectId !== list.id || (query && !event.title.toLowerCase().includes(query))) continue;
    const first = eventBounds(event).start;
    const found = event.recurrence ? Recur.expand(event, sod(first), horizon).map((next) => occurrence(event, next)) : [event];
    const key = event.title.trim().toLowerCase();
    for (const item of found) {
      const { start, end } = eventBounds(item);
      const from = ymd(start), last = ymd(new Date(Math.max(+start, +end - 1)));
      if (!groups.has(key)) groups.set(key, { key, title: event.title, ranges: [], items: [] });
      groups.get(key).ranges.push([from, last]);
      groups.get(key).items.push({ from, item, calendar: calendars.get(item.accountId + '|' + item.calId) });
    }
  }
  gantt.events = new Map();
  return [...groups.values()].map((group) => {
    // Bấm tên dòng mở buổi gần nhất đã diễn ra, chưa có thì buổi sắp tới.
    group.items.sort((a, b) => a.from.localeCompare(b.from));
    const shown = group.items.filter((entry) => entry.from <= today).pop() || group.items[0];
    gantt.events.set(group.key, deco(shown.item, shown.calendar));
    const past = group.ranges.filter(([from]) => from <= today).map(([from, to]) => [from, to > today ? today : to]);
    const future = group.ranges.filter(([, to]) => to > today).map(([from, to]) => [from > today ? from : ProjectStats.plusDays(today, 1), to]);
    return {
      title: group.title, open: `data-gantt-event="${esc(group.key)}"`, kind: 'event', done: false,
      start: group.items[0].from, end: group.ranges.reduce((max, [, to]) => (to > max ? to : max), ''), deadline: null,
      worked: ProjectStats.daySegments(past, gantt.skipSunday), plan: ProjectStats.daySegments(future, false), milestone: null,
    };
  });
}

// Việc con là các mục trong danh sách việc của thẻ; đếm ngày theo cùng quy tắc với công việc.
function ganttSubRows(task, today) {
  const lists = ProjectStats.checklists(task).filter((entry) => entry.items.length);
  const open = `data-card-open="${esc(task.id)}"`;
  // Thẻ có từ hai danh sách trở lên thì thêm dòng tên danh sách cho khỏi lẫn.
  return lists.flatMap((list) => [
    ...(lists.length > 1 ? [{ heading: true, title: list.title }] : []),
    ...list.items.map((item) => {
      const span = ProjectStats.taskSpan({ done: !!item.done, project: { start: item.start, deadline: item.date, doneAt: item.doneAt } }, today);
      return {
        ...span, sub: true, title: item.text, open, kind: 'task', done: !!item.done,
        worked: span.worked ? ProjectStats.daySegments([span.worked], gantt.skipSunday) : [], plan: span.plan ? [span.plan] : [],
      };
    }),
  ]);
}

const ganttTaskRow = ({ task }, today) => {
  const span = ProjectStats.taskSpan(task, today);
  const checks = ProjectStats.checks(task);
  return {
    ...span, id: task.id, children: ganttSubRows(task, today), checks, title: task.title, open: `data-card-open="${esc(task.id)}"`, kind: 'task', done: !!task.done,
    worked: span.worked ? ProjectStats.daySegments([span.worked], gantt.skipSunday) : [], plan: span.plan ? [span.plan] : [],
  };
};

function ganttSort(rows) {
  const value = { title: (row) => row.title, start: (row) => row.start || row.end, end: (row) => row.end, days: (row) => (row.start ? ProjectStats.countDays(row.worked) : null) }[projectTable.key] || ((row) => row.start || row.end);
  return [...rows].sort((a, b) => {
    const x = value(a) ?? null, y = value(b) ?? null;
    // Dòng chưa có giá trị luôn xếp cuối.
    if (x === null || y === null) return (x === null) - (y === null) || a.title.localeCompare(b.title, 'vi');
    const order = typeof x === 'string' ? x.localeCompare(y, 'vi', { numeric: true }) : x - y;
    return order * projectTable.direction || a.title.localeCompare(b.title, 'vi');
  });
}

// Khoảng ngày vẽ trên bảng: đủ mọi dòng, quanh hôm nay, và đủ rộng để lấp khung.
function ganttRange(rows, today) {
  const days = rows.flatMap((row) => [row.start, row.end, row.milestone]).filter(Boolean).sort();
  const plus = ProjectStats.plusDays;
  let from = [days[0], plus(today, -14)].filter(Boolean).sort()[0];
  let to = [days[days.length - 1], plus(today, 30)].filter(Boolean).sort().pop();
  if (from < plus(today, -1100)) from = plus(today, -1100);
  if (to > plus(today, 730)) to = plus(today, 730);
  from = plus(from, -3); to = plus(to, 4);
  const count = Math.max(ProjectStats.daysBetween(from, to) + 1, Math.ceil(1000 / GANTT_DAY));
  return { from, count };
}

function ganttHeader({ from, count }, today) {
  const months = [], days = [];
  for (let i = 0; i < count; i++) {
    const day = ProjectStats.plusDays(from, i), month = day.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.month === month) last.days++;
    else months.push({ month, days: 1 });
    const kind = day === today ? 'today' : new Date(day + 'T00:00:00Z').getUTCDay() % 6 ? '' : 'weekend';
    days.push(`<span class="${kind}" style="width:${GANTT_DAY}px">${Number(day.slice(8))}</span>`);
  }
  return `<div class="gantt-line">${months.map((entry) => `<span style="width:${entry.days * GANTT_DAY}px">Tháng ${Number(entry.month.slice(5))}/${entry.month.slice(0, 4)}</span>`).join('')}</div><div class="gantt-line">${days.join('')}</div>`;
}

function ganttBars(row, from, today) {
  const px = GANTT_DAY;
  const at = (day) => ProjectStats.daysBetween(from, day) * px;
  const bar = (kind, [a, b]) => `<i class="gantt-bar ${kind}" style="left:${at(a)}px;width:${at(b) - at(a) + px}px"></i>`;
  const out = [];
  for (const segment of row.worked) {
    const [a, b] = segment, late = row.deadline && b > row.deadline;
    if (!late) out.push(bar(row.kind, segment));
    else {
      if (a <= row.deadline) out.push(bar(row.kind, [a, row.deadline]));
      out.push(bar('late', [a > row.deadline ? a : ProjectStats.plusDays(row.deadline, 1), b]));
    }
  }
  for (const segment of row.plan) out.push(bar('plan ' + row.kind, segment));
  if (row.milestone) out.push(`<i class="gantt-mark ${!row.done && row.milestone < today ? 'late' : ''}" style="left:${at(row.milestone) + px / 2}px"></i>`);
  return out.join('');
}

function projectTableView(list) {
  const today = ymd(new Date()), project = list.project;
  const items = ProjectStats.rows([list], S.local.tasks);
  const people = ProjectStats.byAssignee(items, today).map((person) => person.name).sort((a, b) => a.localeCompare(b, 'vi'));
  const labels = [...new Set(items.flatMap(({ task }) => cardItems(task.project?.labels).map((label) => label.name)))].sort((a, b) => a.localeCompare(b, 'vi'));
  // Bỏ bộ lọc không còn giá trị tương ứng (đổi dự án, xoá cột, đổi người phụ trách).
  if (!project.columns.some((column) => column.id === projectTable.column)) projectTable.column = '';
  if (projectTable.assignee !== null && !people.some((name) => name.toLowerCase() === projectTable.assignee.toLowerCase())) projectTable.assignee = null;
  if (projectTable.label !== null && !labels.includes(projectTable.label)) projectTable.label = null;
  const filtered = projectTable.status !== 'all' || projectTable.column || projectTable.assignee !== null || projectTable.label !== null || projectTable.priority;
  const visible = ProjectStats.filter(items, { ...projectTable, query: S.q }, today);
  const taskRows = ganttSort(visible.map((row) => ganttTaskRow(row, today)));
  // Bộ lọc là của thẻ công việc: đang lọc thì không hiện sự kiện.
  const eventRows = filtered ? [] : ganttSort(ganttEventRows(list, today));
  const px = GANTT_DAY;
  const range = ganttRange([...eventRows, ...taskRows, ...taskRows.flatMap((entry) => entry.children)], today);
  const width = range.count * px, now = ProjectStats.daysBetween(range.from, today) * px;
  const saturday = ((6 - new Date(range.from + 'T00:00:00Z').getUTCDay() + 7) % 7) * px;
  const heading = (key, name, kind) => {
    const on = projectTable.key === key;
    return `<span class="${kind}"><button type="button" data-project-sort="${key}">${name}${on ? (projectTable.direction > 0 ? ' ↑' : ' ↓') : ''}</button></span>`;
  };
  const row = (entry) => {
    if (entry.heading) return `<div class="gantt-row gantt-sub heading"><div class="gantt-left"><span class="name">${esc(entry.title)}</span><span class="date"></span><span class="date"></span><span class="days"></span></div><div class="gantt-track" style="width:${width}px"><i class="gantt-today" style="left:${now}px"></i></div></div>`;
    const closed = gantt.closed.has(entry.id);
    const toggle = entry.children?.length
      ? `<button type="button" class="gantt-toggle" data-gantt-toggle="${esc(entry.id)}" aria-expanded="${!closed}" aria-label="${closed ? 'Mở' : 'Thu gọn'} việc con của ${esc(entry.title)}">${closed ? '▸' : '▾'}</button>`
      : entry.kind === 'task' && !entry.sub ? '<i class="gantt-toggle"></i>' : '';
    const count = entry.children?.length ? `<small title="Việc con đã xong">${entry.checks.done}/${entry.checks.total}</small>` : '';
    const days = entry.start && (entry.worked.length || entry.start <= today) ? ProjectStats.countDays(entry.worked) + ' ngày' : '—';
    return `<div class="gantt-row ${entry.done ? 'done' : ''} ${entry.sub ? 'gantt-sub' : ''}">
      <div class="gantt-left">
        <span class="name">${toggle}${entry.done ? '<b aria-label="Đã xong">✓</b>' : ''}<button type="button" class="project-link" ${entry.open} title="${esc(entry.title)}">${esc(entry.title)}</button>${count}</span>
        <span class="date">${ganttDay(entry.start, today)}</span>
        <span class="date">${entry.end ? `<button type="button" class="project-link" data-project-date="${esc(entry.end)}" title="Xem trên lịch">${ganttDay(entry.end, today)}</button>` : '—'}</span>
        <span class="days">${days}</span>
      </div>
      <div class="gantt-track" style="width:${width}px">${ganttBars(entry, range.from, today)}<i class="gantt-today" style="left:${now}px"></i></div>
    </div>${entry.children?.length && !closed ? entry.children.map(row).join('') : ''}`;
  };
  const group = (name, rows) => (rows.length ? `<div class="gantt-group"><span>${name} (${rows.length})</span></div>${rows.map(row).join('')}` : '');
  return `<div class="project-view gantt-view">
    <div class="gantt-tools">
      <span class="project-board-count">${visible.length}/${items.length} thẻ</span>
      ${filtered ? '<button type="button" data-project-clear>Bỏ lọc</button>' : ''}
      <label><input type="checkbox" data-gantt-sunday ${gantt.skipSunday ? 'checked' : ''}> Không tính Chủ nhật</label>
      ${project.archived ? '' : '<button type="button" class="btn project-table-add" data-project-new-card>＋ Thêm thẻ</button>'}
    </div>
    ${eventRows.length || taskRows.length ? `<div class="gantt-scroll"><div class="gantt" style="--day:${px}px;--saturday:${saturday}px">
      <div class="gantt-row gantt-head">
        <div class="gantt-left">${heading('title', 'Sự kiện / công việc', 'name')}${heading('start', 'Bắt đầu', 'date')}${heading('end', 'Kết thúc', 'date')}${heading('days', 'Đã làm', 'days')}</div>
        <div class="gantt-scale" style="width:${width}px">${ganttHeader(range, today)}</div>
      </div>
      ${group('Sự kiện trên lịch', eventRows)}${group('Công việc', taskRows)}
    </div></div>
    <div class="gantt-legend"><span><i class="event"></i>Sự kiện</span><span><i class="task"></i>Công việc đã làm</span><span><i class="plan task"></i>Còn lại đến hạn</span><span><i class="late"></i>Phần quá hạn</span><span><i class="mark"></i>Chưa có ngày bắt đầu</span></div>`
    : `<p class="empty">${items.length ? 'Không có thẻ phù hợp với bộ lọc.' : 'Dự án chưa có thẻ hoặc sự kiện.'}</p>`}
  </div>`;
}

// Giữ chỗ đang cuộn khi vẽ lại; lần đầu mở (hoặc đổi dự án) thì đưa hôm nay vào tầm nhìn.
function ganttAttach(root, list) {
  const box = root.querySelector('.gantt-scroll');
  if (!box) return;
  const key = list.id;
  if (gantt.scroll?.key === key) { box.scrollLeft = gantt.scroll.left; box.scrollTop = gantt.scroll.top; }
  else {
    const line = box.querySelector('.gantt-today'), left = box.querySelector('.gantt-left');
    if (line) box.scrollLeft = Math.max(0, parseFloat(line.style.left) - (box.clientWidth - left.offsetWidth) * 0.65);
  }
  const keep = () => { gantt.scroll = { key, left: box.scrollLeft, top: box.scrollTop }; };
  keep();
  box.onscroll = keep;
}

// Xử lý bấm nút của các cách xem; trả về true nếu đã xử lý.
function projectViewClick(data, list, redraw) {
  const showTable = (filters) => { resetProjectFilters(); Object.assign(projectTable, filters); projectTab = 'table'; redraw(); };
  if ('projectAll' in data) { projectPortfolio = true; redraw(); }
  else if (data.projectSelect) {
    if (data.projectSelect !== selectedProjectId) resetProjectFilters();
    selectedProjectId = data.projectSelect; projectPortfolio = false; redraw();
  }
  else if ('categoryAll' in data) { portfolioCategory = null; redraw(); }
  else if (data.category !== undefined) { portfolioCategory = data.category; redraw(); }
  else if (data.projectTab) { projectTab = data.projectTab; redraw(); }
  else if (data.projectStatus) showTable({ status: data.projectStatus });
  else if (data.projectLane) showTable({ column: data.projectLane });
  else if (data.projectPerson !== undefined) showTable({ assignee: data.projectPerson });
  else if (data.projectSort) {
    projectTable.direction = projectTable.key === data.projectSort ? -projectTable.direction : 1;
    projectTable.key = data.projectSort;
    redraw();
  }
  else if (data.ganttEvent !== undefined) {
    const event = gantt.events.get(data.ganttEvent);
    if (event) openEventPreview(event, document.querySelector(`[data-gantt-event="${CSS.escape(data.ganttEvent)}"]`));
  }
  else if (data.ganttToggle) {
    if (!gantt.closed.delete(data.ganttToggle)) gantt.closed.add(data.ganttToggle);
    ganttSave();
    redraw();
  }
  else if ('projectClear' in data) { resetProjectFilters(); redraw(); }
  else if ('projectNewCard' in data) openTask(null, { list: 'local|' + list.id, project: projectTable.column ? { columnId: projectTable.column } : undefined });
  else if (data.cardOpen) {
    const task = S.local.tasks.find((entry) => entry.id === data.cardOpen);
    const owner = task && projectLists().find((entry) => entry.id === task.listId);
    if (owner) openProjectCard(task, owner);
  }
  else return false;
  return true;
}

// Ô bỏ Chủ nhật của bảng tiến độ (bộ lọc thẻ nằm ở nút Lọc đầu bảng).
function projectViewChange(target, redraw) {
  if (!('ganttSunday' in target.dataset)) return;
  gantt.skipSunday = target.checked;
  ganttSave();
  redraw();
}
