// Sửa cả chuỗi lặp cục bộ: mẫu lặp, ngày ngoại lệ và ngày kết thúc được dời cùng nhau.
const Recur = require('../renderer/recur.js');

const DAYMS = 86400000;
const dayNumber = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAYMS;
const dayOf = (value, allDay) => {
  const date = allDay ? Recur.parseYmd(value) : new Date(value);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};
const mondayIndex = (dow) => (dow + 6) % 7;
const validDate = (y, m, d) => { const date = new Date(y, m, d); return date.getDate() === d ? date : null; };
// Khoảng ngày chắc chắn chứa ít nhất một lần lặp.
const periodDays = (rec) => ({ DAILY: 1, WEEKLY: 7, MONTHLY: 31, YEARLY: 366 * 4 }[rec.freq]) * Math.max(1, rec.interval || 1) + 40;
const occurrenceDays = (series, from, to) => Recur.expand({ ...series, exdates: [] }, from, to).map((o) => Recur.parseYmd(o.occ));

// Quy tắc mới và hàm đổi ngày khi lần lặp ngày `from` được dời sang ngày `to`.
function movePattern(rec, from, to, preferredNth) {
  const offset = dayNumber(to) - dayNumber(from);
  const rule = structuredClone(rec);
  if (!offset) return { rule, map: (date) => date };
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  if (rec.freq === 'MONTHLY' && rec.nth) {
    const week = Math.ceil(to.getDate() / 7);
    const last = Recur.addDays(to, 7).getMonth() !== to.getMonth();
    let n = week > 4 || (last && rec.nth.n === -1) ? -1 : week;
    const wanted = preferredNth?.n;
    if (preferredNth?.dow === to.getDay() && (wanted === week || (wanted === -1 && last))) n = wanted;
    rule.nth = { n, dow: to.getDay() };
    return { rule, map: (date) => Recur.nthWeekday(date.getFullYear(), date.getMonth() + months, n, to.getDay()) };
  }
  if (rec.freq === 'MONTHLY') return { rule, map: (date) => validDate(date.getFullYear(), date.getMonth() + months, to.getDate()) };
  if (rec.freq === 'YEARLY') {
    const years = to.getFullYear() - from.getFullYear();
    return { rule, map: (date) => validDate(date.getFullYear() + years, to.getMonth(), to.getDate()) };
  }
  if (rec.freq === 'WEEKLY' && rec.byDay?.length) {
    const weeks = new Set(rec.byDay.map((dow) => Math.floor((mondayIndex(dow) + offset) / 7)));
    if ((rec.interval || 1) > 1 && weeks.size > 1) {
      throw new Error('Chuỗi lặp cách tuần này không dời nguyên cả chuỗi sang ngày đã chọn được. Hãy chọn lại các thứ trong mục Lặp lại.');
    }
    rule.byDay = rec.byDay.map((dow) => (((dow + offset) % 7) + 7) % 7);
  }
  return { rule, map: (date) => Recur.addDays(date, offset) };
}

function samePattern(a, b, anchor) {
  const signature = (rec) => JSON.stringify([
    rec.freq, rec.interval || 1,
    rec.freq === 'WEEKLY' ? [...(rec.byDay?.length ? rec.byDay : [anchor.getDay()])].sort() : 0,
    rec.freq === 'MONTHLY' && rec.nth ? [rec.nth.n, rec.nth.dow] : 0,
  ]);
  return signature(a) === signature(b);
}
const sameEnd = (a, b) => {
  const signature = (end) => JSON.stringify([end?.type || 'never', end?.type === 'until' ? end.until : 0, end?.type === 'count' ? +end.count : 0]);
  return signature(a) === signature(b);
};

// `series` là phần chuỗi bị sửa, `ev` là dữ liệu của lần lặp đang chọn, `originalEnd` là điều kiện kết thúc người dùng đã thấy.
// ev.recurrence: undefined = không đổi quy tắc, null = bỏ lặp.
function editSeries(series, ev, originalEnd = series.recurrence?.end) {
  const rec = series.recurrence;
  if (!rec) throw new Error('Sự kiện không còn lặp lại');
  const allDay = ev.allDay !== undefined ? !!ev.allDay : !!series.allDay;
  const from = Recur.parseYmd(ev.occ), to = dayOf(ev.start, allDay);
  const seriesStart = dayOf(series.start, series.allDay);
  const first = occurrenceDays(series, seriesStart, Recur.addDays(seriesStart, periodDays(rec)))[0] || seriesStart;
  const shift = (date) => Recur.addDays(date, dayNumber(to) - dayNumber(from));
  const wanted = ev.recurrence;
  let moved, failure;
  try { moved = movePattern(rec, from, to, wanted?.nth); } catch (error) { failure = error; }
  const userEnd = wanted && !sameEnd(wanted.end, originalEnd) ? wanted.end || { type: 'never' } : null;

  let anchor, recurrence, exdates, newRule = false;
  const movedAnchor = moved && (moved.map(first) || occurrenceDays(series, first, Recur.addDays(first, periodDays(rec) * 12)).map(moved.map).find(Boolean));
  if (movedAnchor && (wanted === undefined || (wanted && samePattern(wanted, moved.rule, movedAnchor)))) {
    // Dời cả mẫu lặp.
    anchor = movedAnchor;
    recurrence = { ...moved.rule };
    if (userEnd) recurrence.end = userEnd;
    else if (rec.end?.type === 'until' && rec.end.until) {
      const until = Recur.parseYmd(rec.end.until);
      const last = occurrenceDays(series, Recur.addDays(until, -periodDays(rec) * 12), Recur.addDays(until, 1))
        .map(moved.map).filter(Boolean).at(-1) || shift(until);
      recurrence.end = { type: 'until', until: Recur.ymd(last) };
    }
    exdates = (series.exdates || []).map((day) => moved.map(Recur.parseYmd(day))).filter(Boolean).map(Recur.ymd);
  } else if (wanted && samePattern(wanted, rec, first)) {
    // Người dùng giữ nguyên mẫu (ví dụ Thứ Hai – Thứ Sáu): chỉ đổi giờ và điều kiện kết thúc.
    anchor = first;
    recurrence = userEnd ? { ...rec, end: userEnd } : { ...rec };
    exdates = series.exdates || [];
  } else {
    if (wanted === undefined) throw failure || new Error('Không dời được chuỗi sang ngày đã chọn.');
    newRule = true;
    anchor = shift(first);
    recurrence = wanted && (userEnd ? wanted : { ...wanted, end: rec.end || { type: 'never' } });
    exdates = [];
  }

  let start, end;
  if (allDay) {
    const span = Math.max(1, dayNumber(Recur.parseYmd(ev.end)) - dayNumber(Recur.parseYmd(ev.start)));
    start = Recur.ymd(anchor);
    end = Recur.ymd(Recur.addDays(anchor, span));
  } else {
    const time = new Date(ev.start);
    const begin = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate(), time.getHours(), time.getMinutes(), time.getSeconds());
    start = begin.toISOString();
    end = new Date(+begin + (new Date(ev.end) - time)).toISOString();
  }
  return { start, end, allDay, recurrence, exdates, newRule };
}

module.exports = { editSeries };
