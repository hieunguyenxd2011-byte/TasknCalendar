// Windows đọc app-status.json trong thư mục mã nguồn của từng hồ sơ ứng dụng rồi lưu vào hồ sơ để đồng bộ.
// Chỉ đọc đúng tệp đó, không đọc gì khác trong thư mục.
const nodeFiles = require('node:fs/promises');
const { win32 } = require('node:path');
const { localPath } = require('./attachments');
const { cleanFeed, sameFeed } = require('./app-feed');
const { validProfile } = require('./app-profiles');

const STATUS_FILE = 'app-status.json';
const SIZE_LIMIT = 512 * 1024;
const folderOf = (profile) => profile.oneDriveSource || profile.source || '';
// TasknCalendar đã có nhật ký đi kèm chương trình.
const builtIn = (profile) => profile.id === 'taskncalendar' || profile.name.trim().toLowerCase() === 'taskncalendar';

function createAppStatus({ store, oneDrive, changed = () => {}, files = nodeFiles, join = win32.join }) {
  async function read(profile) {
    let file;
    try {
      const folder = profile.oneDriveSource ? await oneDrive.resolve(profile.oneDriveSource) : localPath(profile.source) && profile.source;
      if (!folder) return { state: 'nofolder' };
      file = join(folder, STATUS_FILE);
    } catch { return { state: 'nofolder' }; }
    try {
      const info = await files.stat(file);
      if (!info.isFile() || info.size > SIZE_LIMIT) return { state: 'invalid' };
      const feed = cleanFeed(JSON.parse(String(await files.readFile(file, 'utf8')).replace(/^﻿/, '')));
      return feed ? { state: 'ok', feed } : { state: 'invalid' };
    } catch (error) { return { state: error.code === 'ENOENT' ? 'missing' : 'invalid' }; }
  }

  function apply(id, folder, feed) {
    const data = store.load(), previous = data.local;
    const old = (previous.appProfiles || []).find((entry) => entry.id === id);
    // Hồ sơ có thể đã bị sửa hay xoá trong lúc đọc tệp.
    if (!old || folderOf(old) !== folder || (old.feed && sameFeed(old.feed, feed))) return false;
    // Máy khác có thể đã ghi bản mới hơn trong khi OneDrive ở máy này chưa kịp tải về.
    if (old.feed?.updated && feed.updated < old.feed.updated) return false;
    const next = { ...old, feed };
    if (!validProfile(next)) return false;
    data.local = { ...previous, appProfiles: previous.appProfiles.map((entry) => entry === old ? next : entry) };
    try { store.save(); }
    catch (error) { data.local = previous; throw error; }
    return true;
  }

  let running = null;
  async function run() {
    const states = {};
    let updated = false;
    for (const profile of [...(store.load().local.appProfiles || [])]) {
      const folder = folderOf(profile);
      if (!folder || builtIn(profile)) continue;
      const result = await read(profile);
      states[profile.id] = result.state;
      if (result.feed && apply(profile.id, folder, result.feed)) updated = true;
    }
    if (updated) changed();
    return { states };
  }

  const refresh = () => running || (running = run().finally(() => { running = null; }));
  let timer = null;
  return {
    refresh,
    start(period = 60000) {
      if (timer) return;
      const tick = () => void refresh().catch(() => {});
      timer = setInterval(tick, period);
      timer.unref?.();
      setTimeout(tick, 4000).unref?.();
    },
    stop() { clearInterval(timer); timer = null; },
  };
}

module.exports = { createAppStatus, STATUS_FILE };
