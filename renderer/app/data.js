// Lịch, sự kiện, công việc và đồng bộ.
'use strict';

/* ---------- dữ liệu ---------- */
const holidayCalendar = VietnamHolidays.calendar;
const holidayKey = VietnamHolidays.target;
const taskCalendars = () => [...S.local.calendars.map((c) => ({ ...c, accountId: 'local' })), ...S.rCals];
const allCals = () => [...taskCalendars(), holidayCalendar];
const calOf = (e) => allCals().find((c) => c.accountId === e.accountId && c.id === e.calId);
const calKey = (c) => c.accountId + '|' + c.id;
const isHidden = (c) => S.settings.hiddenCals.includes(calKey(c));
async function setHolidayVisibility(visible) {
  const hiddenCals = S.settings.hiddenCals.filter((key) => key !== holidayKey);
  if (!visible) hiddenCals.push(holidayKey);
  const saved = await ipc('settings:save', { hiddenCals });
  S.settings.hiddenCals = saved.hiddenCals;
  render();
}
const defaultReminder = (key) => S.settings.calendarReminders?.[key] ?? (+S.settings.reminder || 0);
const writableCalendars = () => allCals().filter((c) => !c.readOnly);
const defaultCalendar = (key, calendars) =>
  calendars.find((c) => calKey(c) === key) ||
  calendars.find((c) => c.primary && !isHidden(c)) ||
  calendars.find((c) => c.accountId === 'local') || calendars[0];
const taskLists = () => [...S.local.taskLists.map((l) => ({ ...l, accountId: 'local' })), ...S.rLists];
const listKey = (l) => l.accountId + '|' + l.id;
function calendarOptions(calendars, selected) {
  return calendars.map((c) => {
    const key = calKey(c), email = S.accounts.find((a) => a.id === c.accountId)?.email;
    return `<option value="${esc(key)}" ${key === selected ? 'selected' : ''}>${esc(email ? c.name + ' — ' + email : c.name)}</option>`;
  }).join('');
}
const guestEmails = (text) => text.split(/[,;\s]+/).filter(Boolean);
const invalidGuest = (emails) => emails.find((email) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email));
const eventDates = new WeakMap();
const eventKey = (e) => `${e.accountId}|${e.calId}|${e.id}${e.occ ? '#' + e.occ : ''}`;
function eventBounds(e) {
  let bounds = eventDates.get(e);
  if (!bounds) {
    const start = e.allDay ? parseYmd(e.start) : new Date(e.start);
    let end = e.allDay ? parseYmd(e.end) : new Date(e.end);
    if (!(end > start)) end = e.allDay ? addDays(start, 1) : new Date(+start + 1800000);
    bounds = { start, end, startTime: +start, endTime: +end };
    eventDates.set(e, bounds);
  }
  return bounds;
}
function projectItemColor(accountId, id, colors) {
  if (accountId !== 'local' || !id) return null;
  return colors ? colors.get(id) || null : safeColor(S.local.taskLists.find((list) => list.id === id)?.project?.color);
}
const projectColorIndex = () => new Map(S.local.taskLists.map((list) => [list.id, safeColor(list.project?.color)]));
function deco(e, calendar, projectColor = projectItemColor(e.accountId, e.projectId)) {
  const bounds = eventBounds(e);
  const x = { ...e, _s: bounds.start, _e: bounds.end };
  x.color = e.color || S.colors[`${e.accountId}|${e.calId}|${e.id}`] || (e.seriesId && S.colors[`${e.accountId}|${e.calId}|${e.seriesId}`]) || null;
  x._rec = !!(e.occ || e.seriesId);
  x._c = projectColor || calendar?.color || '#4f8cff'; x._ro = !!calendar?.readOnly;
  x._key = eventKey(e);
  return x;
}
const fg = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff'; const n = parseInt(m[1], 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) > 170 ? '#1f1f1f' : '#fff'; };
const pastClass = (event) => S.settings.dimPast && +event._e <= Date.now() ? ' past' : '';
const eventData = (event) => `data-ev="${esc(event._key)}" data-event-end="${+event._e}"${event.allDay ? '' : itemStartData(+event._s)} tabindex="0" role="button" aria-haspopup="dialog"`;
const itemStartData = (start) => Number.isFinite(start) ? ' data-item-start="' + start + '"' : '';
// Khoảng thời gian được gắn riêng cho các thẻ có giờ trên lịch.
function scheduleTiming(start, end) {
  return 'data-schedule-start="' + Number(start) + '" data-schedule-end="' + Number(end) + '"';
}

let calendarAgeCutoff;
function updateCalendarAging(now, root) {
  const cutoff = +addDays(sod(now), -2);
  if (root === document) {
    if (calendarAgeCutoff === cutoff) return;
    calendarAgeCutoff = cutoff;
  }
  for (const card of $$('[data-event-end],[data-completed-task-end]', root)) {
    const end = Number(card.dataset.eventEnd ?? card.dataset.completedTaskEnd);
    card.classList.toggle('calendar-aged', Number.isFinite(end) && end <= cutoff);
  }
}

function updateScheduleHighlights(now = Date.now(), root = document) {
  updateCalendarAging(now, root);
  for (const card of $$('[data-schedule-start]', root)) {
    const active = !card.classList.contains('done') &&
      Number(card.dataset.scheduleStart) <= now && now < Number(card.dataset.scheduleEnd);
    card.classList.toggle('schedule-running', active);
  }
  for (const card of $$('[data-task-due-at]', root)) {
    card.classList.toggle('task-overdue', !card.classList.contains('done') && Number(card.dataset.taskDueAt) <= now);
  }
}

const taskTrigger = 'tabindex="0" role="button" aria-haspopup="dialog"';
function taskData(task, inlineCheck = false) {
  let due = '';
  if (task.due && !task.done) {
    const start = task.time ? +taskDate(task.due, task.time) : NaN;
    const end = task.time ? start + taskDuration(task) * MINUTE : +addDays(parseYmd(task.due), 1);
    if (Number.isFinite(end)) due = ' data-task-due-at="' + end + '"' + itemStartData(start);
  }
  if (task.done && task._d) {
    const end = task.time ? +taskDate(task.due, task.time) + taskDuration(task) * MINUTE : +addDays(task._d, 1);
    if (Number.isFinite(end)) due = ' data-completed-task-end="' + end + '"';
  }
  return 'data-task="' + esc(task._key) + '"' + due + (inlineCheck ? '' : ' ' + taskTrigger);
}
// Việc, sự kiện đã chọn dự án hiện tên dự án trước tiêu đề. Chỉ là cách hiển thị: đổi tên dự án thì lịch đổi theo, tiêu đề lưu giữ nguyên.
function projectNameOf(item) {
  const id = item.listId || item.projectId;
  const list = id && item.accountId === 'local' && S.local.taskLists.find((entry) => entry.id === id);
  return list && list.project ? list.name : '';
}
const calTitle = (item) => ProjectStats.captionTitle(item.title, projectNameOf(item));
function calendarCardCaption(item) {
  const project = projectNameOf(item);
  if (!project) return { title: esc(item.title), tag: '' };
  const projectId = item.listId || item.projectId;
  let hue = 0;
  for (const char of projectId) hue = (hue * 31 + char.codePointAt(0)) % 360;
  const tag = `<span class="cal-proj" style="--project-tag-hue:${hue}" title="${esc(project)}">${esc(project)}</span>`;
  const title = esc(ProjectStats.plainTitle(item.title, project));
  return { title, tag };
}
function calName(item) {
  const { title, tag } = calendarCardCaption(item);
  return tag ? `${tag} ${title}` : title;
}
const calendarTaskCheck = (task) => `<button type="button" class="calendar-task-check" data-chk="${esc(task._key)}" aria-pressed="${!!task.done}" title="${task.done ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành'}" aria-label="Hoàn thành công việc ${esc(calTitle(task))}"><span aria-hidden="true">${task.done ? '✓' : ''}</span></button>`;
// name, prefix và extra là HTML đã thoát ký tự; prefix đặt trước tên, extra sau giờ.
const calendarTaskLabel = (name, detail = '', prefix = '', extra = '') => `<div class="calendar-task-label" data-task-open ${taskTrigger}><div class="t">${prefix}${name}</div>${detail ? `<div class="r">${esc(detail)}</div>` : ''}${extra}</div>`;
const PALETTE = [
  // Các màu sự kiện mà trình kết nối Google ánh xạ theo colorId.
  '#7986cb', '#33b679', '#8e24aa', '#e67c73', '#f6bf26', '#f4511e', '#039be5', '#616161', '#3f51b5', '#0b8043', '#d50000',
  '#d81b60', '#ef6c00', '#f09300', '#e4c441', '#c0ca33', '#7cb342', '#009688', '#4285f4', '#b39ddb', '#9e69af', '#ad1457', '#a79b8e', '#795548',
];
function occurrence(event, o) {
  return { ...event, start: event.allDay ? ymd(o.start) : o.start.toISOString(), end: event.allDay ? ymd(o.end) : o.end.toISOString(), occ: o.occ };
}
function events(s, e, { local = S.local.events, remote = S.rEvents, query: text = S.q, holidays = true } = {}) {
  const calendars = new Map(allCals().map((c) => [calKey(c), c]));
  const projectColors = projectColorIndex();
  const hidden = new Set(S.settings.hiddenCals), query = text.toLowerCase();
  const startTime = +s, endTime = +e;
  const out = [];
  function collect(event, isLocal) {
    const key = event.accountId + '|' + event.calId;
    if (hidden.has(key) || (S.settings.showDeclined === false && event.declined)) return;
    if (query && !`${calTitle(event)} ${event.location || ''} ${event.description || ''}`.toLowerCase().includes(query)) return;
    const calendar = calendars.get(key), projectColor = projectItemColor(event.accountId, event.projectId, projectColors);
    if (isLocal && event.recurrence) {
      for (const o of Recur.expand(event, s, e)) {
        out.push(deco(occurrence(event, o), calendar, projectColor));
      }
      return;
    }
    const bounds = eventBounds(event);
    if (bounds.startTime < endTime && bounds.endTime > startTime) out.push(deco(event, calendar, projectColor));
  }
  for (const event of local) collect(event, true);
  for (const event of remote) collect(event, false);
  if (holidays && !hidden.has(holidayKey)) {
    for (const event of VietnamHolidays.between(s, e)) collect(event, false);
  }
  return out;
}
const TASK_DEFAULT = '#4285f4'; // màu mặc định của Tasks trong Google Calendar (xanh dương)
function listOf(t) { return [...S.local.taskLists.map((l) => ({ ...l, accountId: 'local' })), ...S.rLists].find((l) => l.accountId === t.accountId && l.id === t.listId); }
const taskDates = new WeakMap();
const taskKey = (t) => `${t.accountId}|${t.listId}|${t.id}`;
function taskDay(t) {
  // Thẻ dự án cũ chỉ có hạn chót vẫn hiện trên lịch theo hạn.
  const day = t.due || t.project?.deadline;
  if (!taskDates.has(t)) taskDates.set(t, day ? parseYmd(day) : null);
  return taskDates.get(t);
}
function taskProjectColor(task) {
  return projectItemColor(task.accountId, task.listId);
}
function decorateTask(t, calendar, projectColor = taskProjectColor(t)) {
  const key = taskKey(t);
  const color = t.color || S.colors['task:' + key] || null;
  const time = t.due && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? t.time : null;
  return { ...t, time, color, _calendar: calendar, _c: projectColor || calendar?.color || TASK_DEFAULT, _key: key, _d: taskDay(t) };
}
function tasks(from, to) {
  const calendars = new Map(allCals().map((c) => [calKey(c), c]));
  const projectColors = projectColorIndex();
  const hidden = new Set(S.settings.hiddenCals), query = S.q.toLowerCase();
  const startTime = +from, endTime = +to;
  const out = [];
  for (const items of [S.local.tasks, S.rTasks]) for (const t of items) {
    if (t.project?.archived) continue;
    if (S.mode === 'cal' && (!ProjectStats.showParentOnCalendar(t) || (S.settings.showDoneTasks === false && t.done))) continue;
    const day = taskDay(t);
    const range = from && S.mode === 'cal' ? ProjectStats.parentAllDayRange(t) : null;
    if (from && !(range ? +parseYmd(range.first) < endTime && +addDays(parseYmd(range.last), 1) > startTime
      : day && +day >= startTime && +day < endTime)) continue;
    if (query && !`${calTitle(t)} ${t.notes || ''}`.toLowerCase().includes(query)) continue;
    const calendar = calendars.get(t.calendarKey);
    if (S.mode === 'cal' && calendar && hidden.has(t.calendarKey)) continue;
    out.push(decorateTask(t, calendar, projectItemColor(t.accountId, t.listId, projectColors)));
  }
  return out;
}

function calendarSubtasks(from, to) {
  const first = ymd(from), limit = ymd(to), query = S.q.toLowerCase();
  const calendars = new Map(allCals().map((calendar) => [calKey(calendar), calendar]));
  const boards = new Map(S.local.taskLists.filter((list) => list.project && !list.project.archived).map((list) => [list.id, list]));
  const hidden = new Set(S.settings.hiddenCals), result = [];
  for (const task of S.local.tasks) {
    const board = boards.get(task.listId);
    if (!board || task.project?.archived || hidden.has(task.calendarKey)) continue;
    const calendar = calendars.get(task.calendarKey), parent = taskKey(task);
    for (const entry of ProjectStats.checklists(task)) entry.items.forEach((item, index) => {
      if (!item?.text || (S.settings.showDoneTasks === false && item.done)) return;
      if (query && ![item.text, task.title].some((title) => title.toLowerCase().includes(query))) return;
      const ref = ProjectStats.checklistRef(entry, item, index);
      const slots = ProjectStats.checklistSlots(item);
      const reminderDue = item.done || !slots.length ? null : ProjectStats.checklistDue(item, slots);
      for (const range of slots) {
        if (range.last < first || range.first >= limit) continue;
        const { start, end } = ProjectStats.checklistSlotBounds(range);
        result.push({ title: item.text, done: !!item.done, parentTitle: task.title, parent, projectName: board.name,
          listId: task.listId, accountId: task.accountId, ref,
          start, end, schedule: range, reminderDue, time: range.time, calendarKey: task.calendarKey, _calendar: calendar, _c: safeColor(board.project.color) || calendar?.color || TASK_DEFAULT });
      }
    });
  }
  return result;
}
function calendarSubtaskAttrs(item) {
  const ref = esc(JSON.stringify(item.ref));
  const when = item.time ? ' · ' + fmtTime(new Date(item.start)) + ' – ' + fmtTime(new Date(item.end)) : '';
  const aging = item.done ? ' data-completed-task-end="' + item.end + '"' : ' data-task-due-at="' + item.end + '"';
  const reminder = item.reminderDue ? ' data-sub-reminder="' + esc(JSON.stringify([item.parent, item.ref.listId, item.ref.id || item.ref.index]))
    + '" data-sub-due-at="' + item.reminderDue.end + '"' : '';
  return 'data-sub-parent="' + esc(item.parent) + '" data-sub-ref="' + ref + '" data-sub-schedule="' + esc(JSON.stringify(item.schedule)) + '" data-sub-start="' + item.start + '" data-sub-end="' + item.end + '" title="' + esc([item.projectName, item.parentTitle + ' › ' + item.title + when].filter(Boolean).join(' · ')) + '"' + aging + reminder;
}
function calendarSubtaskDrag(card) {
  const task = findTask(card.dataset.subParent);
  if (!task) return null;
  const schedule = JSON.parse(card.dataset.subSchedule);
  return { task, schedule, ref: JSON.parse(card.dataset.subRef), start: +card.dataset.subStart, end: +card.dataset.subEnd };
}

function parentProgressLabel(task) {
  const progress = ProjectStats.checks(task);
  return progress.total ? progress.done + '/' + progress.total + ' việc con đã xong' : '';
}

function calendarSubtaskContent(item, timeText = '') {
  const label = item.done ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành';
  const { tag } = calendarCardCaption(item);
  return `<button type="button" class="calendar-task-check" data-sub-check aria-pressed="${item.done}" aria-label="${esc(label + ' · ' + item.title)}"><span aria-hidden="true">${item.done ? '✓' : ''}</span></button><button type="button" class="calendar-sub-label" data-sub-open aria-haspopup="dialog">${tag}<span class="calendar-sub-parent">${esc(item.parentTitle)}</span><span class="t">${esc(item.title)}</span>${timeText ? `<span class="r timed-range">${esc(timeText)}</span>` : ''}</button>`;
}

function visibleRange() {
  let s, e; const d = S.date;
  if (S.view === 'day') { s = addDays(sod(d), -1); e = addDays(s, 3); }
  else if (S.view === 'week') { s = addDays(weekStart(d), -7); e = addDays(s, 21); }
  else if (S.view === '7day') { const { days } = customPanDays(customViewDates(d)); s = days[0]; e = addDays(days.at(-1), 1); }
  else if (S.view === 'year') { s = new Date(d.getFullYear(), 0, 1); e = new Date(d.getFullYear() + 1, 0, 1); }
  else if (S.view === 'month') { s = weekStart(new Date(d.getFullYear(), d.getMonth(), 1)); e = addDays(s, 42); }
  else { s = sod(d); e = addDays(s, 60); }
  return { s: addDays(s, -1), e: addDays(e, 1) };
}
let loadTimer, taskSyncSequence = 0;
function reload(delay = 120) {
  clearTimeout(loadTimer);
  if (S.accounts.length) loadTimer = setTimeout(loadEvents, delay);
}
const calendarOf = (item) => item.accountId + '|' + item.id;
const eventCalendar = (event) => event.accountId + '|' + event.calId;
async function fetchEvents(from, to, previous, pages) {
  const r = await ipc('sync:events', from.toISOString(), to.toISOString(), S.settings.hiddenCals, pages);
  return {
    errors: r.errors,
    events: SyncMerge.keepFailed(r.events, previous, r.failed, eventCalendar),
    calendars: SyncMerge.keepFailed(r.calendars, S.rCals, (r.failed || []).filter((key) => !key.includes('|')), calendarOf),
  };
}
// quiet = đồng bộ nền: không báo lỗi, không đè lên lần tải đang chạy, chỉ vẽ lại khi dữ liệu đổi.
async function loadEvents({ quiet = false } = {}) {
  if (!quiet) clearTimeout(loadTimer);
  if (!S.accounts.length) return;
  const my = quiet ? S.seq : ++S.seq, version = writes.version;
  const stale = () => my !== S.seq || (quiet && (writes.pending || version !== writes.version));
  let changed = !quiet;
  if (!quiet) setLoading(1);
  try {
    const { s, e } = visibleRange();
    const r = await fetchEvents(s, e, S.rEvents);
    if (stale()) return;
    changed ||= SyncMerge.changed(r.events, S.rEvents) || SyncMerge.changed(r.calendars, S.rCals);
    S.rCals = r.calendars; S.rEvents = r.events;
    if (!quiet && r.errors.length) toast(r.errors[0] + (r.errors.length > 1 ? ` (+${r.errors.length - 1} lỗi)` : ''), true);
  } catch (e) { if (!quiet && my === S.seq) toast('Đồng bộ lỗi: ' + e.message, true); }
  finally { if (!quiet) setLoading(-1); }
  if (my === S.seq && changed) { if (quiet) renderWhenIdle(); else render(); }
}
async function loadTasks({ quiet = false } = {}) {
  if (!S.accounts.length) return;
  const my = quiet ? taskSyncSequence : ++taskSyncSequence, version = writes.version;
  const stale = () => my !== taskSyncSequence || (quiet && (writes.pending || version !== writes.version));
  let changed = !quiet;
  if (!quiet) setLoading(1);
  try {
    const r = await ipc('sync:tasks');
    if (stale()) return;
    const lists = SyncMerge.keepFailed(r.lists, S.rLists, (r.failed || []).filter((key) => !key.includes('|')), calendarOf);
    const items = SyncMerge.keepFailed(r.tasks, S.rTasks, r.failed, (t) => t.accountId + '|' + t.listId);
    changed ||= SyncMerge.changed(lists, S.rLists) || SyncMerge.changed(items, S.rTasks);
    S.rLists = lists; S.rTasks = items;
    if (!quiet && r.errors.length) toast(r.errors[0], true);
  } catch (e) { if (!quiet && my === taskSyncSequence) toast('Đồng bộ công việc lỗi: ' + e.message, true); }
  finally { if (!quiet) setLoading(-1); }
  if (my === taskSyncSequence && changed) { if (quiet) renderWhenIdle(); else render(); }
}
let soonSequence = 0;
async function loadSoon() {
  if (!S.accounts.length) return;
  const my = ++soonSequence, version = writes.version;
  try {
    const from = sod(new Date());
    const r = await fetchEvents(from, addDays(from, Reminders.LOOKAHEAD_DAYS), S.soon || []);
    if (my !== soonSequence || writes.pending || version !== writes.version) return;
    S.soon = r.events;
    renderSide();
    checkReminders();
  } catch { /* Lần đồng bộ sau sẽ thử lại. */ }
}
let foundSequence = 0, foundPending = false;
// Tìm kiếm cần sự kiện tài khoản trong khoảng rộng, tải một lần cho mỗi lượt tìm.
async function loadFound() {
  if (!S.accounts.length) return;
  const my = ++foundSequence;
  foundPending = true;
  try {
    const { from, to } = searchRange();
    const r = await fetchEvents(from, to, S.found || S.rEvents, 40);
    if (my !== foundSequence || !S.q) return;
    S.found = r.events;
    if (r.errors.length) toast('Một số lịch chưa tìm được: ' + r.errors[0], true);
  } catch (e) { if (my === foundSequence) toast('Chưa tìm được trong tài khoản: ' + e.message, true); }
  if (my !== foundSequence) return;
  foundPending = false;
  renderWhenIdle();
}
let remoteTimer;
function refreshRemoteLater() {
  if (!S.accounts.length) return;
  clearTimeout(remoteTimer);
  remoteTimer = setTimeout(() => { loadSoon(); if (S.q) loadFound(); }, 1500);
}
const SYNC_INTERVAL = 5 * MINUTE;
let lastSync = Date.now();
function backgroundSync() {
  if (!S.accounts.length || writes.pending) return;
  lastSync = Date.now();
  loadEvents({ quiet: true }); loadTasks({ quiet: true }); loadSoon();
}
setInterval(backgroundSync, SYNC_INTERVAL);
window.addEventListener('focus', () => { if (Date.now() - lastSync > MINUTE) backgroundSync(); });
// Không vẽ lại giữa lúc người dùng đang kéo hoặc gõ trong vùng chính; giữ nguyên vị trí cuộn.
let idleTimer;
function renderWhenIdle() {
  clearTimeout(idleTimer);
  if (cancelGridDrag || $('#main input:focus, #main textarea:focus, .project-view select:focus, .studio-filters select:focus, .project-dragging, .project-panning') || $('#quickTask')?.value) {
    idleTimer = setTimeout(renderWhenIdle, 2000);
    return;
  }
  const scroll = $('#main .scroll, #main .t-main')?.scrollTop;
  render();
  const scroller = $('#main .scroll, #main .t-main');
  if (scroll != null && scroller) scroller.scrollTop = scroll;
}
function setLoading(n) { S.loading += n; $('#btnSync').innerHTML = S.loading > 0 ? '<span class="spin">⟳</span>' : '⟳'; }
async function syncAll() { lastSync = Date.now(); await Promise.all([loadEvents(), loadTasks(), loadSoon(), ipc('local-sync:run')]); }
async function refreshLocal() { const st = await ipc('state:get'); S.local = st.local; S.colors = st.colors || {}; S.accounts = st.accounts; S.settings = st.settings; }
