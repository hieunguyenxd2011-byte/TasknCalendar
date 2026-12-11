// Tệp và đường dẫn ghi trên thẻ công việc (chỉ Windows): chọn, mở, chỉ ra trong Explorer.
// Đường dẫn đi theo đồng bộ nên không tin được: chỉ mở thư mục và tài liệu trên ổ đĩa, loại khác chỉ chỉ ra vị trí.
const fs = require('fs');
const path = require('path');

const DOCUMENTS = new Set(('pdf doc docx xls xlsx xlsm xlsb csv ppt pptx txt md rtf jpg jpeg png gif bmp webp tif tiff heic mp4 mov '
  + 'dwg dxf dwf edb e2k fdb sdb rvt rfa ifc skp zip rar 7z msg eml').split(' ').map((name) => '.' + name));

// Đường dẫn đầy đủ trên ổ đĩa (D:\…). Không nhận đường dẫn mạng (\\máy\…) hay luồng dữ liệu phụ (tệp:luồng).
function localPath(value) {
  if (typeof value !== 'string' || !/^[a-z]:[\\/]/i.test(value) || value.slice(2).includes(':')) return '';
  return path.win32.normalize(value);
}

function createAttachments({ pick, openPath, showItem, stat = (file) => fs.statSync(file, { throwIfNoEntry: false }) }) {
  function found(value) {
    const full = localPath(value);
    if (!full) throw new Error('Chỉ mở được đường dẫn đầy đủ trên ổ đĩa, ví dụ D:\\Du an\\tep.pdf.');
    const info = stat(full);
    if (!info) throw new Error('Không thấy tệp hoặc thư mục này trên máy.');
    return { full, info };
  }
  const handlers = {
    'file:pick': async (kind, from) => pick(kind === 'folder', localPath(from) || undefined),
    'file:open': async (value) => {
      const { full, info } = found(value);
      if (!info.isDirectory() && !DOCUMENTS.has(path.win32.extname(full).toLowerCase())) return showItem(full);
      const error = await openPath(full);
      if (error) throw new Error(error);
    },
    'file:reveal': async (value) => showItem(found(value).full),
  };
  return { handlers };
}

module.exports = { createAttachments, localPath };
