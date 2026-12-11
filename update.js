// Tự cập nhật từ thư mục chia sẻ: update.json + update-x.y.z.zip, xác minh SHA-256 và chữ ký ed25519.
const { app, dialog, ipcMain, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PUB = path.join(__dirname, 'update-pubkey.pem');
const cmp = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
const runningVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(global.__csRoot || __dirname, 'package.json'), 'utf8')).version; } catch { return app.getVersion(); } };
const folder = () => { try { return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'data.json'), 'utf8')).settings.updateFolder || ''; } catch { return ''; } };
let busy = false;

async function check() {
  if (busy) return { ok: false, msg: 'Đang kiểm tra…' };
  busy = true;
  try {
    if (!fs.existsSync(PUB)) return { ok: false, msg: 'Bản này chưa bật cập nhật (thiếu update-pubkey.pem).' };
    const f = folder(); if (!f) return { ok: false, msg: 'Chưa chọn thư mục cập nhật (Cài đặt → Cập nhật tự động).' };
    let meta;
    try { meta = JSON.parse(fs.readFileSync(path.join(f, 'update.json'), 'utf8')); } catch { return { ok: false, msg: 'Không đọc được update.json trong: ' + f }; }
    const cur = runningVersion();
    if (!/^\d+\.\d+\.\d+$/.test(String(meta.version))) return { ok: false, msg: 'update.json có phiên bản không hợp lệ.' };
    if (cmp(meta.version, cur) <= 0) return { ok: true, msg: `Đang dùng bản mới nhất (${cur}).` };
    const buf = fs.readFileSync(path.join(f, path.basename(String(meta.file))));
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (sha !== meta.sha256) return { ok: false, msg: 'File cập nhật bị hỏng (sai SHA-256) — bỏ qua.' };
    let valid = false;
    try { valid = crypto.verify(null, Buffer.from(`${meta.version}\n${sha}`), fs.readFileSync(PUB), Buffer.from(String(meta.sig), 'base64')); } catch { /* invalid */ }
    if (!valid) return { ok: false, msg: 'Chữ ký bản cập nhật không hợp lệ — đã bỏ qua vì lý do an toàn.' };

    const AdmZip = require('adm-zip');
    const zip = new AdmZip(buf);
    const od = path.join(app.getPath('userData'), 'override'), dirName = 'v' + meta.version, dest = path.join(od, dirName);
    fs.rmSync(dest, { recursive: true, force: true }); fs.mkdirSync(dest, { recursive: true });
    for (const en of zip.getEntries()) {
      const target = path.resolve(dest, en.entryName);
      if (target !== dest && !target.startsWith(dest + path.sep)) throw new Error('Gói cập nhật chứa đường dẫn không an toàn.');
      if (en.isDirectory) { fs.mkdirSync(target, { recursive: true }); continue; }
      fs.mkdirSync(path.dirname(target), { recursive: true }); fs.writeFileSync(target, en.getData());
    }
    const pj = JSON.parse(fs.readFileSync(path.join(dest, 'package.json'), 'utf8'));
    if (pj.version !== meta.version || !fs.existsSync(path.join(dest, 'app-main.js'))) { fs.rmSync(dest, { recursive: true, force: true }); return { ok: false, msg: 'Gói cập nhật không đúng cấu trúc.' }; }
    fs.writeFileSync(path.join(od, 'current.json'), JSON.stringify({ dir: dirName }));
    return { ok: true, updated: true, version: meta.version, msg: `Đã tải bản ${meta.version}.` };
  } catch (e) { return { ok: false, msg: 'Lỗi cập nhật: ' + e.message }; }
  finally { busy = false; }
}

async function checkAndPrompt(manual) {
  const r = await check();
  if (r.updated) {
    const w = BrowserWindow.getAllWindows()[0];
    const { response } = await dialog.showMessageBox(w, { type: 'info', buttons: ['Khởi động lại ngay', 'Để sau'], defaultId: 0, cancelId: 1, title: 'Cập nhật', message: `Đã có phiên bản ${r.version}`, detail: 'Khởi động lại để áp dụng. Nếu chọn "Để sau", bản mới sẽ tự dùng ở lần mở kế tiếp.' });
    if (response === 0) { app.relaunch(); app.exit(0); }
  } else if (!manual && !r.ok) console.warn('[update]', r.msg);
  return r;
}

function start(localSource) {
  ipcMain.handle('update:check', () => localSource ? localSource.check(true) : checkAndPrompt(true));
  ipcMain.handle('update:info', () => ({
    version: localSource?.version || runningVersion(),
    bundled: app.getVersion(),
    folder: folder(),
    enabled: fs.existsSync(PUB),
    localSource: localSource ? { root: localSource.root, active: Boolean(localSource.version) } : null
  }));
  ipcMain.handle('update:pick', async () => { const r = await dialog.showOpenDialog(BrowserWindow.getAllWindows()[0], { properties: ['openDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
  if (localSource) {
    localSource.start();
    return;
  }
  app.whenReady().then(() => { setTimeout(() => checkAndPrompt(false), 8000); setInterval(() => checkAndPrompt(false), 30 * 60 * 1000); });
}
module.exports = { start, check, cmp };
