const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('node:crypto');
const { capture } = require('./records');
const { track } = require('./cloud-sync');
const { DEFAULT, parseData, normalize } = require('./data');

const DATA = 'data.json';
const PREVIOUS = 'data.json.bak';
const file = (n) => path.join(app.getPath('userData'), n);
function writeAtomic(n, content) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  const tmp = file(n) + '.tmp';
  fs.writeFileSync(tmp, content, { flush: true });
  fs.renameSync(tmp, file(n));
}
// Giữ bản trước đó để khôi phục khi data.json bị hỏng.
function writeData(value) {
  const content = JSON.stringify(value);
  try { fs.copyFileSync(file(DATA), file(PREVIOUS)); }
  catch (error) { if (error.code !== 'ENOENT') console.warn('[store] Không lưu được bản dự phòng:', error.message); }
  writeAtomic(DATA, content);
}

// null = chưa có tệp. Lỗi đọc khác được ném ra để tệp đang bị khoá không bị coi là rỗng.
function readText(n) {
  try { return fs.readFileSync(file(n), 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
let recovery = null;
function openData() {
  const text = readText(DATA);
  const current = parseData(text);
  if (current) return current;
  const backupText = readText(PREVIOUS);
  if (text === null && backupText === null) return DEFAULT();
  const previous = parseData(backupText);
  // Chép tệp hỏng sang tên khác trước khi ghi bất cứ thứ gì.
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const damaged = [];
  for (const [name, broken] of [[DATA, text !== null], [PREVIOUS, backupText !== null && !previous]]) {
    if (!broken) continue;
    const kept = file(`${name.replace(/\./g, '-')}-hong-${stamp}.json`);
    fs.copyFileSync(file(name), kept, fs.constants.COPYFILE_EXCL);
    damaged.push(kept);
  }
  const result = previous || DEFAULT();
  // Bản khôi phục có thể cũ hơn dữ liệu máy này đã gửi đi; mã thiết bị mới cho phép đồng bộ gộp lại tệp đó.
  if (previous?.localSync) result.localSync = { ...previous.localSync, device: randomUUID() };
  if (previous?.cloudSync) result.cloudSync = { ...previous.cloudSync, device: randomUUID(), since: 0 };
  writeAtomic(DATA, JSON.stringify(result));
  recovery = { restored: !!previous, damaged };
  return result;
}

let data = null;
let onLocalSave;
let onCloudSave;
function load() {
  if (data) return data;
  data = normalize(openData());
  return data;
}
function save() {
  const localSync = capture(data.localSync, data.local);
  const cloudSync = track(data.cloudSync, data.local);
  const folder = localSync !== data.localSync, cloud = cloudSync !== data.cloudSync;
  commit({ localSync, cloudSync });
  if (folder) onLocalSave?.();
  if (cloud) onCloudSave?.();
}
function watchLocalSave(listener) { onLocalSave = listener; }
function watchCloudSave(listener) { onCloudSave = listener; }
// Ghi xuống đĩa trước, chỉ đổi dữ liệu trong bộ nhớ khi ghi xong.
function commit(patch) {
  writeData({ ...data, ...patch });
  Object.assign(data, patch);
}
const commitLocalSync = (local, localSync) => commit({ local, localSync });
const commitCloud = (local, cloudSync) => commit({ local, cloudSync });
function backupLocal(reason = 'sync') {
  const name = `local-before-${reason}-${randomUUID()}.json`;
  writeAtomic(name, JSON.stringify(load().local));
  return file(name);
}

// Token lưu mã hoá bằng DPAPI của Windows (safeStorage)
let tokens = null;
function loadTokens() {
  if (tokens) return tokens;
  try {
    const buf = fs.readFileSync(file('tokens.bin'));
    const txt = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
    tokens = JSON.parse(txt);
  } catch { tokens = {}; }
  return tokens;
}
function saveTokens() {
  const txt = JSON.stringify(tokens);
  writeAtomic('tokens.bin', safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8'));
}
const getToken = (id) => loadTokens()[id];
function setToken(id, t) { loadTokens()[id] = t; saveTokens(); }
function delToken(id) { delete loadTokens()[id]; saveTokens(); }

module.exports = { load, save, commitLocalSync, commitCloud, backupLocal, watchLocalSave, watchCloudSave, getToken, setToken, delToken, recovery: () => recovery };
