// Danh sách lời nhắc sắp tới, tính trên thiết bị (đúng múi giờ) rồi gửi lên máy chủ để đẩy tới iPhone, iPad.
// Cùng quy tắc với nhắc việc khi ứng dụng đang mở (renderer/reminders.js). Chỉ gồm dữ liệu cục bộ được đồng bộ.
const Recur = require('../renderer/recur');
const Reminders = require('../renderer/reminders');
const { captionTitle } = require('../renderer/project-stats');

const DAY = 86400000;
const HORIZON_DAYS = 45; // đủ dài để không mở ứng dụng vài tuần vẫn được nhắc
const LATE_MS = 15 * 60000; // cùng giá trị với máy chủ
const MAX_ITEMS = 300;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const pad = (n) => String(n).padStart(2, '0');
const clockText = (date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
const dayText = (date) => `${date.getDate()}/${date.getMonth() + 1}`;
const sameDay = (a, b) => a.toDateString() === b.toDateString();

// Phần cài đặt nhắc việc dùng chung giữa các thiết bị, viết theo một thứ tự cố định để so sánh được.
function reminderPrefs(settings) {
  const calendarReminders = Object.fromEntries(Object.entries(settings.calendarReminders || {})
    .filter(([key, value]) => key.startsWith('local|') && Number.isInteger(value) && value >= 0)
    .sort(([a], [b]) => a.localeCompare(b)));
  return JSON.stringify({ reminder: Math.max(0, Math.trunc(+settings.reminder || 0)), calendarReminders });
}

function applyPrefs(settings, text) {
  const prefs = JSON.parse(text);
  const others = Object.entries(settings.calendarReminders || {}).filter(([key]) => !key.startsWith('local|'));
  settings.reminder = prefs.reminder;
  settings.calendarReminders = { ...Object.fromEntries(others), ...prefs.calendarReminders };
}

function buildSchedule(local, settings, now = Date.now()) {
  const until = now + HORIZON_DAYS * DAY;
  const lists = new Map(local.taskLists.map((list) => [list.id, list]));
  const title = (item) => {
    const list = lists.get(item.listId || item.projectId);
    return captionTitle(item.title, list?.project ? list.name : '').slice(0, 120) || '(Không có tiêu đề)';
  };
  const items = [];
  const add = (key, at, heading, body) => {
    if (Number.isFinite(at) && at + LATE_MS > now && at <= until) items.push({ key: key.slice(0, 300), at, title: heading, body: body.slice(0, 160) });
  };

  const from = new Date(now - 2 * DAY), to = new Date(until + (Reminders.LOOKAHEAD_DAYS + 1) * DAY);
  for (const event of local.events) {
    const allDay = !!event.allDay;
    const date = (value) => (allDay ? Recur.parseYmd(value) : new Date(value));
    const occurrences = event.recurrence
      ? Recur.expand(event, from, to).map((o) => ({ start: o.start, id: '#' + o.occ, text: allDay ? Recur.ymd(o.start) : o.start.toISOString() }))
      : [{ start: date(event.start), id: '', text: event.start }];
    const explicit = Array.isArray(event.reminders);
    const fallback = explicit ? 0 : settings.calendarReminders?.['local|' + event.calId] ?? (+settings.reminder || 0);
    for (const minutes of explicit ? event.reminders : fallback ? [fallback] : []) {
      for (const { start, id, text } of occurrences) {
        const at = Reminders.fireTime(start, allDay, minutes, explicit);
        const other = sameDay(start, new Date(at)) ? '' : ' ngày ' + dayText(start);
        const when = allDay ? 'Cả ngày' + (other || ' hôm nay') : `Bắt đầu lúc ${clockText(start)}${other}`;
        add(`local|${event.calId}|${event.id}${id}|${text}|${minutes}`, at, title(event), when + (event.location ? ' · ' + event.location : ''));
      }
    }
  }
  for (const task of local.tasks) {
    if (task.done || task.project?.archived || !task.due || !TIME.test(task.time)) continue;
    add(`task|${task.id}|${task.due}T${task.time}`, +new Date(`${task.due}T${task.time}:00`), title(task), `Công việc lúc ${task.time}`);
  }
  return items.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key)).slice(0, MAX_ITEMS);
}

module.exports = { buildSchedule, reminderPrefs, applyPrefs };
