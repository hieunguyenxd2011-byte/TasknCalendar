// Kho dữ liệu của bản web, cùng cách dùng với src/store.js: giữ trong bộ nhớ, ghi xuống IndexedDB.
// `storage` cần get(khoá) → Promise<chuỗi|null> và write({khoá: chuỗi|null}) → Promise (ghi trọn gói).
const { randomUUID } = require('node:crypto');
const { DEFAULT, parseData, normalize } = require('../src/data');
const { track } = require('../src/cloud-sync');

const DATA = 'data';
const PREVIOUS = 'previous';
const BACKUPS = 'backups';
const TOKENS = 'tokens'; // mã truy cập máy chủ đồng bộ, không nằm trong dữ liệu xuất ra
const KEEP_BACKUPS = 10;

let storage = null;
let data = null;
let saved = null; // nội dung đã ghi thành công gần nhất
let backups = [];
let tokens = {};
let onCloudSave;
let recovery = null;
let queue = Promise.resolve();
let failure = null;

// defaults: cài đặt ban đầu riêng cho thiết bị, chỉ dùng khi chưa có dữ liệu.
async function open(adapter, defaults) {
  storage = adapter;
  recovery = null;
  failure = null;
  // Lỗi đọc được ném ra để dữ liệu đang có không bị coi là rỗng rồi bị ghi đè.
  const [text, previousText, list, secrets] = await Promise.all([DATA, PREVIOUS, BACKUPS, TOKENS].map((key) => storage.get(key)));
  backups = list ? JSON.parse(list) : [];
  tokens = secrets ? JSON.parse(secrets) : {};
  let value = parseData(text);
  saved = value ? text : null;
  if (!value && (text !== null || previousText !== null)) {
    const previous = parseData(previousText);
    // Giữ nội dung hỏng trước khi ghi bất cứ thứ gì.
    if (text !== null) await storage.write({ ['damaged:' + new Date().toISOString()]: text });
    value = previous || DEFAULT();
    // Bản khôi phục có thể cũ hơn máy chủ: tải lại từ đầu với mã tác giả mới.
    if (value.cloudSync) value.cloudSync = { ...value.cloudSync, device: randomUUID(), since: 0 };
    saved = JSON.stringify(value);
    await storage.write({ [DATA]: saved });
    recovery = { restored: !!previous };
  }
  data = normalize(value || DEFAULT());
  if (!value) Object.assign(data.settings, defaults);
}

function load() {
  if (!data) throw new Error('Dữ liệu chưa được mở.');
  return data;
}

// Các lần ghi nối đuôi nhau; sau một lần lỗi, những lần đang chờ bị bỏ để không ghi trạng thái dở dang.
function enqueue(write) {
  queue = queue.then(() => (failure ? undefined : write())).catch((error) => { failure = error; });
}

function write() {
  const text = JSON.stringify(load());
  enqueue(async () => {
    await storage.write(saved === null ? { [DATA]: text } : { [DATA]: text, [PREVIOUS]: saved });
    saved = text;
  });
}

function save() {
  const before = load().cloudSync;
  const cloudSync = track(before, data.local);
  if (cloudSync) data.cloudSync = cloudSync;
  write();
  if (cloudSync !== before) onCloudSave?.();
}

function commitCloud(local, cloudSync) {
  load();
  data.local = local;
  if (cloudSync) data.cloudSync = cloudSync; else delete data.cloudSync;
  write();
}

const getToken = (id) => tokens[id];
function writeTokens() {
  const text = JSON.stringify(tokens);
  enqueue(() => storage.write({ [TOKENS]: text }));
}
function setToken(id, token) { tokens = { ...tokens, [id]: token }; writeTokens(); }
function delToken(id) { const { [id]: removed, ...rest } = tokens; tokens = rest; writeTokens(); }
function watchCloudSave(listener) { onCloudSave = listener; }

// Chờ ghi xong. Ghi lỗi thì bộ nhớ quay về bản đã lưu và lỗi được báo cho giao diện.
async function flush() {
  await queue;
  if (!failure) return;
  const error = failure;
  failure = null;
  data = normalize(parseData(saved) || DEFAULT());
  backups = JSON.parse((await storage.get(BACKUPS)) || '[]');
  tokens = JSON.parse((await storage.get(TOKENS)) || '{}');
  throw new Error('Không lưu được dữ liệu trên trình duyệt: ' + (error?.message || error));
}

function backupLocal(reason = 'sync') {
  const name = `local-before-${reason}-${randomUUID()}.json`;
  const text = JSON.stringify(load().local);
  const next = [{ name, time: new Date().toISOString() }, ...backups];
  const dropped = next.splice(KEEP_BACKUPS);
  backups = next;
  enqueue(() => storage.write({
    ['backup:' + name]: text,
    [BACKUPS]: JSON.stringify(next),
    ...Object.fromEntries(dropped.map((item) => ['backup:' + item.name, null])),
  }));
  return name;
}

const listBackups = () => backups.slice();
const readBackup = (name) => storage.get('backup:' + name);

module.exports = { open, load, save, flush, commitCloud, watchCloudSave, getToken, setToken, delToken, backupLocal, listBackups, readBackup, recovery: () => recovery };
