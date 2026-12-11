const { app, BrowserWindow, ipcMain, shell, dialog, Menu, nativeImage, Tray } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const store = require('./src/store');
const auth = require('./src/auth');
const P = require('./src/providers');
const evsvc = require('./src/eventsvc');
const { createLocalSync } = require('./src/local-sync');
const { createShortcutIconLookup } = require('./src/shortcut-icons');
const projectsvc = require('./src/projectsvc');
const backup = require('./src/backup');
const manage = require('./src/manage');
const { createBackground } = require('./src/tray');
const { createHandlers, publicAccounts, importQuestion, applyImport } = require('./src/handlers');
const { createCloudSync } = require('./src/cloud-sync');
const { restrictPermissions } = require('./src/permissions');
const { createMail } = require('./src/mail');
const { createOutlookDesktop } = require('./src/outlook-desktop');
const { createAutoRestart } = require('./src/auto-restart');
const { createKnowledge } = require('./src/knowledge/service');
const { createAttachments } = require('./src/attachments');
const { createProfileFolderOpener, createOneDriveResolver } = require('./src/profile-folder');
const { createKnowledgeFolders } = require('./src/knowledge-folders');
const { releaseStatus, watchWindowsRelease } = require('./src/desktop-release');
const { createAppStatus } = require('./src/app-status');

if (!app.requestSingleInstanceLock()) app.quit();
const appId = 'vn.cs.lichcongviec';
app.setAppUserModelId(appId);

let win;
const pushLocal = () => {
  if (win && !win.isDestroyed()) win.webContents.send('local-sync:changed', store.load().local);
};
const localSync = createLocalSync(store, pushLocal);
const cloud = createCloudSync({ store, notify: pushLocal });
const mail = createMail({
  store, provider: P.microsoft, desktop: process.platform === 'win32' ? createOutlookDesktop() : undefined, onEvents: pushLocal,
  onChange: () => { if (win && !win.isDestroyed()) win.webContents.send('mail:changed'); },
});
store.watchLocalSave(localSync.schedule);
store.watchCloudSave(cloud.schedule);
const brandDir = path.join(__dirname, 'renderer', 'brand');
const windowsIcon = path.join(brandDir, 'taskncalendar.ico');
const background = createBackground({ app, Tray, Menu, nativeImage, store, iconPath: windowsIcon });
const autoRestart = createAutoRestart({ app, dialog, userData: app.getPath('userData'), root: __dirname, getWindow: () => win });
autoRestart.intercept();
function createWindow() {
  const resume = autoRestart.resume();
  win = new BrowserWindow({
    ...(resume && { show: false }),
    width: 1400, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#0A2127', title: 'Lịch & Công việc',
    icon: process.platform === 'win32' ? windowsIcon : path.join(brandDir, 'taskncalendar.png'),
    // backgroundThrottling: false để lời nhắc vẫn đúng giờ khi cửa sổ thu nhỏ.
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
  });
  if (process.platform === 'win32' && app.isPackaged) {
    const executable = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const packagedAsset = path.relative(process.resourcesPath, windowsIcon).startsWith('app.asar' + path.sep);
    win.setAppDetails({
      appId,
      appIconPath: packagedAsset ? executable : windowsIcon,
      relaunchCommand: '"' + executable + '"',
      relaunchDisplayName: 'TasknCalendar',
    });
  }
  Menu.setApplicationMenu(null);
  background.attach(win);
  restrictPermissions(win.webContents);
  // Vì tắt backgroundThrottling nên giao diện không tự biết mình đang ẩn; báo để dừng phần chỉ để nhìn.
  const target = win;
  const reportAwake = () => { if (!target.isDestroyed()) target.webContents.send('window:awake', target.isVisible() && !target.isMinimized()); };
  for (const name of ['show', 'hide', 'minimize', 'restore']) target.on(name, reportAwake);
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.once('did-finish-load', reportAwake);
  if (resume) autoRestart.place(win, resume);
  win.webContents.once('did-finish-load', () => { if (global.__csBootOk) global.__csBootOk(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) e.preventDefault(); });
}
app.on('second-instance', () => background.show());
ipcMain.handle('window:show', () => background.show());
const windowsReleaseSource = {
  folder: () => store.load().settings.updateFolder || (fs.existsSync(path.join(__dirname, '.taskncalendar-local-source')) ? path.join(__dirname, 'updates') : ''),
  publicKey: () => {
    const local = path.join(__dirname, 'update-pubkey.pem');
    return fs.readFileSync(fs.existsSync(local) ? local : path.join(process.resourcesPath, 'app.asar', 'update-pubkey.pem'));
  },
};
const releaseWatcher = watchWindowsRelease(windowsReleaseSource);
ipcMain.handle('app-release:status', () => releaseStatus({ ...windowsReleaseSource, folder: windowsReleaseSource.folder() }));
function reportRecovery() {
  const info = store.recovery();
  if (!info) return;
  const detail = [
    info.restored ? 'Đã khôi phục từ bản lưu gần nhất. Thay đổi cuối cùng có thể bị thiếu.'
      : 'Không có bản lưu dùng được nên ứng dụng bắt đầu với dữ liệu trống. Hãy kết nối lại tài khoản; nếu đã dùng đồng bộ máy tính, hãy chọn lại thư mục đồng bộ.',
    info.damaged.length ? 'Tệp hỏng được giữ lại tại:\n' + info.damaged.join('\n') : ''
  ].filter(Boolean).join('\n\n');
  void dialog.showMessageBox(win, { type: 'warning', title: 'Khôi phục dữ liệu', message: 'Tệp dữ liệu bị hỏng hoặc bị mất.', detail, buttons: ['Đã hiểu'] });
}
app.whenReady().then(() => {
  try { store.load(); }
  catch (error) {
    dialog.showErrorBox('Không đọc được dữ liệu', `${error.message}\n\nỨng dụng sẽ đóng để không ghi đè dữ liệu. Hãy đóng chương trình đang giữ tệp rồi mở lại.`);
    global.__csBootOk?.(); // lỗi do tệp dữ liệu, không phải do bản cập nhật
    app.quit();
    return;
  }
  createWindow(); localSync.start(); cloud.start(); mail.start(); reportRecovery();
  if (process.platform === 'win32') releaseWatcher.start();
});
app.on('will-quit', () => { localSync.stop(); cloud.stop(); mail.stop(); releaseWatcher.stop(); });
app.on('window-all-closed', () => app.quit());

const uid = () => crypto.randomUUID();
const COLORS = ['#4f8cff', '#33b679', '#f6a23a', '#e67c9a', '#9575cd', '#2bb5a3'];

let lookupShortcutIcon;
const desktopShortcuts = () => {
  const items = store.load().desktopShortcuts;
  return Array.isArray(items) ? items : [];
};
function saveDesktopShortcuts(items) {
  const data = store.load();
  const previous = data.desktopShortcuts;
  data.desktopShortcuts = items;
  try { store.save(); }
  catch (error) { data.desktopShortcuts = previous; throw error; }
  return items;
}
async function shortcutExecutable(file) {
  if (typeof file !== 'string' || !/^[a-z]:[\\/]/i.test(file) || path.extname(file).toLowerCase() !== '.exe') {
    throw new Error('Hãy chọn tệp .exe trên máy Windows.');
  }
  const resolved = await fs.promises.realpath(file);
  if (!/^[a-z]:[\\/]/i.test(resolved) || path.extname(resolved).toLowerCase() !== '.exe' || !(await fs.promises.stat(resolved)).isFile()) {
    throw new Error('Tệp ứng dụng không hợp lệ.');
  }
  return resolved;
}

const handlers = createHandlers({
  store, evsvc, manage, projectsvc, P, cloud,
  openExternal: (url) => shell.openExternal(url), onSettings: () => background.sync(),
});
for (const [channel, handler] of Object.entries(handlers)) ipcMain.handle(channel, (_, ...args) => handler(...args));

// Kho tri thức: chỉ đọc tài liệu, chỉ mục nằm riêng trong thư mục dữ liệu của máy.
const oneDrive = createOneDriveResolver({ home: app.getPath('home') });
const knowledge = createKnowledge({
  oneDrive, portable: createKnowledgeFolders(store),
  dir: path.join(app.getPath('userData'), 'knowledge'),
  pickFolder: async (title) => {
    const result = await dialog.showOpenDialog(win, { title, properties: ['openDirectory', 'createDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  },
  openPath: (file) => shell.openPath(file),
  showItem: (file) => shell.showItemInFolder(file),
  readLink: (file) => shell.readShortcutLink(file).target,
});
for (const [channel, handler] of Object.entries(knowledge.handlers)) ipcMain.handle(channel, (_, ...args) => handler(...args));
app.on('will-quit', () => knowledge.stop());

// Tệp và đường dẫn đính kèm trên thẻ công việc.
const attachments = createAttachments({
  pick: async (folder, defaultPath) => {
    const result = await dialog.showOpenDialog(win, {
      title: folder ? 'Chọn thư mục đính kèm' : 'Chọn tệp đính kèm', defaultPath,
      properties: folder ? ['openDirectory'] : ['openFile', 'multiSelections'],
    });
    return result.canceled ? [] : result.filePaths;
  },
  openPath: (file) => shell.openPath(file),
  showItem: (file) => shell.showItemInFolder(file),
});
for (const [channel, handler] of Object.entries(attachments.handlers)) ipcMain.handle(channel, (_, ...args) => handler(...args));
const openProfileFolder = createProfileFolderOpener({
  oneDrive, openPath: (folder) => shell.openPath(folder), openFile: attachments.handlers['file:open'],
});
ipcMain.handle('app-profile:open-folder', (_, folder) => openProfileFolder(folder));
// Ứng dụng khác trong tab Ứng dụng tự cập nhật từ app-status.json trong thư mục mã nguồn của chúng.
const appStatus = createAppStatus({ store, oneDrive, changed: pushLocal });
ipcMain.handle('app-profile:read-status', () => appStatus.refresh());
app.on('will-quit', () => appStatus.stop());
app.whenReady().then(() => appStatus.start());

ipcMain.handle('shortcut:icon', (_, url) => {
  const entries = store.load().settings.appShortcuts;
  if (!Array.isArray(entries) || !entries.some((item) => item?.url === url)) return null;
  lookupShortcutIcon ??= createShortcutIconLookup(path.join(app.getPath('userData'), 'shortcut-icons'));
  return lookupShortcutIcon(url);
});
ipcMain.handle('shortcut:desktop:list', () => desktopShortcuts());
ipcMain.handle('shortcut:desktop:add', async () => {
  const selected = await dialog.showOpenDialog(win, {
    title: 'Chọn ứng dụng Windows', properties: ['openFile'], filters: [{ name: 'Ứng dụng Windows', extensions: ['exe'] }],
  });
  if (selected.canceled || !selected.filePaths.length) return desktopShortcuts();
  const file = await shortcutExecutable(selected.filePaths[0]);
  const image = await app.getFileIcon(file, { size: 'large' }).catch(() => null);
  const items = desktopShortcuts();
  if (items.some((item) => item.file.toLowerCase() === file.toLowerCase())) return items;
  const name = path.basename(file, path.extname(file));
  const icon = image && !image.isEmpty() ? image.toDataURL() : null;
  return saveDesktopShortcuts([...items, { id: uid(), name, file, icon }]);
});
ipcMain.handle('shortcut:desktop:remove', (_, id) => saveDesktopShortcuts(desktopShortcuts().filter((item) => item.id !== id)));
ipcMain.handle('shortcut:desktop:open', async (_, id) => {
  const item = desktopShortcuts().find((entry) => entry.id === id);
  if (!item) throw new Error('Không tìm thấy lối tắt ứng dụng.');
  let file;
  try { file = await shortcutExecutable(item.file); }
  catch { throw new Error('Không tìm thấy tệp ứng dụng. Hãy chọn lại trong Mở nhanh.'); }
  const error = await shell.openPath(file);
  if (error) throw new Error(error);
});
ipcMain.handle('local-sync:status', () => localSync.status());
// Nút đồng bộ và F5 chạy cả hai kiểu đồng bộ.
ipcMain.handle('local-sync:run', () => { void cloud.run(); return localSync.run(); });
ipcMain.handle('local-sync:disconnect', () => localSync.disconnect());
ipcMain.handle('local-sync:connect', async () => {
  if (store.load().cloudSync) throw new Error('Máy này đang đồng bộ qua máy chủ. Hãy ngắt trước khi dùng thư mục.');
  const defaultPath = process.env.OneDrive || process.env.OneDriveCommercial || process.env.OneDriveConsumer;
  const result = await dialog.showOpenDialog(win, { title: 'Chọn thư mục riêng trong OneDrive', defaultPath, properties: ['openDirectory', 'createDirectory'] });
  return result.canceled ? localSync.status() : localSync.connect(result.filePaths[0]);
});

const MAIL_SCOPE = 'Mail.Read';
async function addAccount(provider, withMail = false) {
  // Đăng nhập lại tài khoản đang đọc thư phải xin lại quyền đó, nếu không token mới sẽ thiếu.
  const mailScope = provider === 'microsoft' && (withMail || store.load().accounts.some((a) => a.mail));
  const r = await auth.authorize(provider, mailScope ? [MAIL_SCOPE] : []);
  const granted = /(?:^|\s|\/)Mail\.Read(?:Write)?(?:\s|$)/i.test(r.scope);
  if (withMail && !granted) throw new Error('Microsoft chưa cấp quyền đọc thư. Hãy kiểm tra quyền Mail.Read của ứng dụng đã đăng ký.');
  const d = store.load();
  let acc = d.accounts.find((a) => a.provider === provider && a.email.toLowerCase() === r.profile.email.toLowerCase());
  if (!acc) { acc = { id: uid(), provider, email: r.profile.email, name: r.profile.name, color: COLORS[d.accounts.length % COLORS.length] }; d.accounts.push(acc); }
  if (withMail) acc.mail = true;
  store.save();
  store.setToken(acc.id, r.tokens);
}
ipcMain.handle('account:add', async (_, provider) => {
  if (!['google', 'microsoft'].includes(provider)) throw new Error('Nhà cung cấp không hợp lệ');
  await addAccount(provider);
  return publicAccounts(store);
});
ipcMain.handle('mail:connect', async () => {
  await addAccount('microsoft', true);
  return mail.check();
});
ipcMain.handle('mail:desktop-accounts', () => mail.desktopAccounts());
ipcMain.handle('mail:desktop-connect', (_, email) => mail.connectDesktop(email));
ipcMain.handle('mail:status', () => mail.status());
ipcMain.handle('mail:check', () => mail.check());
ipcMain.handle('mail:disable', (_, id) => mail.disable(id));
ipcMain.handle('mail:options', (_, input) => mail.setOptions(input));
ipcMain.handle('mail:read', () => mail.markRead());
ipcMain.handle('mail:show-outlook', () => mail.showOutlook());
ipcMain.handle('mail:folders', (_, id) => mail.folders(id));
ipcMain.handle('mail:set-folders', (_, id, names) => mail.setFolders(id, names));
ipcMain.handle('account:remove', (_, id) => {
  const d = store.load(); d.accounts = d.accounts.filter((a) => a.id !== id); store.save(); store.delToken(id); return publicAccounts(store);
});

// Xuất / nhập dữ liệu cục bộ (JSON)
ipcMain.handle('export:save', async () => {
  const r = await dialog.showSaveDialog(win, { defaultPath: 'lich-cong-viec-sao-luu.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return false;
  fs.writeFileSync(r.filePath, JSON.stringify(store.load().local, null, 2)); return r.filePath;
});
ipcMain.handle('import:open', async () => {
  const r = await dialog.showOpenDialog(win, { filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled) return false;
  const incoming = backup.read(fs.readFileSync(r.filePaths[0], 'utf8'));
  const { response } = await dialog.showMessageBox(win, {
    type: 'question', title: 'Nhập dữ liệu', ...importQuestion(store.load(), incoming), defaultId: 0, cancelId: 2, noLink: true
  });
  return applyImport(store, incoming, response);
});
