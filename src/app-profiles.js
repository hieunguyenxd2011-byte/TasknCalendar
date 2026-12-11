const { randomUUID } = require('node:crypto');
const { oneDriveParts } = require('./onedrive-path');
const { cleanFeed, sameFeed } = require('./app-feed');

const statuses = ['development', 'testing', 'released', 'paused'];
const releaseStatuses = ['development', 'testing', 'released'];
const links = ['repository', 'live', 'download', 'handover', 'admin'];
// Nhật ký của hồ sơ: ghi chú, quyết định, vướng mắc, ý tưởng theo ngày.
const journalKinds = ['note', 'decision', 'issue', 'idea'];
const JOURNAL_LIMIT = 200;

function validDay(date, label) {
  const time = new Date(date + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+time) || time.toISOString().slice(0, 10) !== date) throw new Error(label + ' không hợp lệ.');
}

function journalEntry(input, id) {
  const date = field(input.date, 10, 'Ngày');
  const text = field(input.text, 2000, 'Nội dung');
  if (!date || !text) throw new Error('Hãy nhập ngày và nội dung.');
  validDay(date, 'Ngày ghi');
  const kind = journalKinds.includes(input.kind) ? input.kind : null;
  if (!kind) throw new Error('Loại ghi chú không hợp lệ.');
  return { id, date, kind, text };
}

function field(input, limit, label) {
  const value = typeof input === 'string' ? input.trim() : '';
  if (value.length > limit) throw new Error(label + ' tối đa ' + limit + ' ký tự.');
  return value;
}

function safeLink(input) {
  const value = field(input, 1500, 'Liên kết');
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password) return value;
  } catch { /* Báo cùng lỗi cho địa chỉ không hợp lệ. */ }
  throw new Error('Liên kết phải bắt đầu bằng https:// và không chứa thông tin đăng nhập.');
}

function release(input, id) {
  const version = field(input.version, 45, 'Phiên bản');
  const platform = field(input.platform, 40, 'Nền tảng');
  const status = input.status;
  if (!version || !platform || !releaseStatuses.includes(status)) throw new Error('Hãy nhập nền tảng, phiên bản và trạng thái.');
  const date = field(input.date, 10, 'Ngày');
  if (date) {
    const time = new Date(date + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+time) || time.toISOString().slice(0, 10) !== date) throw new Error('Ngày phiên bản không hợp lệ.');
  } else if (status === 'released') throw new Error('Hãy nhập ngày phát hành.');
  return { id, platform, version, status, date, notes: field(input.notes, 1200, 'Ghi chú'), url: safeLink(input.url) };
}

function profile(input, id, releases) {
  const name = field(input.name, 100, 'Tên ứng dụng');
  if (!name || !statuses.includes(input.status)) throw new Error('Hãy nhập tên và trạng thái ứng dụng.');
  const folder = field(input.oneDriveSource || input.source, 500, 'Đường dẫn mã nguồn');
  const inOneDrive = oneDriveParts(folder);
  const source = inOneDrive ? '' : folder;
  if (source && (input.oneDriveSource || !/^[a-z]:[\\/]/i.test(source) || source.slice(2).includes(':'))) {
    throw new Error('Nhập đường dẫn Windows đầy đủ hoặc đường dẫn bắt đầu bằng OneDrive\\.');
  }
  return { id, name, status: input.status, projectId: field(input.projectId, 100, 'Mã dự án') || null,
    description: field(input.description, 1800, 'Mô tả'), nextStep: field(input.nextStep, 300, 'Việc tiếp theo'),
    blocker: field(input.blocker, 300, 'Vướng mắc'), source,
    ...(inOneDrive ? { oneDriveSource: folder } : {}),
    ...Object.fromEntries(links.map((key) => [key, safeLink(input[key])])), releases };
}

function validProfile(value) {
  try {
    if (!Array.isArray(value.releases) || value.releases.length > 60) return false;
    const fields = profile(value, value.id, value.releases);
    if (Object.entries(fields).some(([key, field]) => field !== value[key])) return false;
    const ids = new Set(), versions = new Set();
    for (const item of value.releases) {
      const entry = release(item, item.id);
      if (Object.entries(entry).some(([key, field]) => field !== item[key])) return false;
      const key = JSON.stringify([entry.platform.toLowerCase(), entry.version.toLowerCase()]);
      if (typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) || versions.has(key)) return false;
      ids.add(entry.id);
      versions.add(key);
    }
    // Hồ sơ từ bản trước 1.3.94 không có `journal`.
    if (value.journal !== undefined) {
      if (!Array.isArray(value.journal) || value.journal.length > JOURNAL_LIMIT) return false;
      const notes = new Set();
      for (const item of value.journal) {
        const entry = journalEntry(item, item.id);
        if (Object.entries(entry).some(([key, field]) => field !== item[key]) || Object.keys(item).length !== 4) return false;
        if (typeof entry.id !== 'string' || !entry.id || entry.id.length > 100 || notes.has(entry.id)) return false;
        notes.add(entry.id);
      }
    }
    // Trạng thái đọc từ app-status.json (từ 1.3.98).
    if (value.feed !== undefined && !sameFeed(cleanFeed(value.feed), value.feed)) return false;
    // Giới hạn dưới ngưỡng một bản ghi của máy chủ kể cả khi nhiều ghi chú và liên kết dài.
    return JSON.stringify(value).length <= 180000;
  } catch { return false; }
}

function createAppProfiles(store) {
  const update = (id, transform) => {
    const data = store.load();
    const previous = data.local;
    const profiles = previous.appProfiles || [];
    const old = profiles.find((entry) => entry.id === id);
    if (id && !old) throw new Error('Hồ sơ ứng dụng không còn tồn tại.');
    const next = transform(old, previous);
    if (next && !validProfile(next)) throw new Error('Hồ sơ ứng dụng vượt giới hạn lưu trữ.');
    data.local = { ...previous, appProfiles: next && !old ? [...profiles, next]
      : next ? profiles.map((entry) => entry === old ? next : entry) : profiles.filter((entry) => entry !== old) };
    try { store.save(); }
    catch (error) { data.local = previous; throw error; }
    return { entry: next, profiles: data.local.appProfiles };
  };

  return {
    'app-profile:save': (input) => update(input.id, (old, local) => {
      const id = old?.id || (input.taskncalendar === true ? 'taskncalendar' : randomUUID());
      if (!old && local.appProfiles?.some((entry) => entry.id === id)) throw new Error('Hồ sơ TasknCalendar đã tồn tại.');
      const next = profile(input, id, old?.releases || []);
      if (old?.journal) next.journal = old.journal;
      // Đổi thư mục mã nguồn thì bỏ trạng thái đọc từ thư mục cũ.
      if (old?.feed && old.source === next.source && old.oneDriveSource === next.oneDriveSource) next.feed = old.feed;
      if (next.projectId && next.projectId !== old?.projectId && !local.taskLists.some((list) => list.id === next.projectId && list.project)) {
        throw new Error('Dự án đã chọn không còn tồn tại.');
      }
      return next;
    }),
    'app-profile:delete': ({ id }) => update(id, () => null),
    'app-release:save': ({ appId, ...input }) => update(appId, (old) => {
      if (!old) throw new Error('Hãy chọn ứng dụng.');
      const existing = old.releases.find((entry) => entry.id === input.id);
      if (input.id && !existing) throw new Error('Phiên bản đã bị xoá.');
      const next = release(input, existing?.id || randomUUID());
      const samePlatform = (entry) => entry.platform.toLowerCase() === next.platform.toLowerCase();
      if (old.releases.some((entry) => entry !== existing && samePlatform(entry) && entry.version.toLowerCase() === next.version.toLowerCase())) {
        throw new Error('Nền tảng này đã có phiên bản cùng số.');
      }
      next.platform = old.releases.find((entry) => entry !== existing && samePlatform(entry))?.platform || next.platform;
      return { ...old, releases: existing ? old.releases.map((entry) => entry === existing ? next : entry) : [next, ...old.releases] };
    }),
    'app-release:delete': ({ appId, id }) => update(appId, (old) => {
      if (!old?.releases.some((entry) => entry.id === id)) throw new Error('Phiên bản không còn tồn tại.');
      return { ...old, releases: old.releases.filter((entry) => entry.id !== id) };
    }),
    'app-journal:save': ({ appId, ...input }) => update(appId, (old) => {
      if (!old) throw new Error('Hãy chọn ứng dụng.');
      const journal = old.journal || [];
      const existing = journal.find((entry) => entry.id === input.id);
      if (input.id && !existing) throw new Error('Ghi chú đã bị xoá.');
      if (!existing && journal.length >= JOURNAL_LIMIT) throw new Error(`Nhật ký đã đủ ${JOURNAL_LIMIT} ghi chú; hãy xoá bớt ghi chú cũ.`);
      const next = journalEntry(input, existing?.id || randomUUID());
      return { ...old, journal: existing ? journal.map((entry) => entry === existing ? next : entry) : [next, ...journal] };
    }),
    'app-journal:delete': ({ appId, id }) => update(appId, (old) => {
      if (!old?.journal?.some((entry) => entry.id === id)) throw new Error('Ghi chú không còn tồn tại.');
      return { ...old, journal: old.journal.filter((entry) => entry.id !== id) };
    }),
  };
}

module.exports = { createAppProfiles, validProfile };
