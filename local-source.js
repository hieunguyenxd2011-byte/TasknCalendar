const { app, BrowserWindow, dialog } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { wrap } = require('node:module');
const path = require('node:path');
const vm = require('node:vm');

const requiredFiles = ['package.json', 'app-main.js', 'preload.js', 'renderer/index.html'];
const intervalMs = 3000;

function sourceFiles(root, relativeDir) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(root, relativeDir), { withFileTypes: true })) {
    const relative = path.posix.join(relativeDir, entry.name);
    if (entry.isDirectory()) files.push(...sourceFiles(root, relative));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

function readSource(root) {
  const names = [...new Set([
    ...requiredFiles, ...sourceFiles(root, 'src'), ...sourceFiles(root, 'renderer')
  ])].sort();
  const files = new Map();
  const hash = crypto.createHash('sha256');
  for (const name of names) {
    const bytes = fs.readFileSync(path.join(root, name));
    hash.update(JSON.stringify([name, bytes.length])).update(bytes);
    files.set(name, bytes);
  }
  const pkg = JSON.parse(files.get('package.json').toString('utf8'));
  if (pkg.name !== 'cs-lich-cong-viec' || typeof pkg.version !== 'string') {
    throw new Error('package.json của mã nguồn không hợp lệ.');
  }
  return { fingerprint: hash.digest('hex'), version: pkg.version, files };
}

function validate({ files }) {
  for (const [filename, bytes] of files) {
    if (!filename.endsWith('.js')) continue;
    const code = bytes.toString('utf8').replace(/^\uFEFF/, '');
    if (filename.startsWith('renderer/')) new vm.Script(code, { filename });
    else new vm.Script(wrap(code), { filename });
  }
}

function open() {
  const root = path.dirname(process.execPath);
  if (!app.isPackaged || path.relative(__dirname, path.join(root, 'resources', 'app.asar'))) return null;
  if (!fs.existsSync(path.join(root, '.taskncalendar-local-source'))) return null;

  let running;
  let notified;
  let prompting = false;
  return {
    root,
    get version() { return running?.version; },
    load(loadMain) {
      const source = readSource(root);
      validate(source);
      loadMain(root);
      running = source;
    },
    async check(manual) {
      if (prompting) return { ok: true, msg: 'Đang chờ khởi động lại.' };
      try {
        const source = readSource(root);
        if (source.fingerprint === running?.fingerprint) {
          notified = undefined;
          return { ok: true, msg: 'Ứng dụng đang dùng mã nguồn mới nhất.' };
        }
        if (!manual && source.fingerprint === notified) return { ok: true };
        const window = BrowserWindow.getAllWindows()[0];
        if (!window) return { ok: true, msg: 'Mã nguồn đã thay đổi.' };
        validate(source);
        prompting = true;
        try {
          const { response } = await dialog.showMessageBox(window, {
            type: 'info',
            title: 'Cập nhật mã nguồn',
            message: 'Có mã nguồn mới.',
            detail: 'Lưu nội dung đang nhập trước khi khởi động lại. Nếu chọn “Để sau”, ứng dụng sẽ dùng mã mới ở lần mở kế tiếp.',
            buttons: ['Khởi động lại ngay', 'Để sau'],
            defaultId: 1,
            cancelId: 1
          });
          notified = source.fingerprint;
          if (response === 0) {
            app.relaunch();
            app.quit();
          }
          return { ok: true, msg: 'Mã nguồn mới sẽ được dùng ở lần mở kế tiếp.' };
        } finally {
          prompting = false;
        }
      } catch (error) {
        return { ok: false, msg: 'Chưa thể nạp mã nguồn: ' + error.message };
      }
    },
    start() {
      app.whenReady().then(() => {
        const timer = setInterval(() => this.check(false), intervalMs);
        app.once('will-quit', () => clearInterval(timer));
      });
    }
  };
}

module.exports = { open };
