// Chạy nền ở khay hệ thống: đóng cửa sổ chỉ ẩn ứng dụng để lời nhắc và đồng bộ tiếp tục.
function createBackground({ app, Tray, Menu, nativeImage, store, iconPath }) {
  let tray, window, quitting = false;
  const enabled = () => store.load().settings.closeToTray !== false;
  function show() {
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
  function sync() {
    if (enabled() && !tray) {
      // Không tạo được biểu tượng thì đóng cửa sổ vẫn thoát như thường.
      try {
        tray = new Tray(nativeImage.createFromPath(iconPath));
        tray.setToolTip('TasknCalendar');
        tray.setContextMenu(Menu.buildFromTemplate([
          { label: 'Mở TasknCalendar', click: show },
          { type: 'separator' },
          { label: 'Thoát', click: () => app.quit() },
        ]));
        tray.on('click', show);
        tray.on('double-click', show);
      } catch (error) { console.warn('[tray]', error.message); tray = undefined; }
    } else if (!enabled() && tray) {
      tray.destroy();
      tray = undefined;
    }
  }
  // Chỉ giải thích một lần vì sao ứng dụng vẫn chạy sau khi đóng cửa sổ.
  function notice() {
    const { settings } = store.load();
    if (settings.trayNoticeShown) return;
    tray.displayBalloon({
      iconType: 'info', title: 'TasknCalendar vẫn đang chạy',
      content: 'Ứng dụng ở khay hệ thống để tiếp tục nhắc việc. Bấm chuột phải vào biểu tượng và chọn Thoát để đóng hẳn.',
    });
    settings.trayNoticeShown = true;
    try { store.save(); } catch (error) { console.warn('[tray]', error.message); }
  }
  // app.quit() (menu Thoát, cập nhật mã, tắt máy) phải đóng được cửa sổ.
  app.on('before-quit', () => { quitting = true; });
  function attach(target) {
    window = target;
    window.on('session-end', () => { quitting = true; });
    window.on('close', (event) => {
      if (quitting || !enabled() || !tray) return;
      event.preventDefault();
      window.hide();
      notice();
    });
    sync();
  }
  return { attach, sync, show };
}

module.exports = { createBackground };
