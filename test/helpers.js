// Nạp mã tiến trình chính với Electron giả lập; mọi tệp được ghi vào thư mục tạm.
const fs = require('node:fs');
const Module = require('node:module');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const state = { userData: '', handlers: {}, open: { canceled: true }, answer: 2, prompts: [] };
const electron = {
  app: {
    getPath: () => state.userData, requestSingleInstanceLock: () => true, setAppUserModelId() {},
    quit() {}, on() {}, once() {}, whenReady: () => new Promise(() => {}), getVersion: () => '1.2.0', isPackaged: false,
  },
  safeStorage: { isEncryptionAvailable: () => false },
  ipcMain: { handle: (name, handler) => { state.handlers[name] = handler; } },
  dialog: {
    showOpenDialog: async () => state.open,
    showMessageBox: async (_, options) => { state.prompts.push(options); return { response: state.answer }; },
  },
  shell: {}, BrowserWindow: {}, Menu: {}, nativeImage: {},
};
const load = Module._load;
Module._load = function (request, ...rest) {
  return request === 'electron' ? electron : load.call(this, request, ...rest);
};

// Mỗi lần gọi giả lập một lần mở ứng dụng mới với thư mục dữ liệu riêng.
function profile(t) {
  state.userData = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-test-'));
  const dir = state.userData;
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  restart();
  Object.assign(state, { open: { canceled: true }, answer: 2, prompts: [] });
  return {
    dir,
    file: (name) => path.join(dir, name),
    files: () => fs.readdirSync(dir).sort(),
    json: (name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')),
  };
}
function restart() {
  for (const key of Object.keys(require.cache)) {
    if (key.startsWith(root) && !key.startsWith(__dirname)) delete require.cache[key];
  }
}
const source = (name) => require(path.join(root, name));
const event = (id, extra = {}) => ({
  id, accountId: 'local', calId: 'local', title: 'Sự kiện ' + id,
  start: '2026-12-07T02:00:00.000Z', end: '2026-12-07T03:00:00.000Z', ...extra,
});

module.exports = { electron, state, profile, restart, source, event };
