const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { deviceId, index, snapshot, validRecord, capture, merge, toLocal } = require('./records');

const fileName = /^([a-f0-9-]{36})\.json$/;
const maxBytes = 64 * 1024 * 1024;
const interval = 10000;

async function readReplica(file, device) {
  const stat = await fs.stat(file);
  if (!stat.isFile() || stat.size > maxBytes) throw new Error('Kích thước tệp đồng bộ không hợp lệ.');
  const value = JSON.parse(await fs.readFile(file, 'utf8'));
  const extensions = ['appProfiles', 'knowledgeFolders'];
  if (value?.format !== 1 || value.device !== device || !Array.isArray(value.records) ||
      extensions.some((key) => value[key] !== undefined && (!Array.isArray(value[key]) || value[key].some((row) => row?.collection !== key)))) {
    throw new Error('Tệp đồng bộ không đúng định dạng TasknCalendar.');
  }
  const rows = [...value.records, ...extensions.flatMap((key) => value[key] || [])];
  if (!rows.every(validRecord) || index(rows).size !== rows.length) throw new Error('Tệp có bản ghi đồng bộ không hợp lệ.');
  return rows;
}

function createLocalSync(store, notify) {
  let running, timer, publishTimer, lastSync = null, message = '';
  const status = () => ({ folder: store.load().localSync?.folder || '', lastSync, message });
  async function exchange() {
    const initial = store.load().localSync;
    if (!initial) return status();
    const { folder, device } = initial;
    const peers = await fs.readdir(folder);
    const received = [];
    let unreadable = 0, ownPresent = false;
    for (const name of peers) {
      const peer = fileName.exec(name)?.[1];
      if (!peer || !deviceId.test(peer)) continue;
      if (peer === device) { ownPresent = true; continue; }
      try {
        for (const row of await readReplica(path.join(folder, name), peer)) received.push(row);
      }
      catch { unreadable++; }
    }
    const current = store.load().localSync;
    if (current?.device !== device) return status();
    const merged = merge(current, received);
    if (merged !== current) {
      store.commitLocalSync(toLocal(merged.records), merged);
      notify();
    }
    const latest = store.load().localSync;
    // Bản cũ đọc records; trường mở rộng giữ hồ sơ ứng dụng trong cùng tệp đồng bộ.
    const extended = new Set(['appProfiles', 'knowledgeFolders']);
    const body = JSON.stringify({ format: 1, device, records: latest.records.filter((row) => !extended.has(row.collection)),
      ...Object.fromEntries([...extended].map((key) => [key, latest.records.filter((row) => row.collection === key)])) });
    const file = path.join(folder, device + '.json');
    const previous = ownPresent ? await fs.readFile(file, 'utf8').catch(() => null) : null;
    if (previous !== body) {
      if (Buffer.byteLength(body) > maxBytes) throw new Error('Dữ liệu vượt quá giới hạn kích thước tệp đồng bộ.');
      const temp = path.join(folder, device + '.tmp');
      await fs.writeFile(temp, body);
      await fs.rename(temp, file);
    }
    lastSync = new Date().toISOString();
    message = unreadable ? 'Một số tệp trên máy khác chưa đọc được. Ứng dụng sẽ thử lại.' : '';
    return status();
  }
  function run() {
    if (!running) running = exchange().catch((error) => {
      message = 'Chưa đồng bộ được: ' + error.message;
      return status();
    }).finally(() => { running = undefined; });
    return running;
  }
  async function connect(parentFolder) {
    if (store.load().localSync) throw new Error('Máy này đã chọn thư mục đồng bộ.');
    const folder = path.join(parentFolder, 'TasknCalendar-Sync');
    await fs.mkdir(folder, { recursive: true });
    const data = store.load();
    if (data.localSync) throw new Error('Máy này đã chọn thư mục đồng bộ.');
    const records = [...snapshot(data.local).values()].map((entry) => ({ ...entry, value: structuredClone(entry.value), author: null, clock: 0 }));
    store.backupLocal();
    store.commitLocalSync(data.local, { folder, device: randomUUID(), clock: 0, records });
    lastSync = null; message = '';
    return run();
  }
  async function disconnect() {
    if (running) await running;
    const data = store.load();
    store.commitLocalSync(data.local, undefined);
    lastSync = null; message = '';
    return status();
  }
  return {
    status, run, connect, disconnect,
    schedule() {
      clearTimeout(publishTimer);
      publishTimer = setTimeout(() => {
        if (running) void running.then(run);
        else void run();
      }, 350);
    },
    start() { timer = setInterval(run, interval); void run(); },
    stop() { clearInterval(timer); clearTimeout(publishTimer); },
  };
}

module.exports = { capture, createLocalSync, snapshot };
