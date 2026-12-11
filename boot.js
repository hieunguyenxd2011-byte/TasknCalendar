// Điểm vào ổn định: chọn mã nguồn cục bộ, bản cập nhật đã ký hoặc bản đóng gói.
const { app } = require('electron');
const path = require('path');
const fs = require('fs');
const updater = require('./update');
const { cmp } = updater;
const localSource = require('./local-source').open();

function pickRoot() {
  const od = path.join(app.getPath('userData'), 'override');
  const marker = path.join(od, '.booting');
  try {
    if (!fs.existsSync(od)) return __dirname;
    if (fs.existsSync(marker)) { fs.rmSync(od, { recursive: true, force: true }); return __dirname; } // lần khởi động trước bị lỗi → quay về bản gốc
    const ptr = JSON.parse(fs.readFileSync(path.join(od, 'current.json'), 'utf8'));
    const dir = path.join(od, path.basename(ptr.dir));
    const pj = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    if (cmp(pj.version, app.getVersion()) > 0 && fs.existsSync(path.join(dir, 'app-main.js'))) {
      fs.writeFileSync(marker, String(Date.now()));
      global.__csBootOk = () => { try { fs.rmSync(marker, { force: true }); } catch { /* ignore */ } };
      for (const n of fs.readdirSync(od)) if (n.startsWith('v') && n !== path.basename(ptr.dir)) fs.rmSync(path.join(od, n), { recursive: true, force: true });
      return dir;
    }
  } catch { /* dùng bản gốc */ }
  return __dirname;
}

function loadMain(root) {
  global.__csRoot = root;
  require(path.join(root, 'app-main.js'));
}

function start() {
  if (localSource) {
    try { localSource.load(loadMain); }
    catch (error) { console.warn('[local-source]', error.message); }
  }
  if (!localSource?.version) {
    const root = pickRoot();
    try { loadMain(root); }
    catch (error) {
      if (root === __dirname) throw error;
      try { fs.rmSync(path.join(app.getPath('userData'), 'override'), { recursive: true, force: true }); } catch { /* ignore */ }
      loadMain(__dirname);
    }
  }
  updater.start(localSource);
}

// Bản mở thứ hai phải thoát trước khi đụng tới dấu .booting, nếu không lần mở sau sẽ gỡ bản cập nhật đang tốt.
if (app.requestSingleInstanceLock()) start();
else app.quit();
