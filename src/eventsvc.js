// Lưu / xoá sự kiện với phạm vi (một lần xuất hiện / cả chuỗi) cho lịch cục bộ, Google và Outlook.
const crypto = require('crypto');
const store = require('./store');
const projectsvc = require('./projectsvc');
const P = require('./providers');
const Recur = require('../renderer/recur.js');
const { editSeries } = require('./series');

const uid = () => crypto.randomUUID();
const LOCAL_FIELDS = ['accountId', 'calId', 'id', 'title', 'start', 'end', 'allDay', 'location', 'description', 'color', 'reminders', 'attendees', 'busy', 'visibility', 'recurrence', 'exdates', 'projectId'];
const pick = (ev) => { const o = {}; for (const k of LOCAL_FIELDS) if (ev[k] !== undefined) o[k] = ev[k]; return o; };
// Ghi kết quả sửa chuỗi vào sự kiện, bỏ các trường lặp không còn dùng.
function applySeries(target, { start, end, allDay, recurrence }, exdates) {
  Object.assign(target, { start, end, allDay });
  if (recurrence) target.recurrence = recurrence; else delete target.recurrence;
  if (recurrence && exdates?.length) target.exdates = exdates; else delete target.exdates;
  return target;
}
const normColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toLowerCase() : null);
const providerOf = (accId) => { const a = store.load().accounts.find((x) => x.id === accId); if (!a) throw new Error('Không tìm thấy tài khoản'); return a.provider; };

function splitLocalSeries(master, ev, keep) {
  const cutoff = Recur.parseYmd(ev.occ);
  const nextDay = Recur.addDays(cutoff, 1);
  const chosen = master.recurrence && Recur.expand(master, cutoff, nextDay).find((item) => item.occ === ev.occ);
  if (!chosen) throw new Error('Lần lặp đã chọn không còn trong chuỗi');
  const originalStart = master.allDay ? Recur.parseYmd(master.start) : new Date(master.start);
  const previous = Recur.expand({ ...master, exdates: [] }, originalStart, cutoff);
  const old = previous.length ? {
    ...master,
    recurrence: { ...master.recurrence, end: { type: 'until', until: Recur.ymd(Recur.addDays(cutoff, -1)) } },
    exdates: (master.exdates || []).filter((day) => day < ev.occ),
  } : null;
  const next = { ...master, ...keep, id: uid() };
  if (ev.recurrence === null) {
    delete next.recurrence;
    delete next.exdates;
    return { old, next };
  }
  // Phần từ lần đã chọn trở đi được sửa như một chuỗi riêng.
  const rule = { ...master.recurrence };
  if (rule.end?.type === 'count') rule.end = { ...rule.end, count: Math.max(1, (+rule.end.count || 1) - previous.length) };
  const later = (master.exdates || []).filter((day) => day > ev.occ);
  const rest = {
    ...master, recurrence: rule, exdates: later,
    start: master.allDay ? Recur.ymd(chosen.start) : chosen.start.toISOString(),
    end: master.allDay ? Recur.ymd(chosen.end) : chosen.end.toISOString(),
  };
  const edited = editSeries(rest, ev, master.recurrence.end);
  applySeries(next, edited, edited.newRule ? later : edited.exdates);
  return { old, next };
}

const projectOf = (local, id) => local.taskLists.find((list) => list.id === id && list.project);

function saveLocal(ev) {
  const d = store.load(), L = d.local.events, keep = pick(ev);
  if (keep.projectId !== undefined && !projectOf(d.local, keep.projectId)) keep.projectId = '';
  if (!ev.id) { keep.id = uid(); delete keep.exdates; if (!keep.recurrence) delete keep.recurrence; L.push(keep); store.save(); return keep; }
  const i = L.findIndex((x) => x.id === ev.id); if (i < 0) throw new Error('Không tìm thấy sự kiện');
  const m = L[i];
  if (ev.occ) {
    if (ev.scope === 'future') {
      const { old, next } = splitLocalSeries(m, ev, keep);
      L.splice(i, 1, ...(old ? [old, next] : [next]));
      try { store.save(); }
      catch (error) {
        L.splice(i, old ? 2 : 1, m);
        throw error;
      }
      return next;
    }
    if (ev.scope === 'all') {
      const edited = editSeries(m, ev);
      const n = { ...m };
      for (const f of ['title', 'location', 'description', 'color', 'reminders', 'attendees', 'busy', 'visibility', 'projectId']) if (f in keep) n[f] = keep[f]; else if (f === 'color') delete n.color;
      L[i] = applySeries(n, edited, edited.exdates);
      try { store.save(); }
      catch (error) { L[i] = m; throw error; }
      return { ...n };
    }
    m.exdates = [...(m.exdates || []), ev.occ];
    const n = { ...m, ...keep, id: uid() }; delete n.recurrence; delete n.exdates; L.push(n); store.save(); return n;
  }
  const n = { ...m, ...keep }; if (ev.recurrence === null) { delete n.recurrence; delete n.exdates; } if (!('color' in keep)) delete n.color;
  L[i] = n; store.save(); return n;
}

async function save(ev) {
  if (!ev.title || !ev.start || !ev.end) throw new Error('Thiếu tiêu đề hoặc thời gian');
  ev.color = normColor(ev.color);
  if (ev.accountId === 'local') { const r = saveLocal(ev); return { ...r, color: r.color || undefined }; }
  if (ev.scope === 'future') throw new Error('Chỉnh sửa từ lần này chỉ áp dụng cho lịch cục bộ');
  const prov = providerOf(ev.accountId), p = P[prov], d = store.load();
  ev = { ...ev }; if (ev.attendees) ev.attendees = ev.attendees.map((x) => String(x).trim()).filter(Boolean);
  if (prov === 'google') ev.colorId = P.google.colorIdFor(ev.color);
  let saved;
  if (ev.seriesId && ev.scope === 'all') saved = await p.saveSeries(ev);
  else { if (ev.seriesId) delete ev.recurrence; saved = await p.saveEvent(ev); }
  const key = `${saved.accountId}|${saved.calId}|${ev.seriesId && ev.scope === 'all' ? ev.seriesId : saved.id}`;
  if (ev.color) d.eventColors[key] = ev.color; else delete d.eventColors[key];
  store.save();
  return { ...saved, color: ev.color || undefined };
}

async function remove(ev, scope) {
  const d = store.load();
  if (ev.accountId === 'local') {
    if (ev.occ && scope !== 'all') { const m = d.local.events.find((x) => x.id === ev.id); if (m) m.exdates = [...(m.exdates || []), ev.occ]; }
    else d.local.events = d.local.events.filter((x) => x.id !== ev.id);
    store.save(); return true;
  }
  const p = P[providerOf(ev.accountId)];
  const target = ev.seriesId && scope === 'all' ? { ...ev, id: ev.seriesId } : ev;
  await p.deleteEvent(target);
  delete d.eventColors[`${ev.accountId}|${ev.calId}|${target.id}`]; delete d.eventColors[`${ev.accountId}|${ev.calId}|${ev.id}`];
  store.save(); return true;
}

// Hoàn tác xoá: đưa lại đúng sự kiện cục bộ đã xoá, giữ nguyên mã và mọi thuộc tính.
function restore(ev) {
  if (ev?.accountId !== 'local' || !['id', 'calId', 'title', 'start', 'end'].every((key) => typeof ev[key] === 'string' && (key === 'title' || ev[key]))) {
    throw new Error('Không khôi phục được sự kiện.');
  }
  const events = store.load().local.events;
  const existing = events.find((item) => item.id === ev.id);
  if (existing) return existing;
  const restored = structuredClone(ev);
  events.push(restored);
  try { store.save(); }
  catch (error) { events.splice(events.indexOf(restored), 1); throw error; }
  return restored;
}

async function series(ev) {
  if (ev.accountId === 'local') { const m = store.load().local.events.find((x) => x.id === ev.id); return { recurrence: (m && m.recurrence) || null }; }
  return P[providerOf(ev.accountId)].series(ev.accountId, ev.calId, ev.seriesId);
}

function convertLocal({ from, id, occ, day, unscheduled = false }) {
  const data = store.load(), previous = data.local;
  const local = { ...previous, events: [...previous.events], tasks: [...previous.tasks] };
  if (from === 'event') {
    const i = local.events.findIndex((item) => item.id === id && item.accountId === 'local');
    const event = local.events[i];
    if (!event) throw new Error('Không tìm thấy sự kiện cục bộ.');
    let start = event.allDay ? Recur.parseYmd(event.start) : new Date(event.start);
    let end = event.allDay ? Recur.parseYmd(event.end) : new Date(event.end);
    if (event.recurrence) {
      if (typeof occ !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(occ)) throw new Error('Hãy chọn một lần xuất hiện của sự kiện lặp.');
      const date = Recur.parseYmd(occ);
      const occurrence = Recur.expand(event, date, Recur.addDays(date, 1)).find((item) => item.occ === occ);
      if (!occurrence) throw new Error('Lần lặp đã chọn không còn trong chuỗi.');
      ({ start, end } = occurrence);
      local.events[i] = { ...event, exdates: [...(event.exdates || []), occ] };
    } else {
      local.events.splice(i, 1);
    }
    if (!Number.isFinite(+start)) throw new Error('Ngày của sự kiện không hợp lệ.');
    const list = projectOf(local, event.projectId) || local.taskLists.find((item) => item.id === 'local') || local.taskLists[0];
    if (!list) throw new Error('Máy này chưa có danh sách công việc cục bộ.');
    const duration = Math.round((end - start) / 60000);
    const timed = !unscheduled && !event.allDay && duration >= 1 && duration <= 1440;
    const notes = [event.description, event.location && `Địa điểm · ${event.location}`].filter(Boolean).join('\n\n');
    const made = {
      id: uid(), accountId: 'local', listId: list.id, title: event.title, due: unscheduled ? null : Recur.ymd(start),
      time: timed ? [start.getHours(), start.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':') : null,
      durationMinutes: timed ? duration : null,
      calendarKey: local.calendars.some((calendar) => calendar.id === event.calId) ? 'local|' + event.calId : null,
      notes, color: event.color || null, done: false, priority: 'normal',
    };
    if (list.project) projectsvc.taskProject(local, made, undefined, { unscheduled });
    local.tasks.push(made);
  } else if (from === 'task' && unscheduled) {
    const i = local.tasks.findIndex((item) => item.id === id && item.accountId === 'local');
    const task = local.tasks[i];
    if (!task || task.done || task.project?.archived) throw new Error('Không tìm thấy công việc đang mở.');
    const update = { ...task, due: null, time: null, durationMinutes: null };
    if (task.project) {
      const { start, showOnCalendar, ...project } = task.project;
      update.project = { ...project, deadline: null };
    }
    local.tasks[i] = update;
  } else if (from === 'task') {
    const i = local.tasks.findIndex((item) => item.id === id && item.accountId === 'local');
    const task = local.tasks[i];
    if (!task) throw new Error('Không tìm thấy công việc cục bộ.');
    const date = task.due || day;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Recur.ymd(Recur.parseYmd(date)) !== date) {
      throw new Error('Hãy chọn ngày hợp lệ cho sự kiện.');
    }
    const calendar = local.calendars.find((item) => 'local|' + item.id === task.calendarKey && !item.readOnly) ||
      local.calendars.find((item) => !item.readOnly);
    if (!calendar) throw new Error('Máy này chưa có lịch cục bộ để lưu sự kiện.');
    const timed = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(task.time);
    const duration = Number.isInteger(task.durationMinutes) && task.durationMinutes >= 1 && task.durationMinutes <= 1440 ? task.durationMinutes : 30;
    const start = timed ? new Date(`${date}T${task.time}:00`) : Recur.parseYmd(date);
    const end = timed ? new Date(+start + duration * 60000) : Recur.addDays(start, 1);
    local.events.push({
      id: uid(), accountId: 'local', calId: calendar.id, title: task.title,
      start: timed ? start.toISOString() : date, end: timed ? end.toISOString() : Recur.ymd(end),
      allDay: !timed, description: task.notes || '', color: task.color || null, busy: 'busy',
      ...(projectOf(local, task.listId) ? { projectId: task.listId } : {}),
    });
    local.tasks.splice(i, 1);
  } else {
    throw new Error('Loại mục cần chuyển không hợp lệ.');
  }
  data.local = local;
  try { store.save(); } catch (error) { data.local = previous; throw error; }
  return local;
}

async function addCalendar({ accountId, name, color }) {
  name = String(name || '').trim().slice(0, 100); if (!name) throw new Error('Hãy nhập tên lịch');
  color = normColor(color); const d = store.load();
  if (accountId === 'local') {
    if (d.local.calendars.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw new Error('Đã có lịch cục bộ trùng tên');
    const c = { id: uid(), name, color: color || '#4f8cff' }; d.local.calendars.push(c); store.save(); return { ...c, accountId: 'local' };
  }
  const c = await P[providerOf(accountId)].addCalendar(accountId, name, color);
  if (color && !c.colorApplied) { d.calColors[`${accountId}|${c.id}`] = color; store.save(); }
  delete c.colorApplied; return { ...c, color: color || c.color, accountId };
}

async function updateCalendar({ accountId, id, name, color, visible, reminder }) {
  if (name !== undefined) {
    name = String(name || '').trim().slice(0, 100);
    if (!name) throw new Error('Hãy nhập tên lịch');
  }
  if (typeof id !== 'string' || !id) throw new Error('Không tìm thấy lịch');
  color = normColor(color);
  if (!color || typeof visible !== 'boolean' || (reminder !== null && (!Number.isInteger(reminder) || reminder < 0 || reminder > 1440))) {
    throw new Error('Cài đặt lịch không hợp lệ');
  }
  const d = store.load();
  if (accountId !== 'local') {
    const provider = P[providerOf(accountId)];
    if (name !== undefined) name = await provider.renameCalendar(accountId, id, name);
  }
  const previousCalendars = d.local.calendars, previousColors = d.calColors, previousSettings = d.settings;
  const key = accountId + '|' + id;
  if (accountId === 'local') {
    const current = previousCalendars.find((c) => c.id === id);
    if (!current) throw new Error('Không tìm thấy lịch cục bộ');
    name = name ?? current.name;
    if (previousCalendars.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Đã có lịch cục bộ trùng tên');
    }
    d.local.calendars = previousCalendars.map((c) => c.id === id ? { ...c, name, color } : c);
  } else d.calColors = { ...previousColors, [key]: color };
  const calendarReminders = { ...previousSettings.calendarReminders };
  if (reminder === null) delete calendarReminders[key]; else calendarReminders[key] = reminder;
  const hiddenCals = previousSettings.hiddenCals.filter((k) => k !== key);
  if (!visible) hiddenCals.push(key);
  d.settings = { ...previousSettings, hiddenCals, calendarReminders };
  try { store.save(); }
  catch (error) { d.local.calendars = previousCalendars; d.calColors = previousColors; d.settings = previousSettings; throw error; }
  return { accountId, id, color, ...(name !== undefined ? { name } : {}) };
}

async function subscribeCalendar({ accountId, input }) {
  if (providerOf(accountId) !== 'google') throw new Error('Hãy chọn tài khoản Google');
  const calendar = await P.google.subscribeCalendar(accountId, input);
  const color = store.load().calColors[accountId + '|' + calendar.id] || calendar.color;
  return { ...calendar, color, accountId };
}

module.exports = { save, remove, restore, series, convertLocal, addCalendar, updateCalendar, subscribeCalendar };
