const fs = require('node:fs/promises');
const { win32: path } = require('node:path');
const { localPath } = require('./attachments');
const { oneDriveParts } = require('./onedrive-path');

const covers = (root, target) => {
  const relative = path.relative(root, target);
  return !path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..\\');
};

function createOneDriveResolver({ home, env = process.env, files = fs } = {}) {
  const configured = [env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial].map(localPath);
  const homeRoot = localPath(home) && path.join(home, 'OneDrive');
  async function matches(roots, parts) {
    const uniqueRoots = new Map(roots.filter(Boolean).map((root) => [root.toLowerCase(), root]));
    const found = await Promise.all([...uniqueRoots.values()].map(async (root) => {
      try {
        const candidate = path.join(root, ...parts);
        if (!(await files.stat(candidate)).isDirectory()) return null;
        const [realRoot, realPath] = await Promise.all([files.realpath(root), files.realpath(candidate)]);
        if (localPath(realRoot) && localPath(realPath) && covers(realRoot, realPath)) return { candidate, realPath };
      } catch { /* Gốc OneDrive hoặc thư mục dự án chưa có trên máy này. */ }
      return null;
    }));
    const unique = new Map(found.filter(Boolean).map((entry) => [entry.realPath.toLowerCase(), entry.candidate]));
    if (unique.size > 1) {
      throw new Error('Có nhiều thư mục OneDrive khớp trên máy này. Hãy dùng đường dẫn đầy đủ hoặc liên kết OneDrive.');
    }
    return unique.values().next().value;
  }

  async function resolve(value) {
    const parts = oneDriveParts(value);
    if (!parts) throw new Error('Đường dẫn OneDrive không hợp lệ.');
    const standard = [homeRoot, ...Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', (letter) => letter + ':\\OneDrive')];
    const folder = await matches(configured, parts) || await matches(standard, parts);
    if (!folder) throw new Error('Không tìm thấy thư mục dự án trong OneDrive trên máy này. Hãy kiểm tra thư mục đã được đồng bộ.');
    return folder;
  }

  function relativeFor(value) {
    const selected = localPath(value);
    if (!selected) return '';
    const roots = [...configured, homeRoot, path.join(path.parse(selected).root, 'OneDrive')];
    const root = roots.filter((root) => root && covers(root, selected)).sort((a, b) => b.length - a.length)[0];
    if (!root) return '';
    const rel = path.relative(root, selected);
    // Bắt buộc chọn một thư mục tài liệu cụ thể, tránh quét toàn bộ OneDrive.
    return rel && oneDriveParts('OneDrive\\' + rel) ? 'OneDrive\\' + rel : '';
  }

  return { resolve, relativeFor };
}

function createProfileFolderOpener({ openPath, openFile, oneDrive, ...options }) {
  const resolver = oneDrive || createOneDriveResolver(options);
  return async (value) => {
    if (localPath(value)) return openFile(value);
    const error = await openPath(await resolver.resolve(value));
    if (error) throw new Error(error);
  };
}

module.exports = { createProfileFolderOpener, createOneDriveResolver };
