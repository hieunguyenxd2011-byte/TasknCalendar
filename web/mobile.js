// Phần giao diện chỉ cần trên điện thoại, máy tính bảng: ngăn kéo thanh bên, nút tạo nổi, nhấn giữ.

const { autoUpdate } = require('./auto-update');

function setupMobile() {
  const narrow = window.matchMedia('(max-width: 1000px), (pointer: coarse) and (max-width: 1400px)');
  const sidebar = document.getElementById('sidebar');
  const sidebarButton = document.getElementById('btnSidebar');
  sidebarButton.setAttribute('aria-controls', 'sidebar');
  const backdrop = document.createElement('div');
  backdrop.className = 'web-backdrop';
  const fab = document.createElement('button');
  fab.type = 'button';
  fab.className = 'web-fab';
  fab.textContent = '＋';
  fab.setAttribute('aria-label', 'Tạo mới');
  document.body.append(backdrop, fab);

  const drawer = (open) => {
    sidebar.classList.toggle('drawer-open', open);
    backdrop.classList.toggle('drawer-open', open);
    if (narrow.matches) sidebarButton.setAttribute('aria-expanded', String(open));
    else sidebarButton.removeAttribute('aria-expanded');
  };
  drawer(false);
  backdrop.addEventListener('click', () => drawer(false));
  narrow.addEventListener('change', () => drawer(false));
  // Chạy ở pha bắt để thay cho thao tác ẩn/hiện thanh bên của bản máy tính.
  document.addEventListener('click', (event) => {
    if (!narrow.matches || !event.target.closest('#btnSidebar')) return;
    event.stopPropagation();
    sidebar.classList.remove('collapsed');
    drawer(!sidebar.classList.contains('drawer-open'));
  }, true);
  document.addEventListener('calendar-pending-drag', () => { if (narrow.matches) drawer(false); });
  // Chọn ngày, tạo mới hoặc mở một mục thì đóng ngăn kéo.
  sidebar.addEventListener('click', (event) => {
    if (event.target.closest('.mini-grid .d, [data-new], .unscheduled-task, .unscheduled-add')) setTimeout(() => drawer(false));
  });
  fab.addEventListener('click', (event) => {
    event.stopPropagation();
    const kind = document.querySelector('#modeTasks.on') ? 'task' : 'event';
    document.querySelector(`#createMenu [data-new="${kind}"]`).click();
  });

  // Nhấn giữ trên Android phát sự kiện chuột phải, tranh với nhấn giữ để kéo thả.
  let pointer = 'mouse';
  window.addEventListener('pointerdown', (event) => { pointer = event.pointerType; }, true);
  window.addEventListener('contextmenu', (event) => {
    if (pointer !== 'touch' || event.target.closest('input, textarea')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

// Đăng ký service worker để mở được ứng dụng khi mất mạng, và tự chuyển sang bản mới lúc rảnh.
function offline(notify) {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('sw.js')
    .then((registration) => autoUpdate(registration, { notify }))
    .catch((error) => console.warn('[offline]', error.message));
}

module.exports = { setupMobile, offline };
