// Bản ghi đồng bộ, dùng chung cho đồng bộ thư mục, đồng bộ máy chủ và chính máy chủ.
// Mỗi mục dữ liệu là một bản ghi { collection, id, value, clock, author }; value = null là đã xoá.
const { validProfile } = require('./app-profiles');
const { validKnowledgeFolder } = require('./knowledge-folders');
const collections = ['calendars', 'events', 'taskLists', 'tasks', 'appProfiles', 'knowledgeFolders'];
const deviceId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const keyOf = (row) => row.collection + '|' + row.id;

function index(records) {
  return new Map(records.map((row) => [keyOf(row), row]));
}

function snapshot(local) {
  const values = new Map();
  for (const collection of collections) {
    for (const value of local[collection] || []) {
      const entry = { collection, id: value.id, value };
      if (!validRecord({ ...entry, author: null, clock: 0 })) throw new Error('Dữ liệu cục bộ có mục không hợp lệ để đồng bộ.');
      const key = keyOf(entry);
      if (values.has(key)) throw new Error('Dữ liệu cục bộ có mục trùng mã.');
      values.set(key, entry);
    }
  }
  return values;
}

function validRecord(row) {
  if (!row || !collections.includes(row.collection) || typeof row.id !== 'string' || !row.id ||
      !Number.isSafeInteger(row.clock) || row.clock < 0 || row.clock >= Number.MAX_SAFE_INTEGER - 1000 ||
      (row.clock === 0 ? row.author !== null : typeof row.author !== 'string' || !deviceId.test(row.author))) return false;
  const item = row.value;
  if (item === null) return true;
  if (!item || typeof item !== 'object' || item.id !== row.id) return false;
  if (row.collection === 'appProfiles') return validProfile(item);
  if (row.collection === 'knowledgeFolders') return validKnowledgeFolder(item);
  if (row.collection === 'calendars' || row.collection === 'taskLists') return typeof item.name === 'string';
  if (item.accountId !== 'local' || typeof item.title !== 'string') return false;
  if (row.collection === 'tasks') return typeof item.listId === 'string' && (item.due == null || typeof item.due === 'string');
  return typeof item.calId === 'string' && typeof item.start === 'string' && typeof item.end === 'string';
}

// Ghi nhận những gì đã đổi trong dữ liệu cục bộ thành bản ghi mới của thiết bị này.
function capture(sync, local) {
  if (!sync) return sync;
  const current = snapshot(local);
  const records = index(sync.records);
  const updates = [];
  for (const [key, entry] of current) {
    if (JSON.stringify(records.get(key)?.value) !== JSON.stringify(entry.value)) updates.push(entry);
  }
  for (const [key, row] of records) {
    if (row.value !== null && !current.has(key)) updates.push({ collection: row.collection, id: row.id, value: null });
  }
  if (!updates.length) return sync;
  const clock = sync.clock + 1;
  for (const entry of updates) records.set(keyOf(entry), { ...entry, value: structuredClone(entry.value), author: sync.device, clock });
  return { ...sync, clock, records: [...records.values()] };
}

// Bản có đồng hồ lớn hơn thắng; bằng nhau thì xét mã thiết bị.
function merge(sync, incoming) {
  const records = index(sync.records);
  let clock = sync.clock;
  let changed = false;
  for (const row of incoming) {
    const key = keyOf(row), prev = records.get(key);
    // A seed never supersedes an edited record. Ties converge on all machines.
    const preferSeed = row.clock === 0 && prev?.clock === 0 &&
      JSON.stringify(row.value) > JSON.stringify(prev.value);
    if (!prev || row.clock > prev.clock || (row.clock === prev.clock && row.author > prev.author) || preferSeed) {
      records.set(key, row);
      changed = true;
    }
    clock = Math.max(clock, row.clock);
  }
  return changed ? { ...sync, clock, records: [...records.values()] } : sync;
}

function toLocal(records) {
  const local = Object.fromEntries(collections.map((collection) => [collection, []]));
  for (const { collection, value } of records) {
    if (value !== null) local[collection].push(structuredClone(value));
  }
  return local;
}

module.exports = { collections, deviceId, keyOf, index, snapshot, validRecord, capture, merge, toLocal };
