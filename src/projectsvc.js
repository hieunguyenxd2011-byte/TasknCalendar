const { randomUUID } = require('node:crypto');
const store = require('./store');
const ProjectStats = require('../renderer/project-stats.js');
const RichText = require('../renderer/rich-text.js');

const text = (value, limit) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
function httpsLink(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
const defaultColumns = ['Cần làm', 'Đang làm', 'Chờ duyệt', 'Hoàn thành'];
// Dữ liệu ảnh nhúng bị giới hạn để mỗi bản ghi vẫn đồng bộ được qua máy chủ (tối đa 256.000 ký tự).
const COVER_LIMIT = 90000, BACKGROUND_LIMIT = 180000, CARD_LIMIT = 240000;
const imageData = (value, limit) => (typeof value === 'string' && value.length <= limit &&
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(value) ? value : null);
const hexColor = (value) => (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null);
const dayText = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value : null);
const background = (value) => (typeof value === 'string' && /^[a-z]{1,20}$/.test(value) ? value : imageData(value, BACKGROUND_LIMIT));
// Bảng không có cột hoàn thành: trạng thái xong do từng thẻ tự đánh dấu (kiểu Trello).
const freeDone = (board) => !board.columns.some((column) => column.done);
const rank = (task) => Number.isFinite(task.project?.position) ? task.project.position : 0;
const columnCards = (local, listId, columnId) => local.tasks.filter((task) =>
  task.listId === listId && task.project?.columnId === columnId).sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));

function commit(data, local) {
  const previous = data.local;
  data.local = local;
  try { store.save(); }
  catch (error) { data.local = previous; throw error; }
  return local;
}

// Tên thư mục (phân loại, nhóm con) của cây dự án.
const folderName = (value) => text(value, 40).replace(/\s+/g, ' ');
const sameName = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

// Danh mục tự khai báo, lưu kèm danh sách mặc định để được đồng bộ và sao lưu cùng dữ liệu.
const FOLDER_KEYS = { category: 'categories', subcategory: 'subcategories' };
const FOLDER_LIMIT = 200;
function declaredFolders(local) {
  const saved = local.taskLists.find((list) => list.id === 'local')?.folders;
  const names = (value) => (Array.isArray(value) ? value.map(folderName).filter(Boolean) : []);
  return { categories: names(saved?.categories), subcategories: names(saved?.subcategories) };
}
const uniqueNames = (names) => names.filter((name, index) => names.findIndex((other) => sameName(other, name)) === index);
function withFolders(taskLists, folders) {
  const lists = taskLists.some((list) => list.id === 'local') ? taskLists : [{ id: 'local', name: 'Công việc của tôi' }, ...taskLists];
  return lists.map((list) => (list.id === 'local' ? { ...list, folders } : list));
}
function folderKind(kind) {
  if (!Object.hasOwn(FOLDER_KEYS, kind)) throw new Error('Loại danh mục không hợp lệ.');
  return FOLDER_KEYS[kind];
}

function declareFolder({ kind, name }) {
  const data = store.load(), local = data.local, key = folderKind(kind);
  const next = folderName(name);
  if (!next) throw new Error('Hãy nhập tên.');
  const folders = declaredFolders(local);
  if (folders[key].some((item) => sameName(item, next))) throw new Error('Đã có tên này.');
  if (folders[key].length >= FOLDER_LIMIT) throw new Error('Danh mục đã đầy.');
  const spelled = local.taskLists.find((list) => sameName(list.project?.[kind], next))?.project[kind] || next;
  folders[key] = [...folders[key], spelled];
  return commit(data, { ...local, taskLists: withFolders(local.taskLists, folders) });
}

// Bỏ một tên khỏi danh mục và khỏi mọi dự án đang dùng; dự án và thẻ được giữ nguyên.
function removeFolder({ kind, name }) {
  const data = store.load(), local = data.local, key = folderKind(kind);
  const folders = declaredFolders(local);
  folders[key] = folders[key].filter((item) => !sameName(item, name));
  const taskLists = local.taskLists.map((list) => {
    if (!name || !sameName(list.project?.[kind], name)) return list;
    const { category, subcategory, ...project } = list.project;
    return { ...list, project: kind === 'category' ? project : { ...project, category } };
  });
  store.backupLocal('delete');
  return commit(data, { ...local, taskLists: withFolders(taskLists, folders) });
}

// Đổi tên một thư mục cho mọi dự án bên trong (kể cả dự án lưu trữ); trùng tên thư mục khác thì gộp vào.
function renameFolder({ category, subcategory, name, everywhere }) {
  const data = store.load(), local = data.local;
  const next = folderName(name);
  if (!next) throw new Error('Hãy nhập tên thư mục.');
  const key = subcategory ? 'subcategory' : 'category';
  // `everywhere`: đổi nhóm con trùng tên ở mọi loại, không chỉ loại đang chọn.
  const shared = !!subcategory && !!everywhere;
  const inside = (project) => !!project?.category && (shared || sameName(project.category, category)) && (!subcategory || sameName(project.subcategory, subcategory));
  const folders = declaredFolders(local), old = subcategory || category;
  // Đổi nhóm con riêng trong một loại thì tên đã khai báo vẫn giữ cho các loại khác.
  const declared = (!subcategory || shared) && folders[FOLDER_KEYS[key]].some((item) => sameName(item, old));
  if (!declared && !local.taskLists.some((list) => inside(list.project))) throw new Error('Không tìm thấy thư mục.');
  const spelled = local.taskLists.find((list) => list.project && !inside(list.project) && sameName(list.project[key], next) &&
    (!subcategory || shared || sameName(list.project.category, category)))?.project[key] ||
    folders[FOLDER_KEYS[key]].find((item) => sameName(item, next) && !sameName(item, old)) || next;
  let taskLists = local.taskLists.map((list) => (inside(list.project) ? { ...list, project: { ...list.project, [key]: spelled } } : list));
  if (declared) {
    folders[FOLDER_KEYS[key]] = uniqueNames(folders[FOLDER_KEYS[key]].map((item) => (sameName(item, old) ? spelled : item)));
    taskLists = withFolders(taskLists, folders);
  }
  return commit(data, { ...local, taskLists });
}

function saveProject(input) {
  const data = store.load(), lists = data.local.taskLists;
  const existing = input.id ? lists.find((list) => list.id === input.id && list.project) : null;
  if (input.id && !existing) throw new Error('Không tìm thấy dự án.');
  const name = text(input.name, 100);
  if (!name) throw new Error('Hãy nhập tên dự án.');
  let columns;
  if (existing) {
    if (!Array.isArray(input.columns) || input.columns.length < existing.project.columns.length || input.columns.length > 30) {
      throw new Error('Danh sách cột không hợp lệ.');
    }
    const prior = new Map(existing.project.columns.map((column) => [column.id, column]));
    columns = input.columns.map((column) => {
      const original = column.id ? prior.get(column.id) : null;
      if (column.id && !original) throw new Error('Cột dự án đã thay đổi. Hãy mở lại dự án.');
      if (original) prior.delete(column.id);
      const name = text(column.name, 64);
      if (!name) throw new Error('Hãy nhập tên cho từng cột.');
      const color = hexColor(column.color === undefined ? original?.color : column.color);
      return { id: original?.id || randomUUID(), name, done: !!original?.done, ...(color ? { color } : {}) };
    });
    if (prior.size) throw new Error('Hãy giữ các cột đang có.');
  } else {
    columns = defaultColumns.map((name, index) => ({ id: randomUUID(), name, done: index === defaultColumns.length - 1 }));
  }
  const id = existing?.id || randomUUID();
  let tasks = data.local.tasks;
  const wasFree = !!existing && freeDone(existing.project);
  if (input.freeDone === true) columns = columns.map((column) => ({ ...column, done: false }));
  else if (input.freeDone === false && wasFree) {
    // Quay lại cột hoàn thành: thẻ đã xong được chuyển sang cột cuối, thẻ ở cột cuối được tính là xong.
    if (columns.length < 2) throw new Error('Cần ít nhất hai danh sách để dùng danh sách hoàn thành.');
    columns = columns.map((column, index) => ({ ...column, done: index === columns.length - 1 }));
    const target = columns.at(-1).id;
    let position = rank(columnCards(data.local, id, target).at(-1) || {});
    tasks = tasks.map((task) => {
      if (task.listId !== id || !task.project) return task;
      if (task.project.columnId === target) return { ...task, done: true };
      return task.done ? { ...task, project: { ...task.project, columnId: target, position: (position += 1024) } } : task;
    });
  }
  const color = hexColor(input.color === undefined ? existing?.project.color : input.color);
  if (input.color != null && input.color !== '' && !color) throw new Error('Màu dự án không hợp lệ.');
  const image = background(input.background === undefined ? existing?.project.background : input.background);
  if (input.background && !image) throw new Error('Ảnh nền không hợp lệ hoặc quá lớn.');
  // Phân loại và nhóm con: không gửi thì giữ nguyên; trùng tên (khác hoa thường) thì dùng cách viết đã có.
  const used = (name, key, within = () => true) => lists.find((list) => list.id !== id && list.project && within(list.project) && sameName(list.project[key], name))?.project[key];
  const pinned = (name, key) => declaredFolders(data.local)[FOLDER_KEYS[key]].find((item) => sameName(item, name));
  let category = folderName(input.category === undefined ? existing?.project.category : input.category);
  if (input.category !== undefined && category) category = used(category, 'category') || pinned(category, 'category') || category;
  // Nhóm con nằm trong một loại: bỏ loại hoặc chuyển sang loại khác thì nhóm con cũ không còn.
  let subcategory = '';
  if (category) {
    const kept = sameName(existing?.project.category, category) ? existing.project.subcategory : '';
    subcategory = folderName(input.subcategory === undefined ? kept : input.subcategory);
    // Nhóm con dùng chung giữa các loại; ưu tiên cách viết đang có trong chính loại này.
    if (input.subcategory !== undefined && subcategory) {
      subcategory = used(subcategory, 'subcategory', (project) => sameName(project.category, category)) ||
        used(subcategory, 'subcategory') || pinned(subcategory, 'subcategory') || subcategory;
    }
  }
  const saved = {
    ...existing, id, name,
    project: { description: text(input.description, 4000), archived: !!input.archived, columns, ...(category ? { category } : {}), ...(subcategory ? { subcategory } : {}), ...(image ? { background: image } : {}), ...(color ? { color } : {}) },
  };
  const taskLists = existing ? lists.map((list) => list.id === saved.id ? saved : list) : [...lists, saved];
  return { id: saved.id, local: commit(data, { ...data.local, taskLists, tasks }) };
}

function today() {
  const now = new Date();
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

// Thẻ chỉ có một ngày "Hạn chót", lưu ở cả `due` (cho lịch) lẫn `project.deadline`. Bên nào vừa đổi thì bên kia theo.
function cardDate(task, deadline, previous) {
  const due = task.due || null, both = (day) => ({ due: day, deadline: day });
  if (!previous) return both(due || deadline || today());
  if (due !== (previous.due || null)) return both(due);
  if (deadline !== (previous.project?.deadline || null)) return both(deadline);
  // Không đổi ngày: thẻ cũ có hai ngày khác nhau được giữ nguyên cho đến khi người dùng sửa ngày.
  return { due: due || deadline, deadline: deadline || due };
}

// Vừa đánh dấu xong thì ghi hôm nay, đã xong sẵn thì giữ ngày cũ, bỏ đánh dấu thì xoá.
const doneDay = (previous, done) => (!done ? '' : previous.done ? dayText(previous.project?.doneAt) : today());
function stampDone(card, done, changes) {
  const { doneAt, ...project } = card.project || {};
  const next = doneDay(card, done);
  return { ...project, ...changes, ...(next ? { doneAt: next } : {}) };
}

const CHECKLIST_LIMIT = 12, CHECKLIST_ITEM_LIMIT = 250, CHECKLIST_SESSION_LIMIT = 40, DEFAULT_CHECKLIST = 'Việc cần làm';
function cleanChecklistSession(session) {
  if (!ProjectStats.isCalendarDay(session?.day)) return null;
  const time = ProjectStats.isTime(session.time) ? session.time : null;
  const endTime = time && ProjectStats.isTime(session.endTime) && session.endTime > time ? session.endTime : null;
  const endDay = !time && ProjectStats.isCalendarDay(session.endDay) && session.endDay > session.day ? session.endDay : null;
  return { day: session.day, ...(time ? { time } : {}), ...(endTime ? { endTime } : {}), ...(endDay ? { endDay } : {}) };
}

function cleanChecklistSessions(source) {
  const ids = new Set();
  return source.slice(0, CHECKLIST_SESSION_LIMIT).flatMap((session) => {
    const value = cleanChecklistSession(session);
    if (!value) return [];
    const id = typeof session.id === 'string' && /^[\w-]{1,64}$/.test(session.id) && !ids.has(session.id) ? session.id : randomUUID();
    ids.add(id);
    return [{ id, ...value }];
  });
}

// Mục việc: ngày bắt đầu, hạn chót (`date`) và ngày đánh dấu xong chỉ lưu khi có.
function checklistItem(item, ids) {
  const start = dayText(item?.start), date = dayText(item?.date), doneAt = item?.done ? dayText(item.doneAt) : '';
  const time = (start || date) && ProjectStats.isTime(item?.time) ? item.time : null;
  const endTime = time && ProjectStats.isTime(item.endTime) && item.endTime > time ? item.endTime : null;
  const sessions = Array.isArray(item?.sessions) ? cleanChecklistSessions(item.sessions) : null;
  const id = typeof item?.id === 'string' && /^[\w-]{1,64}$/.test(item.id) && !ids.has(item.id) ? item.id : randomUUID();
  ids.add(id);
  return { id, text: text(item?.text, 300), done: !!item?.done, ...(start ? { start } : {}), ...(date ? { date } : {}),
    ...(doneAt ? { doneAt } : {}), ...(sessions ? { sessions } : { ...(time ? { time } : {}), ...(endTime ? { endTime } : {}) }) };
}
// Thẻ cũ chỉ có một danh sách phẳng `checklist`: chuyển thành một danh sách tên "Việc cần làm". Khoá cũ không được giữ lại.
function cardChecklists(meta) {
  const source = Array.isArray(meta.checklists) ? meta.checklists
    : Array.isArray(meta.checklist) && meta.checklist.length ? [{ id: 'legacy', title: DEFAULT_CHECKLIST, items: meta.checklist }] : [];
  const used = new Set(), itemIds = new Set();
  return source.slice(0, CHECKLIST_LIMIT).map((entry) => {
    const id = typeof entry?.id === 'string' && /^[\w-]{1,64}$/.test(entry.id) && !used.has(entry.id) ? entry.id : randomUUID();
    used.add(id);
    const items = Array.isArray(entry?.items) ? entry.items.slice(0, CHECKLIST_ITEM_LIMIT)
      .map((item) => checklistItem(item, itemIds)).filter((item) => item.text) : [];
    return { id, title: text(entry?.title, 100) || DEFAULT_CHECKLIST, items };
  });
}

function taskProject(local, task, previous, { unscheduled = false } = {}) {
  const board = local.taskLists.find((list) => list.id === task.listId)?.project;
  if (!board) { delete task.project; return; }
  const meta = task.project || previous?.project || {};
  const checklists = cardChecklists(meta);
  const items = checklists.flatMap((list) => list.items);
  if (items.length) task.done = items.every((item) => item.done);
  const previousColumn = previous?.listId === task.listId ? previous.project?.columnId : null;
  let column = board.columns.find((item) => item.id === meta.columnId);
  const free = freeDone(board);
  const toggled = previous && previousColumn === column?.id && !!task.done !== !!previous.done;
  if (!column || (!free && (toggled || (items.length && !!column.done !== !!task.done)))) {
    column = board.columns.find((item) => !!item.done === !!task.done) || board.columns[0];
  } else if (free && toggled) {
    // Bảng kiểu Trello đổi cột khi bấm đánh dấu, còn kéo thẻ vẫn giữ trạng thái.
    const completedColumn = board.columns.find((item) =>
      ['hoàn thành', 'đã hoàn thành', 'done', 'completed'].includes(item.name.trim().toLowerCase()));
    if (completedColumn && task.done) column = completedColumn;
    else if (completedColumn === column) column = board.columns.find((item) => item !== completedColumn) || column;
  }
  const needsRank = previousColumn !== column.id || !Number.isFinite(previous?.project?.position);
  const position = needsRank ? rank(columnCards(local, task.listId, column.id).at(-1) || {}) + 1024 : rank(previous);
  const deadline = dayText(meta.deadline);
  const date = unscheduled ? { due: null, deadline: null } : cardDate(task, deadline, previous);
  task.due = date.due;
  if (!task.due) { task.time = null; task.durationMinutes = null; }
  const start = dayText(meta.start);
  const cover = hexColor(meta.cover) || imageData(meta.cover, COVER_LIMIT);
  // Nhận xét có định dạng lưu thêm cây `rich`; `text` là bản chữ thường cho nơi không hiện được định dạng.
  const comments = Array.isArray(meta.comments) ? meta.comments.slice(-60).map((comment) => {
    const rich = RichText.clean(comment?.rich);
    return {
      text: rich ? RichText.plain(rich).slice(0, 2000) : text(comment?.text, 1000),
      ...(rich ? { rich } : {}), at: typeof comment?.at === 'string' ? comment.at.slice(0, 30) : '',
    };
  }).filter((comment) => comment.text) : [];
  const labels = Array.isArray(meta.labels) ? meta.labels.slice(0, 12).map((label) => ({
    name: text(label?.name, 40), color: /^#[0-9a-f]{6}$/i.test(label?.color) ? label.color : '#4285f4',
  })).filter((label) => label.name) : [];
  const links = Array.isArray(meta.links) ? meta.links.slice(0, 20).map((link) => ({
    url: httpsLink(link?.url),
  })).filter((link) => link.url) : [];
  // Tệp đính kèm chỉ là tên hoặc đường dẫn, không chép nội dung. "Copy as path" của Windows bọc dấu nháy: bỏ đi.
  const files = (Array.isArray(meta.files) ? meta.files.slice(0, 20) : [])
    .map((file) => ({ path: text(typeof file?.path === 'string' ? file.path.replace(/[\u0000-\u001f]/g, '').trim().replace(/^"(.*)"$/, '$1') : '', 600) }))
    .filter((file) => file.path);
  task.project = { columnId: column.id, position, deadline: date.deadline, assignee: text(meta.assignee, 400), checklists, labels, links, archived: !!meta.archived,
    ...(files.length ? { files } : {}), ...(meta.showOnCalendar === true ? { showOnCalendar: true } : {}), ...(start ? { start } : {}), ...(cover ? { cover } : {}), ...(comments.length ? { comments } : {}) };
  task.done = free ? !!task.done : !!column.done;
  // Ngày hoàn thành để tính số ngày đã làm. Thẻ xong từ trước khi có mục này thì để trống.
  const doneAt = previous ? doneDay(previous, task.done) : task.done ? dayText(meta.doneAt) || today() : '';
  if (doneAt) task.project.doneAt = doneAt;
  // Thẻ quá nặng không đồng bộ được: báo ngay để người dùng bớt ảnh, thay vì để thẻ chỉ nằm trên một máy.
  if (JSON.stringify(task).length > CARD_LIMIT) throw new Error('Thẻ quá nặng để lưu và đồng bộ. Hãy xoá bớt ảnh hoặc nhận xét cũ.');
}

function setChecklistDone({ taskId, ref, done }) {
  if (typeof done !== 'boolean') throw new Error('Trạng thái việc con không hợp lệ.');
  return updateChecklistItem(taskId, ref, (item) => {
    const next = { ...item, done };
    if (done && !item.done) next.doneAt = today();
    if (!done) delete next.doneAt;
    return next;
  });
}

function setChecklistSession({ taskId, ref, sessionId, value, remove = false, before }) {
  const session = remove ? null : cleanChecklistSession(value);
  if (!remove && (!session || !ProjectStats.isTime(session.time) ||
      (value.endTime && !session.endTime))) throw new Error('Hãy chọn ngày, giờ bắt đầu và giờ kết thúc hợp lệ.');
  return updateChecklistItem(taskId, ref, (item) => {
    const stored = Array.isArray(item.sessions);
    const { time, endTime, ...next } = item;
    const legacy = stored ? null : ProjectStats.checklistSchedule(item);
    const sessions = stored ? item.sessions.slice() : legacy?.time ? [{ id: 'primary', day: legacy.first, time: legacy.time, endTime: legacy.endTime }] : [];
    if (sessionId) {
      const index = sessions.findIndex((entry) => entry.id === sessionId);
      const current = ProjectStats.checklistSessionSchedule(sessions[index]);
      if (index < 0 || !matchesChecklistSchedule(current, before)) throw new Error('Khung giờ đã thay đổi. Hãy mở lại rồi thử.');
      if (remove) sessions.splice(index, 1);
      else sessions[index] = { id: sessions[index].id, ...session };
    } else {
      if (remove || sessions.length >= CHECKLIST_SESSION_LIMIT) throw new Error('Mỗi việc con lưu tối đa ' + CHECKLIST_SESSION_LIMIT + ' khung giờ.');
      sessions.push({ id: randomUUID(), ...session });
    }
    next.sessions = sessions.map((entry) => !stored && entry.id === 'primary' ? { ...entry, id: randomUUID() } : entry);
    return next;
  });
}

function matchesChecklistSchedule(schedule, before) {
  return !!(schedule && before && ['first', 'last', 'time', 'endTime'].every((key) => schedule[key] === before[key]));
}

function setChecklistSchedule({ taskId, ref, sessionId, shiftDays = 0, before, time, endTime, dateEdge, copy = false }) {
  const keepTime = time === undefined && endTime === undefined;
  if (!Number.isInteger(shiftDays) || Math.abs(shiftDays) > 3660 || (dateEdge && (shiftDays || !keepTime || copy)) ||
      (!keepTime && time !== null && (!ProjectStats.isTime(time) || !ProjectStats.isTime(endTime) || endTime <= time))) {
    throw new Error('Ngày giờ việc con không hợp lệ.');
  }
  return updateChecklistItem(taskId, ref, (item) => {
    const sessions = Array.isArray(item.sessions) ? item.sessions : null;
    const session = sessionId && sessions?.find((entry) => entry.id === sessionId);
    const schedule = sessions || sessionId ? ProjectStats.checklistSessionSchedule(session) : ProjectStats.checklistSchedule(item);
    if (!matchesChecklistSchedule(schedule, before)) throw new Error('Lịch của việc con đã thay đổi. Hãy thử lại.');
    const range = dateEdge ? ProjectStats.resizeChecklistRange(schedule, dateEdge.edge, dateEdge.day) : {
      first: ProjectStats.plusDays(schedule.first, shiftDays), last: ProjectStats.plusDays(schedule.last, shiftDays)
    };
    if (!range || Math.abs(ProjectStats.daysBetween(schedule.first, range.first)) > 3660 ||
        Math.abs(ProjectStats.daysBetween(schedule.last, range.last)) > 3660) throw new Error('Ngày của việc con không hợp lệ.');
    const clock = keepTime ? { time: schedule.time, endTime: schedule.endTime } : { time, endTime };
    if (copy) return { text: item.text, done: false, start: range.first, date: clock.time ? range.first : range.last, ...clock };
    if (session) {
      const moved = { id: session.id, ...cleanChecklistSession({ day: range.first, endDay: range.last, ...clock }) };
      return { ...item, sessions: sessions.map((entry) => entry === session ? moved : entry) };
    }
    if (dateEdge) return { ...item, start: range.first, date: range.last };
    const { start, date, ...next } = item;
    if (dayText(start)) next.start = ProjectStats.plusDays(start, shiftDays);
    if (dayText(date)) next.date = ProjectStats.plusDays(date, shiftDays);
    if (!keepTime) { next.time = time; next.endTime = endTime; }
    return next;
  }, { copy });
}
function updateChecklistItem(taskId, ref, change, { copy = false } = {}) {
  if (!ref || typeof ref.listId !== 'string') throw new Error('Mục việc không hợp lệ.');
  const data = store.load(), local = data.local;
  const index = local.tasks.findIndex((task) => task.accountId === 'local' && task.id === taskId);
  const card = local.tasks[index];
  const owner = card && local.taskLists.find((list) => list.id === card.listId);
  if (!owner?.project || owner.project.archived || card.project?.archived) throw new Error('Không tìm thấy thẻ dự án đang hoạt động.');
  const checklists = ProjectStats.checklists(card).map((entry) => ({ ...entry, items: entry.items.slice() }));
  const list = checklists.find((entry) => entry.id === ref.listId);
  const at = ref.id ? list?.items.findIndex((item) => item?.id === ref.id) : ref.index;
  const item = Number.isInteger(at) && list?.items[at];
  if (!item || (!ref.id && (item.id || ProjectStats.checklistRef(list, item, at).signature !== ref.signature))) {
    throw new Error('Việc con đã thay đổi. Hãy tải lại rồi thử lại.');
  }
  if (copy && list.items.length >= CHECKLIST_ITEM_LIMIT) throw new Error('Danh sách đã đạt giới hạn số việc con.');
  const next = change(item);
  if (copy) list.items.splice(at + 1, 0, next);
  else list.items[at] = next;
  const updated = { ...card, project: { ...card.project, checklists } };
  taskProject(local, updated, card);
  const tasks = local.tasks.slice();
  tasks[index] = updated;
  commit(data, { ...local, tasks });
  return updated;
}

function moveProjectCard({ id, columnId, beforeId }) {
  const data = store.load(), local = data.local;
  const card = local.tasks.find((task) => task.id === id && task.accountId === 'local');
  const project = card && local.taskLists.find((list) => list.id === card.listId)?.project;
  const column = project?.columns.find((item) => item.id === columnId);
  if (!column || project.archived || card.project?.archived || beforeId === id) throw new Error('Không thể chuyển thẻ đến cột này.');
  const lane = columnCards(local, card.listId, column.id).filter((task) => task.id !== id);
  const index = beforeId ? lane.findIndex((task) => task.id === beforeId) : lane.length;
  if (index < 0) throw new Error('Thứ tự cột đã thay đổi. Hãy thử lại.');
  const left = index ? rank(lane[index - 1]) : (lane.length ? rank(lane[0]) - 1024 : 0);
  const right = index < lane.length ? rank(lane[index]) : left + 1024;
  const middle = (left + right) / 2;
  const done = freeDone(project) ? !!card.done : !!column.done;
  if (done !== !!card.done && ProjectStats.checks(card).total) throw new Error('Hãy cập nhật trạng thái các việc con trước khi đổi trạng thái thẻ cha.');
  const moved = { ...card, done, project: stampDone(card, done, { columnId, position: middle }) };
  const replacements = new Map([[id, moved]]);
  if (!(left < middle && middle < right)) {
    lane.splice(index, 0, moved);
    lane.forEach((task, i) => replacements.set(task.id, { ...task, project: { ...task.project, position: (i + 1) * 1024 } }));
  }
  return commit(data, { ...local, tasks: local.tasks.map((task) => replacements.get(task.id) || task) });
}

// Xoá một cột; mọi thẻ (kể cả thẻ lưu trữ) được chuyển xuống cuối cột `moveTo`.
function deleteColumn({ id, columnId, moveTo }) {
  const data = store.load(), local = data.local;
  const list = local.taskLists.find((item) => item.id === id && item.project);
  const column = list?.project.columns.find((item) => item.id === columnId);
  if (!column || list.project.archived) throw new Error('Không tìm thấy cột cần xoá.');
  const columns = list.project.columns.filter((item) => item.id !== columnId);
  const kind = (item) => !!item.done;
  if (!columns.some((item) => kind(item) === kind(column))) {
    throw new Error(column.done ? 'Dự án cần còn ít nhất một cột hoàn thành.' : 'Dự án cần còn ít nhất một cột chưa hoàn thành.');
  }
  const cards = columnCards(local, id, columnId);
  const target = columns.find((item) => item.id === moveTo);
  if (cards.length && !target) throw new Error('Hãy chọn cột nhận các thẻ.');
  const replacements = new Map();
  let position = target ? rank(columnCards(local, id, target.id).at(-1) || {}) : 0;
  for (const card of cards) {
    position += 1024;
    const done = freeDone(list.project) ? !!card.done : !!target.done;
    if (done !== !!card.done && ProjectStats.checks(card).total) throw new Error('Chọn cột có cùng trạng thái cho thẻ chứa việc con.');
    replacements.set(card.id, { ...card, done, project: stampDone(card, done, { columnId: target.id, position }) });
  }
  store.backupLocal('delete');
  const taskLists = local.taskLists.map((item) => (item.id === id ? { ...item, project: { ...item.project, columns } } : item));
  return commit(data, { ...local, taskLists, tasks: local.tasks.map((task) => replacements.get(task.id) || task) });
}

module.exports = { saveProject, declareFolder, removeFolder, renameFolder, taskProject, setChecklistDone, setChecklistSchedule, setChecklistSession, moveProjectCard, deleteColumn };
