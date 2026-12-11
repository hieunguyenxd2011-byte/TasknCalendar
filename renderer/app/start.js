// Nhắc việc và khởi động (nạp sau cùng).
'use strict';

/* ---------- nhắc việc ---------- */
// Ghi lại lời nhắc đã phát để mở lại ứng dụng không nhắc lặp.
const NOTIFIED_KEY = 'notified-reminders';
const notified = new Map((() => {
  try { return JSON.parse(localStorage.getItem(NOTIFIED_KEY) || '[]').filter(([, expires]) => expires > Date.now()); }
  catch { return []; }
})());
function notifyOnce({ key, expires }, title, body) {
  if (notified.has(key)) return;
  notified.set(key, expires);
  for (const [old, until] of notified) if (until <= Date.now()) notified.delete(old);
  try { localStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notified])); } catch { /* chỉ nhớ trong phiên này */ }
  try {
    const notice = new Notification(title, { body });
    notice.onclick = () => ipc('window:show'); // cửa sổ có thể đang ẩn ở khay hệ thống
  } catch { toast(`⏰ ${title} · ${body}`); }
}
const startText = (date, allDay) => {
  const day = sameDay(date, new Date()) ? '' : ` ngày ${date.getDate()}/${date.getMonth() + 1}`;
  return allDay ? (day ? 'Cả ngày' + day : 'Cả ngày hôm nay') : `Bắt đầu lúc ${fmtTime(date)}${day}`;
};
function checkReminders() {
  if (S.settings.desktopNotifications === false || typeof Notification === 'undefined') return;
  const now = Date.now(), from = sod(new Date(now));
  if (Notification.permission === 'default') Notification.requestPermission();
  const upcoming = events(from, addDays(from, Reminders.LOOKAHEAD_DAYS), { remote: S.soon || S.rEvents, query: '', holidays: false })
    .filter((e) => !e.declined);
  for (const due of Reminders.dueEvents(upcoming, now, (e) => defaultReminder(eventCalendar(e)))) {
    const e = due.event;
    notifyOnce(due, calTitle(e), startText(e._s, e.allDay) + (e.location ? ' · ' + e.location : ''));
  }
  const hidden = new Set(S.settings.hiddenCals);
  const open = [...S.local.tasks, ...S.rTasks].filter((t) => !t.project?.archived && !hidden.has(t.calendarKey))
    .map((t) => ({ ...t, _key: taskKey(t) }));
  for (const due of Reminders.dueTasks(open, now)) notifyOnce(due, calTitle(due.task), `Công việc lúc ${fmtTime(new Date(due.at))}`);
}
setInterval(checkReminders, 30000);

/* ---------- khởi động ---------- */
// Dữ liệu từ thiết bị khác: không vẽ lại giữa lúc đang kéo hoặc gõ.
window.api.onLocalSync((local) => {
  S.local = local;
  renderWhenIdle();
  // Cài đặt dùng chung giữa các thiết bị (nhắc việc, hình linh vật) có thể vừa đổi.
  void ipc('state:get').then(({ settings }) => {
    S.settings.reminder = settings.reminder; S.settings.calendarReminders = settings.calendarReminders;
    followMascotShape(settings);
  });
});
(async function init() {
  try {
    const st = await ipc('state:get'); S.settings = st.settings; S.view = validView(st.settings.defaultView); S.accounts = st.accounts; S.local = st.local; S.colors = st.colors || {};
    followMascotShape(st.settings);
  } catch (e) { toast('Không đọc được dữ liệu: ' + e.message, true); }
  render();
  restoreView();
  if (S.accounts.length) syncAll();
  const today = sod(new Date());
  const due = tasks(today, addDays(today, 1)).filter((t) => !t.done).length;
  if (due) toast(`Hôm nay có ${due} công việc đến hạn`);
  setTimeout(checkReminders, 3000);
  if (mailSupported()) void refreshMail();
})();
