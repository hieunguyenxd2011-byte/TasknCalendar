// Đọc, kiểm tra và áp dụng tệp sao lưu dữ liệu cục bộ (gộp hoặc thay thế).
const { snapshot, collections: KEYS } = require('./records');

const validProject = (project) => Array.isArray(project?.columns) && project.columns.length > 0 &&
  project.columns.every((column) => typeof column?.id === 'string' && typeof column.name === 'string');

function read(text) {
  let json;
  try { json = JSON.parse(String(text).replace(/^﻿/, '')); }
  catch { throw new Error('File sao lưu không đọc được (không phải JSON hợp lệ).'); }
  if (!Array.isArray(json?.events) || !Array.isArray(json.tasks)) throw new Error('File sao lưu không hợp lệ');
  const optional = ['appProfiles', 'knowledgeFolders'];
  if (optional.some((key) => Object.hasOwn(json, key) && !Array.isArray(json[key]))) throw new Error('Mục bổ sung trong bản sao lưu không hợp lệ.');
  const data = Object.fromEntries(KEYS.filter((key) => !optional.includes(key) || Object.hasOwn(json, key))
    .map((key) => [key, Array.isArray(json[key]) ? json[key] : []]));
  try {
    snapshot(data);
    if (data.taskLists.some((list) => list.project && !validProject(list.project))) throw new Error();
  } catch { throw new Error('File sao lưu có mục không hợp lệ hoặc trùng mã. Dữ liệu hiện tại được giữ nguyên.'); }
  return data;
}

// Bảo đảm mọi sự kiện, công việc đều thuộc một lịch, danh sách, cột đang tồn tại.
function complete(local, previous) {
  const containers = (key, children, field, fallbackName, extra) => {
    const result = [...local[key]];
    const ids = new Set(result.map((item) => item.id));
    for (const id of ['local', ...local[children].map((item) => item[field])]) {
      if (ids.has(id)) continue;
      const known = previous[key].find((item) => item.id === id);
      if (!known && id === 'local') continue;
      result.push(known || { id, name: fallbackName, ...extra });
      ids.add(id);
    }
    return result;
  };
  const existing = new Set(previous.calendars.map((calendar) => calendar.id));
  const calendars = containers('calendars', 'events', 'calId', 'Lịch khôi phục', { color: '#4f8cff' });
  const names = new Set(calendars.filter((c) => existing.has(c.id)).map((c) => c.name.toLowerCase()));
  // Ứng dụng không cho hai lịch trùng tên: đổi tên lịch mới được thêm vào.
  const renamed = calendars.map((calendar) => {
    if (existing.has(calendar.id)) return calendar;
    let name = calendar.name;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${calendar.name} (${n})`;
    names.add(name.toLowerCase());
    return name === calendar.name ? calendar : { ...calendar, name };
  });
  const taskLists = containers('taskLists', 'tasks', 'listId', 'Danh sách khôi phục');
  const tasks = local.tasks.map((task) => {
    const columns = taskLists.find((list) => list.id === task.listId)?.project?.columns;
    if (!columns || !task.project || columns.some((column) => column.id === task.project.columnId)) return task;
    const column = columns.find((item) => !!item.done === !!task.done) || columns[0];
    return { ...task, project: { ...task.project, columnId: column.id } };
  });
  return { ...local, calendars: renamed, taskLists, tasks };
}

const counts = (local) => ({ events: local.events.length, tasks: local.tasks.length, applications: local.appProfiles?.length || 0 });

// Chỉ thêm mục chưa có; mục đang có được giữ nguyên.
function merge(current, incoming) {
  const added = {};
  const local = { ...current };
  for (const key of KEYS) {
    if (!incoming[key]) continue;
    const existing = current[key] || [];
    const ids = new Set(existing.map((item) => item.id));
    added[key] = incoming[key].filter((item) => !ids.has(item.id));
    local[key] = [...existing, ...added[key]];
  }
  return { local: complete(local, current), ...counts(added) };
}

// Dữ liệu trở thành nội dung tệp. Bản sao lưu cũ không có lịch hoặc danh sách thì giữ phần đang có.
function replace(current, incoming) {
  const local = { ...current, events: incoming.events, tasks: incoming.tasks };
  for (const key of ['calendars', 'taskLists']) if (incoming[key].length) local[key] = incoming[key];
  for (const key of ['appProfiles', 'knowledgeFolders']) if (incoming[key]) local[key] = incoming[key];
  return { local: complete(local, current), ...counts(incoming) };
}

module.exports = { read, merge, replace, complete };
