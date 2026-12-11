// Xác định lời nhắc nào đã đến giờ (renderer; kiểm thử bằng Node).
(function (root) {
  'use strict';
  const MINUTE = 60000;
  const GRACE = 5 * MINUTE; // vẫn nhắc nếu máy vừa thức dậy hoặc ứng dụng vừa mở trễ vài phút
  const ALL_DAY_HOUR = 8;
  const LOOKAHEAD_DAYS = 29; // đủ cho lời nhắc trước 4 tuần
  const nextDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

  // Giờ phát lời nhắc. Sự kiện cả ngày: theo số phút đã đặt riêng; nếu không thì 08:00 ngày bắt đầu.
  const fireTime = (start, allDay, minutes, explicit) => (!allDay || (explicit && minutes > 0) ? +start - minutes * MINUTE
    : +new Date(start.getFullYear(), start.getMonth(), start.getDate(), ALL_DAY_HOUR));

  // events: { _key, _s: Date, start, allDay, reminders }; defaultFor(event) = số phút, 0 là tắt.
  function dueEvents(events, now, defaultFor) {
    const out = [];
    for (const event of events) {
      const explicit = Array.isArray(event.reminders);
      const fallback = explicit ? 0 : defaultFor(event);
      for (const minutes of explicit ? event.reminders : fallback ? [fallback] : []) {
        const start = +event._s;
        const at = fireTime(event._s, event.allDay, minutes, explicit);
        const expires = event.allDay ? +nextDay(event._s) : start + GRACE;
        if (at <= now && now < expires) out.push({ key: `${event._key}|${event.start}|${minutes}`, expires, minutes, event });
      }
    }
    return out;
  }

  // Công việc chưa xong có giờ được nhắc đúng giờ bắt đầu.
  function dueTasks(tasks, now) {
    const out = [];
    for (const task of tasks) {
      if (task.done || !task.due || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(task.time)) continue;
      const at = +new Date(`${task.due}T${task.time}:00`);
      if (at <= now && now < at + GRACE) out.push({ key: `task|${task._key}|${task.due}T${task.time}`, expires: at + GRACE, at, task });
    }
    return out;
  }

  const api = { dueEvents, dueTasks, fireTime, LOOKAHEAD_DAYS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Reminders = api;
})(typeof window !== 'undefined' ? window : globalThis);
