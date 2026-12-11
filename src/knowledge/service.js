// Lệnh kho tri thức cho giao diện (chỉ Windows). Luồng đọc tài liệu chỉ khởi động khi người dùng mở kho.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { oneDriveShelf } = require('../knowledge-folders');

function createKnowledge({ dir, pickFolder, openPath, showItem, readLink, oneDrive, portable, makeWorker = () => new Worker(path.join(__dirname, 'worker.js'), { workerData: { dir } }) }) {
  let worker, next = 0;
  const waiting = new Map();
  let resolvedKey, resolvedAt = 0, resolving;
  const fail = (error) => {
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
    worker = undefined;
    resolvedKey = undefined;
  };
  function call(method, ...args) {
    if (!worker) {
      worker = makeWorker();
      worker.on('message', ({ id, result, error }) => {
        const request = waiting.get(id);
        waiting.delete(id);
        if (error) request?.reject(new Error(error));
        else request?.resolve(result);
      });
      worker.on('error', fail);
      worker.on('exit', () => fail(new Error('Bộ đọc tài liệu đã dừng.')));
      worker.unref?.();
    }
    return new Promise((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve, reject });
      worker.postMessage({ id, method, args });
    });
  }

  async function syncFolders(force = false) {
    if (!portable) return;
    if (resolving) await resolving;
    const entries = portable.list();
    const key = JSON.stringify(entries);
    if (!force && key === resolvedKey && Date.now() - resolvedAt < 30000) return;
    resolving = Promise.all(entries.map(async (entry) => {
      const { id, shelf, source } = entry;
      try { return { id, shelf, source, path: await oneDrive.resolve(source) }; }
      catch (error) { return { id, shelf, source, error: error.message }; }
    })).then(async (folders) => {
      await call('syncOneDriveFolders', folders);
      resolvedKey = key;
      resolvedAt = Date.now();
    }).finally(() => { resolving = undefined; });
    await resolving;
  }

  async function info() { await syncFolders(); return call('info'); }

  // Chỉ mở tệp đã có trong chỉ mục, không mở đường dẫn tuỳ ý từ giao diện.
  async function known(file) {
    if (typeof file !== 'string' || !(await call('has', file))) throw new Error('Tệp không có trong kho.');
    return file;
  }

  const handlers = {
    'kb:info': info,
    'kb:add-folder': async (shelf, many, source) => {
      if (source !== undefined) {
        if (!portable || !oneDriveShelf(shelf)) throw new Error('Ngăn này chưa hỗ trợ đường dẫn OneDrive.');
        portable.add(source, shelf);
        return info();
      }
      const folder = await pickFolder(shelf !== 'projects' ? 'Chọn thư mục đưa vào ngăn' : many ? 'Chọn thư mục chứa nhiều dự án' : 'Chọn thư mục của một dự án');
      if (!folder) return info();
      const relative = portable && oneDriveShelf(shelf) && oneDrive.relativeFor(folder);
      if (!relative) return call('addFolder', folder, shelf, !!many);
      portable.add(relative, shelf);
      return info();
    },
    'kb:remove-folder': async (folder, oneDriveId) => {
      if (!oneDriveId) return call('removeFolder', folder);
      if ((await call('info')).progress.running) throw new Error('Đang quét. Hãy dừng trước khi bỏ thư mục.');
      portable.remove(oneDriveId);
      return info();
    },
    'kb:match': async (lists) => { await syncFolders(); return call('match', lists); },
    'kb:bind': async (list) => {
      const folder = await pickFolder('Chọn thư mục của dự án này');
      return folder ? call('bind', String(list), folder) : call('info');
    },
    'kb:unbind': (list) => call('unbind', String(list)),
    'kb:create-shelves': async () => {
      const folder = await pickFolder('Chọn nơi tạo bộ ngăn (ví dụ thư mục Kho)');
      return folder ? call('createShelves', folder) : call('info');
    },
    // Lối tắt trong dự án được quét cùng; chỉ tiến trình chính đọc được đích của tệp .lnk.
    'kb:scan': async (shelf) => {
      const scope = String(shelf || '');
      await syncFolders(true);
      if (readLink && (!scope || scope.split('/')[0] === 'projects')) {
        const found = await call('shortcuts', scope);
        await call('setShortcuts', scope, found.map((lnk) => {
          try { return { lnk, target: readLink(lnk) }; } catch { return { lnk, target: '' }; }
        }));
      }
      return call('scan', scope);
    },
    'kb:stop': () => call('stop').then(() => call('info')),
    'kb:search': (query, filter) => call('search', String(query), filter || {}),
    'kb:page': (file, page) => call('pageText', file, page),
    'kb:list': (status) => call('list', status),
    'kb:standard': (file) => call('standard', String(file)),
    'kb:rename': (file, name, code) => call('rename', String(file), String(name), String(code || '')),
    'kb:annotate': (file, input) => call('annotate', String(file), input),
    'kb:open': async (file) => {
      const error = await openPath(await known(file));
      if (error) throw new Error(error);
    },
    'kb:reveal': async (file) => showItem(await known(file)),
    'kb:browse': (shelf, rel) => call('browse', String(shelf), String(rel || '')),
    // Lối tắt có thể trỏ tới chương trình: chỉ mở khi đích là thư mục, còn lại chỉ chỉ ra tệp lối tắt.
    'kb:open-folder': async (shelf, rel) => {
      const found = await call('target', String(shelf), String(rel || ''));
      let to = found.path;
      if (found.link) {
        try { to = readLink(found.path); } catch { to = ''; }
        if (!to || !fs.statSync(to, { throwIfNoEntry: false })?.isDirectory()) return showItem(found.path);
      }
      const error = await openPath(to);
      if (error) throw new Error(error);
    },
  };
  const stop = () => { void worker?.terminate(); };
  return { handlers, stop };
}

module.exports = { createKnowledge };
