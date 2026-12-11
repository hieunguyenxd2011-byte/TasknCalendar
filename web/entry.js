// Điểm vào của backend.js. Trong trình duyệt: tạo window.api trước khi giao diện được nạp.
const { createBackend } = require('./backend');
const { version } = require('../package.json');

if (typeof document === 'undefined') {
  globalThis.TncWeb = { createBackend }; // kiểm thử bằng Node
} else {
  const { indexedStorage, singleTab, dialog, platform, hideDesktopOnly } = require('./browser');
  const { setupMobile, offline } = require('./mobile');
  document.documentElement.classList.add('web');
  // Điện thoại mở lần đầu ở chế độ 3 ngày; bảy cột quá hẹp.
  const defaults = matchMedia('(max-width: 620px)').matches ? { defaultView: '7day', customDays: 3 } : undefined;
  const backend = createBackend({ storage: indexedStorage(), platform, version, defaults, lock: singleTab });
  window.api = { platform: 'web', invoke: backend.invoke, onLocalSync: backend.onLocalSync };
  hideDesktopOnly();
  setupMobile();
  offline((message) => {
    const note = document.createElement('div');
    note.className = 'toast';
    note.textContent = message;
    document.getElementById('toasts').append(note);
    setTimeout(() => note.remove(), 8000);
  });
  backend.ready.then(() => {
    // Xin trình duyệt không tự xoá dữ liệu khi thiếu chỗ.
    void navigator.storage?.persist?.();
    // Đồng bộ khi mở, định kỳ lúc đang xem, khi quay lại ứng dụng và khi có mạng trở lại.
    const visible = () => document.visibilityState === 'visible';
    backend.cloud.start(visible);
    document.addEventListener('visibilitychange', () => { if (visible()) void backend.cloud.run(); });
    window.addEventListener('online', () => void backend.cloud.run());
    if (backend.recovery()) {
      void dialog('Khôi phục dữ liệu', [backend.recovery().restored
        ? 'Dữ liệu trên trình duyệt bị hỏng. Đã khôi phục từ bản lưu gần nhất; thay đổi cuối cùng có thể bị thiếu.'
        : 'Dữ liệu trên trình duyệt bị hỏng và không có bản lưu dùng được. Ứng dụng bắt đầu với dữ liệu trống.'],
      [{ label: 'Đã hiểu', value: true, primary: true }]);
    }
  }, (error) => {
    void dialog('Chưa mở được dữ liệu', [error.message, 'Đóng tab khác (nếu có) rồi tải lại trang.'],
      [{ label: 'Tải lại', primary: true, onClick: () => location.reload() }]);
  });
}
