// Cú pháp dùng chung cho trình duyệt, Windows và máy chủ đồng bộ.
function oneDriveParts(value) {
  if (typeof value !== 'string' || !/^onedrive(?:[\\/]|$)/i.test(value)) return null;
  const parts = value.split(/[\\/]/).slice(1);
  if (parts.at(-1) === '') parts.pop();
  if (parts.some((part) => !part || /[. ]$|[<>:"|?*\u0000-\u001f]/.test(part) ||
      /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(part))) return null;
  return parts;
}

module.exports = { oneDriveParts };
