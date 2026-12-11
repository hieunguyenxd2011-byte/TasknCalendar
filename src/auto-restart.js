// Có bản mới thì tự khởi động lại lúc người dùng rảnh, không hỏi.
// Hộp hỏi "Khởi động lại ngay / Để sau" nằm trong bộ cài (update.js, local-source.js), gói cập nhật không đổi được,
// nên chặn ngay tại dialog.showMessageBox.
const fs = require('fs');
const path = require('path');

const QUIET_MS = 20000; // cửa sổ đang mở thì chờ ngừng tay chừng này
const TICK_MS = 2000;
const RESUME_MS = 60000;

function newer(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

function createAutoRestart({ app, dialog, userData, root, getWindow, every = setInterval, stop = clearInterval, now = Date.now }) {
  const file = path.join(userData, 'auto-restart.json');
  const diskVersion = () => { try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version; } catch { return ''; } };
  const running = diskVersion(); // đọc lúc nạp: chạy từ mã nguồn thì tệp trên đĩa còn đổi tiếp
  const readMarker = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { return {}; } };
  const writeMarker = (value) => fs.writeFileSync(file, JSON.stringify(value));
  const page = (win, code) => win.webContents.executeJavaScript(code);
  let target, timer, checking = false;

  async function restart(win) {
    stop(timer);
    await page(win, 'saveView()').catch(() => {}); // giao diện bản cũ chưa có hàm này
    writeMarker({
      version: target, at: now(),
      window: {
        hidden: !win.isVisible(), minimized: win.isMinimized(), maximized: win.isMaximized(),
        focused: win.isFocused(), bounds: win.getNormalBounds(),
      },
    });
    app.relaunch();
    app.quit();
  }

  async function tick() {
    if (checking) return;
    checking = true;
    try {
      const win = getWindow();
      if (!win || win.isDestroyed()) return;
      const state = await page(win, 'restartState()');
      const away = !win.isVisible() || win.isMinimized();
      if (!state.busy && (away || state.idle >= QUIET_MS)) await restart(win);
    } catch (error) { console.warn('[auto-restart]', error.message); }
    finally { checking = false; }
  }

  function schedule(version) {
    const started = Boolean(target);
    target = version;
    if (started) return;
    timer = every(tick, TICK_MS);
    const win = getWindow();
    if (win && !win.isDestroyed()) page(win, 'announceRestart()').catch(() => {});
  }

  function intercept() {
    const ask = dialog.showMessageBox.bind(dialog);
    dialog.showMessageBox = (...args) => {
      const options = args[args.length - 1];
      let version;
      if (options?.buttons?.[0] === 'Khởi động lại ngay') {
        if (options.title === 'Cập nhật mã nguồn') version = diskVersion();
        else if (options.title === 'Cập nhật') version = /\d+\.\d+\.\d+/.exec(options.message)?.[0];
      }
      if (version === undefined) return ask(...args);
      const later = Promise.resolve({ response: 1 });
      // Mã đang sửa dở (chưa tăng phiên bản): không khởi động lại, lần mở sau mới dùng.
      if (!newer(version, running)) return later;
      // Đã thử một lần mà vẫn chạy bản cũ (bản mới lỗi, bị gỡ): hỏi như trước để không khởi động lại mãi.
      if (readMarker().version === version) return ask(...args);
      schedule(version);
      return later;
    };
  }

  // Trạng thái cửa sổ trước khi tự khởi động lại; null nếu lần mở này do người dùng.
  function resume() {
    const marker = readMarker();
    if (!marker.window) return null;
    try { writeMarker({ version: marker.version }); } catch { /* lần sau đã quá hạn */ }
    return now() - marker.at < RESUME_MS ? marker.window : null;
  }

  // Cửa sổ được tạo ẩn; đưa về đúng như trước, không giành tiêu điểm nếu người dùng đang ở chương trình khác.
  function place(win, state) {
    win.setBounds(state.bounds);
    if (state.hidden) return;
    if (state.minimized) { win.showInactive(); win.minimize(); }
    else if (state.maximized) win.maximize();
    else if (state.focused) win.show();
    else win.showInactive();
    const message = JSON.stringify(`Đã cập nhật lên bản ${running}.`);
    win.webContents.once('did-finish-load', () => page(win, `toast(${message})`).catch(() => {}));
  }

  return { intercept, resume, place, tick, running };
}

module.exports = { createAutoRestart, newer, QUIET_MS };
