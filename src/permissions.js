// Electron mặc định cấp mọi quyền trình duyệt. Chỉ giữ ba quyền ứng dụng cần: thông báo nhắc việc,
// mic (chỉ âm thanh) cho Cala, và ghi chữ vào bộ nhớ tạm cho các nút Sao chép (không được đọc).
function allowed(permission, mediaTypes = []) {
  if (permission === 'notifications' || permission === 'clipboard-sanitized-write') return true;
  return permission === 'media' && mediaTypes.length > 0 && mediaTypes.every((type) => type === 'audio');
}

// Áp cho cả lúc xin quyền lẫn lúc hỏi trạng thái quyền; chỉ cửa sổ của ứng dụng được cấp.
function restrictPermissions(contents) {
  contents.session.setPermissionRequestHandler((from, permission, callback, details) => {
    callback(from === contents && allowed(permission, details?.mediaTypes));
  });
  contents.session.setPermissionCheckHandler((from, permission, origin, details) =>
    from === contents && allowed(permission, details?.mediaType ? [details.mediaType] : []));
}

module.exports = { allowed, restrictPermissions };
