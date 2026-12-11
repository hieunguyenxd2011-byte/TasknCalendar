// Xử lý các lệnh từ giao diện, dùng chung cho bản Windows (IPC) và bản web.
const crypto = require('crypto');
const backup = require('./backup');
const { createHistory } = require('./undo');
const { createAppProfiles } = require('./app-profiles');

const taskKey = (t) => `${t.accountId}|${t.listId}|${t.id}`;
// Thông tin tài khoản đưa ra giao diện (không kèm token).
const publicAccounts = (store) => store.load().accounts.map(({ id, provider, email, name, color }) => ({ id, provider, email, name, color }));

function createHandlers({ store, evsvc, manage, projectsvc, P, cloud, openExternal, onSettings = () => {} }) {
  const prov = (id) => { const a = store.load().accounts.find((x) => x.id === id); if (!a) throw new Error('Không tìm thấy tài khoản'); return P[a.provider]; };
  const uid = () => crypto.randomUUID();

  // Lệnh ghi dữ liệu được ghi nhớ để hoàn tác bằng Ctrl+Z (thêm kênh history:undo).
  return createHistory(store).wrap({
    ...createAppProfiles(store),
    'state:get': () => {
      const d = store.load();
      return { settings: d.settings, accounts: publicAccounts(store), local: d.local, colors: d.eventColors, tz: Intl.DateTimeFormat().resolvedOptions().timeZone };
    },
    'settings:save': (s) => { const d = store.load(); d.settings = { ...d.settings, ...s }; store.save(); onSettings(); return d.settings; },
    // Đồng bộ sự kiện cho khoảng thời gian [min, max]. `failed` liệt kê tài khoản/lịch chưa đọc được
    // để giao diện giữ lại dữ liệu cũ của chúng.
    'sync:events': async (min, max, hidden = [], pages) => {
      const d = store.load(); const calendars = []; const events = []; const errors = []; const failed = [];
      const pageLimit = Number.isInteger(pages) && pages > 0 && pages <= 40 ? pages : undefined;
      await Promise.all(d.accounts.map(async (a) => {
        try {
          const cals = await P[a.provider].calendars(a.id);
          for (const c of cals) calendars.push({ ...c, color: (d.calColors || {})[a.id + '|' + c.id] || c.color, accountId: a.id });
          await Promise.all(cals.filter((c) => !hidden.includes(a.id + '|' + c.id)).map(async (c) => {
            try { events.push(...await P[a.provider].events(a.id, c.id, min, max, pageLimit)); }
            catch (e) { errors.push(`${a.email} / ${c.name}: ${e.message}`); failed.push(a.id + '|' + c.id); }
          }));
        } catch (e) { errors.push(`${a.email}: ${e.message}`); failed.push(a.id); }
      }));
      return { calendars, events, errors, failed };
    },

    'sync:tasks': async () => {
      const d = store.load(); const lists = []; const tasks = []; const errors = []; const failed = [];
      await Promise.all(d.accounts.map(async (a) => {
        try {
          const ls = await P[a.provider].taskLists(a.id);
          for (const l of ls) lists.push({ ...l, accountId: a.id });
          await Promise.all(ls.map(async (l) => { try { tasks.push(...await P[a.provider].tasks(a.id, l.id)); } catch (e) { errors.push(`${a.email} / ${l.name}: ${e.message}`); failed.push(a.id + '|' + l.id); } }));
        } catch (e) { errors.push(`${a.email}: ${e.message}`); failed.push(a.id); }
      }));
      return {
        failed,
        lists,
        tasks: tasks.map((t) => {
          const key = taskKey(t);
          const time = t.due ? d.taskTimes[key] || null : null;
          return { ...t, time, durationMinutes: time ? d.taskDurations[key] || null : null, calendarKey: d.taskCalendars[key] || null };
        }),
        errors
      };
    },

    'event:save': (ev) => evsvc.save(ev),
    'event:delete': (ev, scope) => evsvc.remove(ev, scope),
    'event:restore': (ev) => evsvc.restore(ev),
    'event:series': (ev) => evsvc.series(ev),
    'item:convert': (input) => evsvc.convertLocal(input),
    'event:compose-mail': ({ recipients, subject }) => {
      const emails = Array.isArray(recipients) ? [...new Set(recipients.filter((value) =>
        typeof value === 'string' && /^[^\s@,;<>?:]+@[^\s@,;<>?:]+\.[^\s@,;<>?:]+$/.test(value)
      ))] : [];
      if (!emails.length) throw new Error('Sự kiện chưa có email khách mời hợp lệ');
      const to = emails.map((value) => encodeURIComponent(value).replace('%40', '@')).join(',');
      const topic = encodeURIComponent(String(subject || '').replace(/[\r\n]/g, ' '));
      return openExternal(`mailto:${to}?subject=${topic}`);
    },
    'cal:add': (o) => evsvc.addCalendar(o),
    'cal:update': (o) => evsvc.updateCalendar(o),
    'cal:subscribe': (o) => evsvc.subscribeCalendar(o),
    'cal:delete': (input) => manage.deleteCalendar(input),
    'list:save': (input) => manage.saveList(input),
    'list:delete': (input) => manage.deleteList(input),
    'project:delete-column': (input) => projectsvc.deleteColumn(input),
    'project:save': (input) => projectsvc.saveProject(input),
    'project:move': (move) => projectsvc.moveProjectCard(move),
    'project:checklist-done': (input) => projectsvc.setChecklistDone(input),
    'project:checklist-schedule': (input) => projectsvc.setChecklistSchedule(input),
    'project:checklist-session': (input) => projectsvc.setChecklistSession(input),
    'project:rename-folder': (input) => projectsvc.renameFolder(input),
    'project:declare-folder': (input) => projectsvc.declareFolder(input),
    'project:remove-folder': (input) => projectsvc.removeFolder(input),
    'task:save': async (t) => {
      if (!t.title) throw new Error('Thiếu tiêu đề công việc');
      t.color = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color.toLowerCase() : null;
      t.time = t.due && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t.time) ? t.time : null;
      if (!t.time || !Number.isInteger(t.durationMinutes) || t.durationMinutes < 1 || t.durationMinutes > 1440) t.durationMinutes = null;
      t.calendarKey = typeof t.calendarKey === 'string' && /^[^|]+\|[^|]+$/.test(t.calendarKey) ? t.calendarKey : null;
      if (t.accountId === 'local') {
        const d = store.load(); const L = d.local.tasks;
        if (!t.id) t.id = uid();
        const i = L.findIndex((x) => x.id === t.id);
        projectsvc.taskProject(d.local, t, L[i]);
        if (i >= 0) L[i] = t; else L.push(t);
        store.save(); return t;
      }
      const saved = await prov(t.accountId).saveTask(t);
      const d = store.load(); const k = taskKey(saved);
      if (t.color) d.eventColors['task:' + k] = t.color; else delete d.eventColors['task:' + k];
      if (t.time && saved.due) d.taskTimes[k] = t.time; else delete d.taskTimes[k];
      if (d.taskTimes[k] && t.durationMinutes) d.taskDurations[k] = t.durationMinutes; else delete d.taskDurations[k];
      if (t.calendarKey) d.taskCalendars[k] = t.calendarKey; else delete d.taskCalendars[k];
      store.save();
      return { ...saved, color: t.color || undefined, time: d.taskTimes[k] || null, durationMinutes: d.taskDurations[k] || null, calendarKey: d.taskCalendars[k] || null };
    },
    'task:delete': async (t) => {
      if (t.accountId === 'local') { const d = store.load(); d.local.tasks = d.local.tasks.filter((x) => x.id !== t.id); store.save(); return true; }
      await prov(t.accountId).deleteTask(t);
      const d = store.load();
      const k = taskKey(t);
      delete d.eventColors['task:' + k];
      delete d.taskTimes[k];
      delete d.taskDurations[k];
      delete d.taskCalendars[k];
      store.save();
      return true;
    },

    'open:external': (url) => { if (/^https:\/\//.test(url)) return openExternal(url); },
    // Đồng bộ qua máy chủ
    'ai:draft': (input) => cloud.draftWithAi(input),
    'ai:voice': (input) => cloud.voiceWithCala(input),
    'ai:ask': (input) => cloud.askCala(input),
    'cloud:status': () => cloud.status(),
    'cloud:connect': (input) => cloud.connect(input),
    'cloud:run': () => cloud.run(),
    'cloud:disconnect': () => cloud.disconnect(),
    'cloud:code': () => cloud.createCode(),
    'push:key': () => cloud.pushKey(),
    'push:subscribe': (subscription) => cloud.pushSubscribe(subscription),
    'push:unsubscribe': () => cloud.pushUnsubscribe(),
    'push:test': () => cloud.pushTest(),
    'cloud:devices': () => cloud.devices(),
    'cloud:revoke': (id) => cloud.revoke(id),
  });
}

// Câu hỏi trước khi nhập tệp sao lưu; trả lời 0 = Gộp, 1 = Thay thế toàn bộ, 2 = Huỷ.
function importQuestion(data, incoming) {
  const syncNote = data.localSync || data.cloudSync ? '\nĐang bật đồng bộ: mục bị xoá cũng sẽ bị xoá trên các thiết bị khác.' : '';
  return {
    message: `File sao lưu có ${incoming.events.length} sự kiện và ${incoming.tasks.length} công việc${incoming.appProfiles?.length ? ', cùng ' + incoming.appProfiles.length + ' hồ sơ ứng dụng' : ''}.`,
    detail: `Gộp: chỉ thêm các mục còn thiếu, giữ nguyên dữ liệu đang có.\nThay thế: dữ liệu đang có được thay bằng nội dung file; mục không có trong file sẽ bị xoá.${syncNote}\n\nDữ liệu hiện tại được tự động sao lưu trước khi nhập.`,
    buttons: ['Gộp', 'Thay thế toàn bộ', 'Huỷ'],
  };
}

function applyImport(store, incoming, response) {
  if (response !== 0 && response !== 1) return false;
  // Đọc dữ liệu sau hộp thoại vì đồng bộ có thể đã cập nhật trong lúc chờ.
  const d = store.load(), previous = d.local;
  const result = (response === 1 ? backup.replace : backup.merge)(previous, incoming);
  const saved = store.backupLocal('import');
  d.local = result.local;
  try { store.save(); } catch (error) { d.local = previous; throw error; }
  const summary = `${result.events} sự kiện, ${result.tasks} công việc${result.applications ? ', ' + result.applications + ' hồ sơ ứng dụng' : ''}`;
  return { message: `${response === 1 ? 'Đã thay thế bằng' : 'Đã thêm'} ${summary}. Bản trước khi nhập: ${String(saved).split(/[\\/]/).pop()}` };
}

module.exports = { createHandlers, publicAccounts, importQuestion, applyImport };
