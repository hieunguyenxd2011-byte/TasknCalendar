// Tiện ích chung, ngày giờ, trạng thái, thông báo ngắn.
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const DOW = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const DAY = 86400000, HOUR_PX = 48, MINUTE = 60000, DAY_MINUTES = 1440, GRID_STEP = 15;
// Các lệnh ghi: kết quả đồng bộ nền đọc trước hoặc trong lúc ghi sẽ bị bỏ qua.
const WRITE_CHANNELS = new Set(['event:save', 'event:delete', 'event:restore', 'item:convert', 'task:save', 'task:delete', 'cal:add', 'cal:update', 'cal:subscribe', 'history:undo', 'app-profile:save', 'app-profile:delete', 'app-release:save', 'app-release:delete', 'app-journal:save', 'app-journal:delete']);
const writes = { pending: 0, version: 0 };
const ipc = async (ch, ...a) => {
  const write = WRITE_CHANNELS.has(ch);
  if (write) { writes.pending++; writes.version++; }
  try { return await window.api.invoke(ch, ...a); }
  catch (e) { throw new Error(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); }
  finally { if (write) { writes.pending--; writes.version++; refreshRemoteLater(); } }
};

// Cửa sổ Windows đang ẩn hoặc thu nhỏ. Bản web không báo vì trình duyệt tự tiết chế tab ẩn.
let windowAwake = true;
window.api.onWindowAwake?.((awake) => {
  if (awake === windowAwake) return;
  windowAwake = awake;
  document.documentElement.classList.toggle('window-asleep', !awake);
  if (awake) document.dispatchEvent(new Event('window-awake'));
});

/* ---------- ngày giờ ---------- */
const sod = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
function weekStart(d) { const x = sod(d); const diff = (x.getDay() - S.settings.weekStart + 7) % 7; return addDays(x, -diff); }
function isoWeek(d) { const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())); const n = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - n); const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1)); return Math.ceil(((t - y0) / DAY + 1) / 7); }
const fmtTime = (d) => S.settings.hour24 === false ? `${((d.getHours() + 11) % 12) + 1}:${pad(d.getMinutes())} ${d.getHours() < 12 ? 'SA' : 'CH'}` : hhmm(d);
const viewLabels = { day: 'Ngày', week: 'Tuần', month: 'Tháng', '7day': 'Tùy chỉnh', agenda: 'Lịch biểu', year: 'Năm' };
const validView = (view) => Object.hasOwn(viewLabels, view) ? view : 'week';
const customDayOptions = [2, 3, 4, 5, 6, 7];
const customDayCount = (n) => customDayOptions.includes(n) ? n : 7;
const isWeekend = (d) => d.getDay() % 6 === 0;
function customDates(from, step = 1) {
  const dates = [], count = customDayCount(S.settings.customDays);
  for (let d = sod(from); dates.length < count; d = addDays(d, step)) {
    if (S.settings.showWeekends !== false || !isWeekend(d)) dates.push(d);
  }
  return dates;
}
function adjacentShownDay(day, step) {
  let next = addDays(day, step);
  while (S.settings.showWeekends === false && isWeekend(next)) next = addDays(next, step);
  return next;
}
function offsetCustomViewDay(day, direction) {
  return customDayCount(S.settings.customDays) === 7
    ? adjacentShownDay(adjacentShownDay(day, direction), direction)
    : day;
}
const customViewDates = (date) => customDates(offsetCustomViewDay(date, -1));
const GRID_PAN_FRACTION = 0.8;
function customPanDays(days) {
  const buffer = Math.ceil(days.length * GRID_PAN_FRACTION);
  const extend = (boundary, direction) => Array.from({ length: buffer }, () => {
    boundary = adjacentShownDay(boundary, direction);
    return boundary;
  });
  return { buffer, days: [...extend(days[0], -1).reverse(), ...days, ...extend(days.at(-1), 1)] };
}
const taskDate = (day, time) => new Date(`${day}T${time}:00`);
const DEFAULT_TASK_DURATION = 30;
const validTaskDuration = (minutes) => Number.isInteger(minutes) && minutes >= 1 && minutes <= DAY_MINUTES;
const taskDuration = (t) => validTaskDuration(t.durationMinutes) ? t.durationMinutes : DEFAULT_TASK_DURATION;

/* ---------- trạng thái ---------- */
const S = {
  view: 'week', mode: 'cal', date: new Date(), mini: new Date(), settings: { weekStart: 1, hour24: true, reminder: 10, hiddenCals: [], theme: 'dark', dimPast: true },
  accounts: [], local: { calendars: [], events: [], taskLists: [], tasks: [], appProfiles: [] },
  colors: {}, rCals: [], rEvents: [], rLists: [], rTasks: [], q: '', loading: 0, tfilter: 'all', tlist: '*', seq: 0, scrollHour: null,
  // soon: sự kiện từ hôm nay để nhắc việc; found: sự kiện dùng khi tìm kiếm. Cả hai không phụ thuộc khung đang xem.
  soon: null, found: null
};

function toast(msg, err) {
  const t = document.createElement('div'); t.className = 'toast' + (err ? ' err' : ''); t.textContent = msg;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), err ? 7000 : 2800);
}

function toastUndo(msg, fn) {
  const t = document.createElement('div'); t.className = 'toast'; t.innerHTML = '<span></span><button class="btn" style="margin-left:14px;padding:2px 14px">Hoàn tác</button>';
  $('span', t).textContent = msg; $('button', t).onclick = () => { t.remove(); fn(); };
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 7000);
}
