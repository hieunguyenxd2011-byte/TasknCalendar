// Thay cho tiến trình chính của Electron: trả lời các lệnh của giao diện ngay trong trình duyệt.
const store = require('./store');
const P = require('../src/providers');
const evsvc = require('../src/eventsvc');
const manage = require('../src/manage');
const projectsvc = require('../src/projectsvc');
const backup = require('../src/backup');
const { createHandlers, importQuestion, applyImport } = require('../src/handlers');
const { createCloudSync } = require('../src/cloud-sync');

const EXPORT_NAME = 'lich-cong-viec-sao-luu.json';
const desktopOnly = (what) => () => { throw new Error(what + ' chỉ có trên bản Windows.'); };

// platform: openExternal(url), focus(), download(tên, nội dung), chooseImport(bản lưu, đọc) → nội dung | null,
// ask({ message, detail, buttons }) → số thứ tự nút.
function createBackend({ storage, platform, version, defaults, send, lock = async () => {} }) {
  let listener = () => {};
  const cloud = createCloudSync({ store, send, notify: () => listener(structuredClone(store.load().local)) });
  store.watchCloudSave(cloud.schedule);
  const ready = Promise.resolve().then(lock).then(() => store.open(storage, defaults));
  ready.catch(() => {}); // lỗi được báo qua từng lệnh gọi
  const syncStatus = () => ({ folder: '', lastSync: null, message: '' });
  const handlers = {
    ...createHandlers({ store, evsvc, manage, projectsvc, P, cloud, openExternal: platform.openExternal }),
    'window:show': () => platform.focus(),
    'account:add': desktopOnly('Kết nối tài khoản'),
    'account:remove': () => [],
    'local-sync:status': syncStatus,
    'local-sync:run': () => { void cloud.run(); return syncStatus(); },
    'local-sync:connect': desktopOnly('Đồng bộ qua thư mục'),
    'local-sync:disconnect': syncStatus,
    'app-profile:open-folder': desktopOnly('Mở thư mục OneDrive đã đồng bộ'),
    // Web và iPad nhận trạng thái qua đồng bộ, không đọc được thư mục trên máy.
    'app-profile:read-status': () => ({ states: {} }),
    'app-release:status': async () => {
      try {
        const response = await (send || fetch)('/release-info.json', { cache: 'no-store', signal: AbortSignal.timeout(8000) });
        return { cloud: response.ok ? await response.json() : null };
      } catch { return { cloud: null }; }
    },
    'update:info': () => ({ version, bundled: version, folder: '', enabled: false, localSource: null }),
    'update:check': () => ({ ok: true, msg: 'Bản web được cập nhật khi tải lại trang.' }),
    'update:pick': () => null,
    'shortcut:icon': () => null,
    'shortcut:desktop:list': () => [],
    'shortcut:desktop:remove': () => [],
    'shortcut:desktop:add': desktopOnly('Thêm ứng dụng trên máy'),
    'shortcut:desktop:open': desktopOnly('Mở ứng dụng trên máy'),
    'mail:status': () => ({ accounts: [], items: [], options: {}, lastCheck: null, message: '' }),
    ...Object.fromEntries(['mail:connect', 'mail:check', 'mail:disable', 'mail:options', 'mail:read', 'mail:desktop-accounts', 'mail:desktop-connect', 'mail:folders', 'mail:set-folders', 'mail:show-outlook']
      .map((channel) => [channel, desktopOnly('Đọc thư Outlook')])),
    ...Object.fromEntries(['kb:info', 'kb:add-folder', 'kb:remove-folder', 'kb:create-shelves', 'kb:scan', 'kb:stop', 'kb:search', 'kb:page', 'kb:list', 'kb:open', 'kb:reveal', 'kb:rename', 'kb:standard', 'kb:browse', 'kb:open-folder', 'kb:match', 'kb:annotate', 'kb:bind', 'kb:unbind']
      .map((channel) => [channel, desktopOnly('Kho tri thức')])),
    ...Object.fromEntries(['file:pick', 'file:open', 'file:reveal'].map((channel) => [channel, desktopOnly('Mở tệp trên máy')])),
    'export:save': () => {
      platform.download(EXPORT_NAME, JSON.stringify(store.load().local, null, 2));
      return EXPORT_NAME;
    },
    'import:open': async () => {
      const text = await platform.chooseImport(store.listBackups(), store.readBackup);
      if (text === null) return false;
      const incoming = backup.read(text);
      const response = await platform.ask(importQuestion(store.load(), incoming));
      return applyImport(store, incoming, response);
    },
  };

  // Dữ liệu qua lại là bản sao, giống IPC: giao diện sửa kết quả không làm đổi kho dữ liệu.
  async function invoke(channel, ...args) {
    if (!Object.hasOwn(handlers, channel)) throw new Error('Kênh không hợp lệ: ' + channel);
    const input = structuredClone(args);
    // Mở liên kết phải chạy ngay trong thao tác bấm, nếu không trình duyệt sẽ chặn.
    if (channel === 'open:external') return handlers[channel](...input);
    await ready;
    let result;
    try { result = await handlers[channel](...input); }
    catch (error) { await store.flush(); throw error; }
    await store.flush();
    return structuredClone(result);
  }

  const onLocalSync = (callback) => { listener = callback; };
  return { ready, invoke, onLocalSync, cloud, channels: Object.keys(handlers), recovery: store.recovery };
}

module.exports = { createBackend };
