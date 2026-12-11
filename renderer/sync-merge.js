// Hàm thuần dùng khi đồng bộ tài khoản (renderer; kiểm thử bằng Node).
(function (root) {
  'use strict';
  // Giữ dữ liệu cũ của tài khoản hoặc lịch/danh sách chưa đọc được lần này.
  function keepFailed(next, previous, failed, keyOf) {
    if (!failed?.length) return next;
    const bad = new Set(failed);
    return [...next, ...previous.filter((item) => bad.has(item.accountId) || bad.has(keyOf(item)))];
  }
  // So sánh không phụ thuộc thứ tự các yêu cầu mạng trả về.
  function changed(next, previous) {
    const signature = (items) => items.map((item) => JSON.stringify(item)).sort().join('\n');
    return next.length !== previous.length || signature(next) !== signature(previous);
  }
  const api = { keepFailed, changed };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SyncMerge = api;
})(typeof window !== 'undefined' ? window : globalThis);
