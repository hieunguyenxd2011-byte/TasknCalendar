// Service worker: lưu toàn bộ tệp của ứng dụng để mở được khi mất mạng.
// web/build.js chèn VERSION (đổi khi nội dung đổi) và FILES vào đầu tệp này.
/* global VERSION, FILES */
const CACHE = 'taskncalendar-' + VERSION;

self.addEventListener('install', (event) => {
  // cache: 'reload' để không lấy tệp cũ trong bộ nhớ đệm HTTP.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))));
});

// Bản mới nằm chờ cho tới khi trang báo đang rảnh (web/auto-update.js).
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith('taskncalendar-') && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// Lời nhắc do máy chủ đẩy xuống khi ứng dụng đã đóng. iOS bắt buộc mỗi lần đẩy phải hiện một thông báo.
self.addEventListener('push', (event) => {
  let message = {};
  try { message = event.data.json(); } catch { /* hiện thông báo chung */ }
  event.waitUntil(self.registration.showNotification(message.title || 'Nhắc việc', {
    body: message.body || '', tag: message.tag, icon: 'icons/icon-192.png',
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow('./'))));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/release-info.json') return;
  const key = request.mode === 'navigate' ? './' : request;
  event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(key, { ignoreSearch: true })) || fetch(request)));
});
