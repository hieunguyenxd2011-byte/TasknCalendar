// Lưu, xoá, hoàn tác sự kiện và công việc.
'use strict';

/* ---------- lưu / xoá ---------- */
function findEvent(key) {
  const holiday = VietnamHolidays.find(key);
  if (holiday) return deco(holiday, holidayCalendar);
  const event = [S.local.events, S.rEvents, S.soon || [], S.found || []].flat().find((e) => eventKey(e) === key);
  if (event) return deco(event, calOf(event));
  const separator = key.lastIndexOf('#');
  if (separator < 0) return;
  const id = key.slice(0, separator), date = key.slice(separator + 1);
  const series = S.local.events.find((e) => e.recurrence && eventKey(e) === id);
  if (!series) return;
  const day = parseYmd(date);
  const o = Recur.expand(series, day, addDays(day, 1)).find((entry) => entry.occ === date);
  if (o) return deco(occurrence(series, o), calOf(series));
}
function findTask(key) {
  const task = S.local.tasks.find((t) => taskKey(t) === key) || S.rTasks.find((t) => taskKey(t) === key);
  if (task) return decorateTask(task, allCals().find((c) => calKey(c) === task.calendarKey));
}
const evPayload = (e) => ({ accountId: e.accountId, calId: e.calId, id: e.id, title: e.title, start: e.start, end: e.end, allDay: !!e.allDay, location: e.location || '', description: e.description || '', color: e.color || null, occ: e.occ, seriesId: e.seriesId, meetLink: e.meetLink || '', ...(e.projectId !== undefined ? { projectId: e.projectId } : {}) });
const isRec = (e) => !!(e.occ || e.seriesId);
const tkPayload = (t) => ({ accountId: t.accountId, listId: t.listId, id: t.id, title: t.title, calendarKey: t.calendarKey || null, due: t.due || null, time: t.due ? t.time || null : null, durationMinutes: t.due && t.time ? taskDuration(t) : null, done: !!t.done, priority: t.priority || 'normal', notes: t.notes || '', color: t.color || null, ...(t.accountId === 'local' && t.project ? { project: t.project } : {}) });
function trackColor(e) { if (e.accountId === 'local' || !e.id) return; const k = `${e.accountId}|${e.calId}|${e.id}`; if (e.color) S.colors[k] = e.color; else delete S.colors[k]; }
const eventLists = (e) => (e.accountId === 'local' ? [S.local.events] : [S.rEvents, S.soon, S.found].filter(Boolean));
const eventIndex = (list, e) => list.findIndex((x) => x.id === e.id && x.calId === e.calId && x.accountId === e.accountId);
function putEvent(e) { trackColor(e); for (const list of eventLists(e)) { const i = eventIndex(list, e); if (i >= 0) list[i] = e; else list.push(e); } }
function dropEvent(e) { for (const list of eventLists(e)) { const i = eventIndex(list, e); if (i >= 0) list.splice(i, 1); } }
function askScope(title, verb, allowFuture = false) {
  return new Promise((res) => {
    modal(`<h2>${esc(title)}</h2><div class="scope"><label><input type="radio" name="sc" value="one" checked> Chỉ sự kiện này</label>${allowFuture ? '<label><input type="radio" name="sc" value="future"> Sự kiện này và các sự kiện tiếp theo</label>' : ''}<label><input type="radio" name="sc" value="all"> Tất cả sự kiện trong chuỗi</label></div>
    <div class="actions"><button class="btn ghost" id="sc_no">Huỷ</button><button class="btn" id="sc_ok">${esc(verb || 'OK')}</button></div>`, (m) => {
      $('#sc_no', m).onclick = () => { closeModal(); res(null); };
      $('#sc_ok', m).onclick = () => { const v = $('input[name=sc]:checked', m).value; closeModal(); res(v); };
    });
  });
}
async function afterRecSave(e) { if (e.accountId === 'local') { await refreshLocal(); render(); } else reload(0); }
// Bản sao là một sự kiện đơn; không mang theo khách mời của lịch tài khoản để tránh gửi lại lời mời.
function copyEvent(event, dates) {
  return saveEvent({
    ...evPayload(event), ...dates, id: undefined, occ: undefined, seriesId: undefined, meetLink: undefined,
    reminders: event.reminders, busy: event.busy, visibility: event.visibility,
    attendees: event.accountId === 'local' ? event.attendees : undefined
  });
}
async function updateEvent(e, patch) {
  const p = { ...evPayload(e), ...patch }; if (e.allDay && patch.start?.length > 10) p.start = ymd(new Date(patch.start));
  if (isRec(e)) {
    const scope = await askScope('Chỉnh sửa sự kiện lặp', 'Lưu', e.accountId === 'local' && !!e.occ); if (!scope) { render(); return; }
    p.scope = scope; p.origStart = e.start; p.origEnd = e.end;
    setLoading(1);
    try { await ipc('event:save', p); toast('Đã lưu sự kiện'); await afterRecSave(e); } catch (err) { toast('Không lưu được: ' + err.message, true); reload(0); }
    setLoading(-1); render(); return;
  }
  putEvent(p); render();
  try { const saved = await ipc('event:save', p); putEvent(saved); render(); } catch (err) { toast('Không lưu được: ' + err.message, true); reload(0); await refreshLocal(); render(); }
}
async function saveEvent(p) {
  setLoading(1);
  let saved;
  try {
    saved = await ipc('event:save', p);
    if (p.occ || p.seriesId || p.recurrence !== undefined) await afterRecSave(p); else putEvent(saved);
    toast('Đã lưu sự kiện'); if (p.accountId !== 'local') reload(0);
  } catch (err) { toast('Không lưu được: ' + err.message, true); }
  setLoading(-1); render();
  return saved;
}
async function deleteEvent(e) {
  if (isRec(e)) {
    const scope = await askScope('Xoá sự kiện lặp', 'Xoá'); if (!scope) return;
    try { await ipc('event:delete', evPayload(e), scope); toast('Đã xoá sự kiện'); await afterRecSave(e); } catch (err) { toast('Không xoá được: ' + err.message, true); reload(0); }
    return;
  }
  const original = e.accountId === 'local' ? S.local.events.find((x) => x.id === e.id && x.calId === e.calId) : null;
  dropEvent(e); render();
  const undo = () => original ? restoreEvent(original) : saveEvent({ ...evPayload(e), id: undefined });
  try { await ipc('event:delete', evPayload(e)); toastUndo(`Đã xoá “${e.title}”`, undo); }
  catch (err) {
    toast('Không xoá được: ' + err.message, true);
    if (original) { await refreshLocal(); render(); } else reload(0);
  }
}
async function restoreEvent(event) {
  try { putEvent(await ipc('event:restore', event)); toast('Đã khôi phục sự kiện'); }
  catch (err) { toast('Không khôi phục được: ' + err.message, true); }
  render();
}
// Ctrl+Z: lùi một thao tác trên dữ liệu cục bộ (lịch sử do src/undo.js giữ).
let undoing = false;
async function undoLast() {
  if (undoing) return;
  undoing = true;
  try {
    const result = await ipc('history:undo');
    if (result.status === 'done') {
      // Nút "Hoàn tác" còn treo trên thông báo xoá không còn đúng nữa.
      for (const button of $$('#toasts .toast button')) button.parentElement.remove();
      S.local = result.local;
      render();
      toast('Đã hoàn tác: ' + result.label);
    } else {
      toast({
        empty: 'Không còn thao tác nào để hoàn tác.',
        remote: 'Thao tác trên Google/Outlook chưa hoàn tác được.',
        changed: 'Không hoàn tác được: mục đó đã thay đổi sau thao tác này.'
      }[result.status]);
    }
  } catch (error) { toast('Không hoàn tác được: ' + error.message, true); }
  finally { undoing = false; }
}
function trackTaskColor(t) { if (t.accountId === 'local' || !t.id) return; const k = `task:${t.accountId}|${t.listId}|${t.id}`; if (t.color) S.colors[k] = t.color; else delete S.colors[k]; }
// Công việc cục bộ có mã duy nhất và có thể đổi danh sách; công việc tài khoản được phân biệt thêm theo danh sách.
const taskItems = (task) => task.accountId === 'local' ? S.local.tasks : S.rTasks;
const taskIndex = (items, task) => items.findIndex((entry) => entry.id === task.id &&
  entry.accountId === task.accountId && (task.accountId === 'local' || entry.listId === task.listId));
function putTask(task) {
  trackTaskColor(task);
  const items = taskItems(task), index = taskIndex(items, task);
  if (index >= 0) items[index] = task;
  else items.push(task);
}

function reportTaskCompletion(before, after) {
  if (before && !before.done && after?.done) document.dispatchEvent(new Event('task-completed'));
}

async function moveProjectTask(input) {
  const before = S.local.tasks.find((task) => task.id === input.id);
  S.local = await ipc('project:move', input);
  reportTaskCompletion(before, S.local.tasks.find((task) => task.id === input.id));
}
const pendingChecklistCards = new Set();
async function writeChecklistItem(channel, task, ref, change) {
  if (pendingChecklistCards.has(task.id)) return false;
  pendingChecklistCards.add(task.id);
  const before = S.local.tasks.find((entry) => entry.id === task.id);
  try {
    const saved = await ipc(channel, { taskId: task.id, ref, ...change });
    putTask(saved);
    render();
    reportTaskCompletion(before, saved);
    return true;
  } catch (error) {
    toast('Không lưu được việc con: ' + error.message, true);
    await refreshLocal();
    render();
    return false;
  } finally { pendingChecklistCards.delete(task.id); }
}

function setChecklistCompletion(task, ref, done) {
  return writeChecklistItem('project:checklist-done', task, ref, { done });
}

function shiftCalendarSubtask(item, from, to, clock = {}, copy = false) {
  const shiftDays = ProjectStats.daysBetween(ymd(from), ymd(to));
  if (!copy && !shiftDays && (clock.time === undefined ||
      (clock.time === (item.schedule.time || null) && clock.endTime === (item.schedule.endTime || null)))) return;
  return writeChecklistItem('project:checklist-schedule', item.task, item.ref,
    { shiftDays, before: item.schedule, sessionId: item.schedule.sessionId, copy, ...clock });
}

function resizeCalendarSubtask(item, edge, day) {
  return writeChecklistItem('project:checklist-schedule', item.task, item.ref, { before: item.schedule, sessionId: item.schedule.sessionId, dateEdge: { edge, day } });
}

function shiftCalendarParent(task, from, to, copy) {
  const range = ProjectStats.parentAllDayRange(task);
  const offset = ProjectStats.daysBetween(ymd(from), ymd(to));
  if (!(range && (offset || copy))) return;
  const due = ProjectStats.plusDays(range.last, offset);
  const start = task.project.start ? ProjectStats.plusDays(range.first, offset) : null;
  return saveTask({ ...task, id: copy ? undefined : task.id, due, project: { ...task.project, start, deadline: due } });
}

const unscheduleLabel = 'Chuyển thành việc chưa ấn định';
const canUnscheduleTask = (task) => !task.done && !task.project?.archived && !!(task.due || task.project?.deadline);
const canUnscheduleEvent = (event) => event.accountId === 'local' && !event._ro;

function revealUnscheduledTasks() {
  closedSidebarGroups.delete('unscheduled');
  render();
  toast('Đã chuyển vào Việc chưa ấn định');
}

async function unscheduleTask(task) {
  if (!canUnscheduleTask(task)) return;
  try {
    if (task.accountId === 'local') {
      S.local = await ipc('item:convert', { from: 'task', id: task.id, unscheduled: true });
    } else if (!await saveTask({ ...task, due: null, time: null, durationMinutes: null })) {
      return;
    }
    revealUnscheduledTasks();
  } catch (error) { toast(error.message, true); }
}

async function convertPendingEvent(event) {
  if (!canUnscheduleEvent(event)) return;
  if (event.attendees?.length) return openItemConversion('event', event, { unscheduled: true });
  try {
    S.local = await ipc('item:convert', { from: 'event', id: event.id, occ: event.occ, unscheduled: true });
    revealUnscheduledTasks();
  } catch (error) { toast(error.message, true); }
}

function schedulePendingTask(task, { day, start, end, allDay }, calendar) {
  const current = findTask(taskKey(task));
  if (!current || current.done || current.project?.archived || taskDay(current)) return;
  const due = ymd(allDay ? day : start);
  const project = current.project && { ...current.project, showOnCalendar: allDay };
  return saveTask({ ...current, due, time: allDay ? null : hhmm(start),
    durationMinutes: allDay ? null : Math.round((end - start) / MINUTE),
    calendarKey: calendar ? calKey(calendar) : current.calendarKey, project });
}

async function saveTask(p) {
  p = tkPayload(p);
  const items = taskItems(p), before = p.id ? items[taskIndex(items, p)] : undefined;
  if (before && !!p.done !== !!before.done && ProjectStats.checks(before).total) {
    toast('Trạng thái việc cha được cập nhật từ các việc con.');
    return;
  }
  if (p.id) { putTask(p); render(); }
  let saved;
  try { saved = await ipc('task:save', p); putTask(saved); }
  catch (err) {
    toast('Không lưu được: ' + err.message, true);
    if (p.accountId === 'local') await refreshLocal();
    else await loadTasks();
  }
  render();
  reportTaskCompletion(before, saved);
  return saved;
}
async function deleteTask(t) { const arr = t.accountId === 'local' ? S.local.tasks : S.rTasks; const i = arr.findIndex((x) => x.id === t.id && x.listId === t.listId && x.accountId === t.accountId); if (i >= 0) arr.splice(i, 1); render(); try { await ipc('task:delete', tkPayload(t)); toastUndo(`Đã xoá “${t.title}”`, () => saveTask({ ...tkPayload(t), id: t.accountId === 'local' ? t.id : undefined })); } catch (err) { toast('Không xoá được: ' + err.message, true); loadTasks(); } }
