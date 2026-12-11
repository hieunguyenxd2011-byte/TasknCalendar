// Xoá lịch cục bộ; tạo, đổi tên, xoá danh sách công việc và dự án. Dữ liệu được sao lưu trước khi xoá.
const { randomUUID } = require('node:crypto');
const store = require('./store');

function commit(data, local, settings = data.settings, extra = {}) {
  const previous = { local: data.local, settings: data.settings, taskCalendars: data.taskCalendars };
  Object.assign(data, extra, { local, settings });
  try { store.save(); }
  catch (error) { Object.assign(data, previous); throw error; }
  return local;
}

// moveTo = mã lịch nhận sự kiện; null = xoá cả sự kiện.
function deleteCalendar({ id, moveTo = null }) {
  const data = store.load(), local = data.local;
  if (id === 'local') throw new Error('Không xoá được lịch cục bộ mặc định.');
  if (!local.calendars.some((c) => c.id === id)) throw new Error('Không tìm thấy lịch cục bộ.');
  if (moveTo !== null && (moveTo === id || !local.calendars.some((c) => c.id === moveTo))) throw new Error('Hãy chọn lịch khác để nhận sự kiện.');
  const backup = store.backupLocal('delete');
  const key = 'local|' + id, target = moveTo === null ? null : 'local|' + moveTo;
  const events = moveTo === null ? local.events.filter((e) => e.calId !== id)
    : local.events.map((e) => (e.calId === id ? { ...e, calId: moveTo } : e));
  const tasks = local.tasks.map((t) => (t.calendarKey === key ? { ...t, calendarKey: target } : t));
  // Công việc Google/Outlook gán vào lịch này.
  const taskCalendars = Object.fromEntries(Object.entries(data.taskCalendars)
    .map(([task, calendar]) => [task, calendar === key ? target : calendar]).filter(([, calendar]) => calendar));
  const calendarReminders = { ...data.settings.calendarReminders };
  delete calendarReminders[key];
  const settings = { ...data.settings, calendarReminders, hiddenCals: data.settings.hiddenCals.filter((k) => k !== key) };
  const next = { ...local, calendars: local.calendars.filter((c) => c.id !== id), events, tasks };
  return { local: commit(data, next, settings, { taskCalendars }), settings, backup };
}

function saveList({ id, name }) {
  const data = store.load(), lists = data.local.taskLists;
  name = typeof name === 'string' ? name.trim().slice(0, 100) : '';
  if (!name) throw new Error('Hãy nhập tên danh sách.');
  const existing = id ? lists.find((list) => list.id === id && !list.project) : null;
  if (id && !existing) throw new Error('Không tìm thấy danh sách.');
  if (lists.some((list) => !list.project && list.id !== id && list.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('Đã có danh sách trùng tên.');
  }
  const saved = existing ? { ...existing, name } : { id: randomUUID(), name };
  const taskLists = existing ? lists.map((list) => (list.id === id ? saved : list)) : [...lists, saved];
  return { id: saved.id, local: commit(data, { ...data.local, taskLists }) };
}

// Xoá danh sách hoặc dự án. moveTo = danh sách thường nhận công việc; null = xoá cả công việc.
function deleteList({ id, moveTo = null }) {
  const data = store.load(), local = data.local;
  if (id === 'local') throw new Error('Không xoá được danh sách mặc định.');
  if (!local.taskLists.some((list) => list.id === id)) throw new Error('Không tìm thấy danh sách.');
  if (moveTo !== null && (moveTo === id || !local.taskLists.some((list) => list.id === moveTo && !list.project))) {
    throw new Error('Hãy chọn danh sách khác để nhận công việc.');
  }
  const backup = store.backupLocal('delete');
  const tasks = moveTo === null ? local.tasks.filter((t) => t.listId !== id) : local.tasks.map((task) => {
    if (task.listId !== id) return task;
    const { project, ...rest } = task;
    return { ...rest, listId: moveTo };
  });
  const next = { ...local, taskLists: local.taskLists.filter((list) => list.id !== id), tasks };
  return { local: commit(data, next), backup };
}

module.exports = { deleteCalendar, saveList, deleteList };
