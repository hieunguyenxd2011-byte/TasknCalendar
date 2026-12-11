// Hoàn tác (Ctrl+Z) cho dữ liệu cục bộ: ghi lại từng mục đã đổi sau mỗi lệnh ghi của giao diện.
// Lịch sử chỉ nằm trong bộ nhớ, mất khi đóng ứng dụng.
const { collections: COLLECTIONS } = require('./records');
const CHANNELS = [
  'app-profile:save', 'app-profile:delete', 'app-release:save', 'app-release:delete', 'app-journal:save', 'app-journal:delete',
  'event:save', 'event:delete', 'event:restore', 'item:convert', 'task:save', 'task:delete',
  'cal:add', 'cal:update', 'cal:subscribe', 'cal:delete', 'list:save', 'list:delete',
  'project:save', 'project:move', 'project:checklist-done', 'project:checklist-schedule', 'project:checklist-session', 'project:delete-column', 'project:rename-folder', 'project:declare-folder', 'project:remove-folder',
];

// So sánh không phụ thuộc thứ tự khoá, vì đồng bộ có thể dựng lại đối tượng.
const encode = (value) => JSON.stringify(value, (_, item) => (item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item));

function snapshot(local) {
  const items = new Map();
  for (const collection of COLLECTIONS) {
    (local[collection] || []).forEach((value, index) => items.set(collection + '|' + value.id, { collection, id: value.id, index, json: encode(value) }));
  }
  return items;
}

function diff(before, after) {
  const changes = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(key), next = after.get(key);
    if (old?.json === next?.json) continue;
    const { collection, id, index } = old || next;
    changes.push({ key, collection, id, index, before: old?.json ?? null, after: next?.json ?? null });
  }
  return changes;
}

// Tên thao tác để báo cho người dùng biết vừa hoàn tác việc gì.
function describe(changes) {
  const main = changes.find((change) => change.collection === 'tasks' || change.collection === 'events') || changes[0];
  const value = JSON.parse(main.before ?? main.after);
  const verb = main.before === null ? 'thêm' : main.after === null ? 'xoá' : 'sửa';
  return `${verb} “${value.title || value.name || 'mục'}”`;
}

// Không bỏ lịch, danh sách vừa thêm nếu đã có mục khác được đặt vào đó.
function stillUsed(local, changes) {
  const removed = new Set(changes.filter((change) => change.before === null).map((change) => change.key));
  const kept = (collection) => local[collection].filter((item) => !removed.has(collection + '|' + item.id));
  return changes.some((change) => change.before === null && (
    (change.collection === 'calendars' && kept('events').some((event) => event.calId === change.id)) ||
    (change.collection === 'taskLists' && (kept('tasks').some((task) => task.listId === change.id) || kept('events').some((event) => event.projectId === change.id) || (local.appProfiles || []).some((app) => app.projectId === change.id)))
  ));
}

function createHistory(store, limit = 50) {
  const stack = [];
  const push = (entry) => { stack.push(entry); if (stack.length > limit) stack.shift(); };

  function record(handler) {
    return (...args) => {
      // Mục của tài khoản Google/Outlook nằm trên máy chủ của họ: chỉ đánh dấu để Ctrl+Z không lùi nhầm thao tác cũ hơn.
      const account = args[0]?.accountId;
      const remote = typeof account === 'string' && account !== 'local';
      const before = remote ? null : snapshot(store.load().local);
      const done = (result) => {
        if (remote) push({ remote: true });
        else {
          const changes = diff(before, snapshot(store.load().local));
          if (changes.length) push({ changes });
        }
        return result;
      };
      const result = handler(...args);
      return typeof result?.then === 'function' ? result.then(done) : done(result);
    };
  }

  function undo() {
    const entry = stack.pop();
    if (!entry) return { status: 'empty' };
    if (entry.remote) return { status: 'remote' };
    const data = store.load(), previous = data.local, current = snapshot(previous);
    // Mục đã đổi tiếp (đồng bộ từ máy khác, nhập dữ liệu...) thì không ghi đè.
    if (entry.changes.some((change) => (current.get(change.key)?.json ?? null) !== change.after) || stillUsed(previous, entry.changes)) {
      return { status: 'changed' };
    }
    const local = { ...previous };
    for (const collection of COLLECTIONS) {
      const changes = entry.changes.filter((change) => change.collection === collection);
      if (!changes.length) continue;
      const byId = new Map(changes.map((change) => [change.id, change]));
      const items = (previous[collection] || [])
        .filter((item) => byId.get(item.id)?.before !== null)
        .map((item) => (byId.has(item.id) ? JSON.parse(byId.get(item.id).before) : item));
      for (const change of changes.filter((c) => c.after === null).sort((a, b) => a.index - b.index)) {
        items.splice(change.index, 0, JSON.parse(change.before));
      }
      local[collection] = items;
    }
    data.local = local;
    try { store.save(); }
    catch (error) { data.local = previous; stack.push(entry); throw error; }
    return { status: 'done', label: describe(entry.changes), local };
  }

  function wrap(handlers) {
    const wrapped = { ...handlers };
    for (const channel of CHANNELS) if (wrapped[channel]) wrapped[channel] = record(wrapped[channel]);
    wrapped['history:undo'] = undo;
    return wrapped;
  }

  return { wrap };
}

module.exports = { createHistory, CHANNELS };
