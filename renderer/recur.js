// Logic sự kiện lặp dùng chung (renderer + main). Mô hình:
// rec = { freq:'DAILY'|'WEEKLY'|'MONTHLY'|'YEARLY', interval:n, byDay:[0..6] (tuần), nth:{n:1..4|-1,dow} (tháng theo thứ), end:{type:'never'|'until'|'count', until:'YYYY-MM-DD', count:n} }
(function (root) {
  'use strict';
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const DAY = 86400000, DOWS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const GDOW = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const IDX = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', '-1': 'last' };
  const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
  const mon = (d) => (d + 6) % 7; // thứ tự bắt đầu từ Thứ 2
  const calendarDay = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY;

  function nthWeekday(y, m, n, dow) {
    if (n === -1) { const last = new Date(y, m, daysIn(y, m)); return addDays(last, -((last.getDay() - dow + 7) % 7)); }
    const first = new Date(y, m, 1), day = 1 + ((dow - first.getDay() + 7) % 7) + (n - 1) * 7;
    return day > daysIn(y, m) ? null : new Date(y, m, day);
  }
  // thứ tự của ngày trong tháng (nth) cho preset "Hằng tháng vào thứ X thứ n/cuối cùng"
  function nthOf(d) { const n = Math.ceil(d.getDate() / 7); return { n: d.getDate() + 7 > daysIn(d.getFullYear(), d.getMonth()) ? -1 : n, dow: d.getDay() }; }

  // Sinh các lần xuất hiện của chuỗi lặp nằm trong [rs, re)
  function expand(m, rs, re) {
    const rec = m.recurrence; if (!rec) return [];
    const allDay = !!m.allDay;
    const s = allDay ? parseYmd(m.start) : new Date(m.start), e = allDay ? parseYmd(m.end) : new Date(m.end);
    const anchor = new Date(s.getFullYear(), s.getMonth(), s.getDate());
    const dur = e - s, spanDays = Math.max(1, Math.round(dur / DAY));
    const ex = new Set(m.exdates || []);
    const interval = Math.max(1, rec.interval || 1), end = rec.end || { type: 'never' };
    const until = end.type === 'until' && end.until ? addDays(parseYmd(end.until), 1) : null;
    const maxCount = end.type === 'count' ? Math.max(1, end.count || 1) : Infinity;
    // Start before the first possible overlap, allowing for changes in local UTC offset.
    const canSkip = Number.isInteger(interval) && Number.isFinite(dur) && Number.isFinite(+rs) && anchor.getFullYear() >= 100;
    const earliest = canSkip
      ? addDays(rs, -(allDay ? spanDays + 1 : Math.ceil(Math.max(0, dur) / DAY) + 2))
      : anchor;
    const firstPeriod = (base, length) => Math.max(0, Math.floor((calendarDay(earliest) - calendarDay(base)) / length));
    const out = []; let count = 0;
    const emit = (date) => {
      if (date < anchor) return true;
      if (until && date >= until) return false;
      if (++count > maxCount) return false;
      const st = allDay ? date : new Date(date.getFullYear(), date.getMonth(), date.getDate(), s.getHours(), s.getMinutes(), s.getSeconds());
      if (st >= re) return false;
      const en = allDay ? addDays(date, spanDays) : new Date(+st + dur);
      if (en > rs && !ex.has(ymd(date))) out.push({ start: st, end: en, occ: ymd(date) });
      return true;
    };
    const CAP = 6000;
    if (rec.freq === 'DAILY') {
      const first = canSkip ? firstPeriod(anchor, interval) : 0;
      count = first;
      for (let k = first; k < first + CAP; k++) if (!emit(addDays(anchor, k * interval))) break;
    }
    else if (rec.freq === 'WEEKLY') {
      const days = (rec.byDay && rec.byDay.length ? [...rec.byDay] : [anchor.getDay()]).sort((a, b) => mon(a) - mon(b));
      const ws = addDays(anchor, -mon(anchor.getDay()));
      const first = canSkip && days.every((d) => Number.isInteger(d) && d >= 0 && d <= 6) ? firstPeriod(ws, 7 * interval) : 0;
      if (first) count = first * days.length - days.filter((d) => mon(d) < mon(anchor.getDay())).length;
      outer: for (let w = first; w < first + CAP; w++) for (const d of days) { const date = addDays(ws, w * 7 * interval + mon(d)); if (date < anchor) continue; if (!emit(date)) break outer; }
    } else if (rec.freq === 'MONTHLY') {
      const months = (earliest.getFullYear() - anchor.getFullYear()) * 12 + earliest.getMonth() - anchor.getMonth();
      const first = canSkip && maxCount === Infinity ? Math.max(0, Math.floor(months / interval)) : 0;
      for (let k = first; k < first + CAP; k++) {
        const base = new Date(anchor.getFullYear(), anchor.getMonth() + k * interval, 1);
        const date = rec.nth ? nthWeekday(base.getFullYear(), base.getMonth(), rec.nth.n, rec.nth.dow) : (anchor.getDate() <= daysIn(base.getFullYear(), base.getMonth()) ? new Date(base.getFullYear(), base.getMonth(), anchor.getDate()) : null);
        if (date && !emit(date)) break;
      }
    } else if (rec.freq === 'YEARLY') {
      const first = canSkip && maxCount === Infinity ? Math.max(0, Math.floor((earliest.getFullYear() - anchor.getFullYear()) / interval)) : 0;
      for (let k = first; k < first + 400; k++) { const date = new Date(anchor.getFullYear() + k * interval, anchor.getMonth(), anchor.getDate()); if (date.getMonth() === anchor.getMonth() && !emit(date)) break; }
    }
    return out;
  }

  /* ---------- Google RRULE ---------- */
  function toRRule(rec, ev) {
    const sd = ev.allDay ? parseYmd(ev.start) : new Date(ev.start), p = ['FREQ=' + rec.freq];
    if (rec.interval > 1) p.push('INTERVAL=' + rec.interval);
    if (rec.freq === 'WEEKLY') p.push('BYDAY=' + (rec.byDay && rec.byDay.length ? rec.byDay : [sd.getDay()]).map((d) => DOWS[d]).join(','));
    if (rec.freq === 'MONTHLY') p.push(rec.nth ? 'BYDAY=' + rec.nth.n + DOWS[rec.nth.dow] : 'BYMONTHDAY=' + sd.getDate());
    const e = rec.end || {};
    if (e.type === 'count') p.push('COUNT=' + e.count);
    else if (e.type === 'until' && e.until) {
      if (ev.allDay) p.push('UNTIL=' + e.until.replace(/-/g, ''));
      else { const d = parseYmd(e.until); p.push('UNTIL=' + new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59).toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')); }
    }
    return 'RRULE:' + p.join(';');
  }
  function fromRRule(str) {
    const raw = String(str || ''); const kv = {};
    raw.replace(/^RRULE:/i, '').split(';').forEach((x) => { const [k, v] = x.split('='); if (k) kv[k.toUpperCase()] = v; });
    const ok = ['FREQ', 'INTERVAL', 'BYDAY', 'BYMONTHDAY', 'UNTIL', 'COUNT', 'WKST'];
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(kv.FREQ) || Object.keys(kv).some((k) => !ok.includes(k))) return { unsupported: true, raw };
    const rec = { freq: kv.FREQ, interval: parseInt(kv.INTERVAL || '1', 10) || 1, end: { type: 'never' } };
    if (kv.BYDAY) {
      if (rec.freq === 'WEEKLY') rec.byDay = kv.BYDAY.split(',').map((x) => DOWS.indexOf(x));
      else if (rec.freq === 'MONTHLY') { const m = /^(-?\d)([A-Z]{2})$/.exec(kv.BYDAY); if (!m) return { unsupported: true, raw }; rec.nth = { n: parseInt(m[1], 10), dow: DOWS.indexOf(m[2]) }; }
      else return { unsupported: true, raw };
      if ((rec.byDay || []).includes(-1)) return { unsupported: true, raw };
    }
    if (kv.COUNT) rec.end = { type: 'count', count: parseInt(kv.COUNT, 10) };
    else if (kv.UNTIL) {
      const u = kv.UNTIL; let d;
      if (/Z$/.test(u)) d = new Date(Date.UTC(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8), +u.slice(9, 11), +u.slice(11, 13), +u.slice(13, 15))); else d = new Date(+u.slice(0, 4), +u.slice(4, 6) - 1, +u.slice(6, 8));
      rec.end = { type: 'until', until: ymd(d) };
    }
    return rec;
  }

  /* ---------- Microsoft Graph ---------- */
  function toGraph(rec, ev) {
    const sd = ev.allDay ? parseYmd(ev.start) : new Date(ev.start), pattern = { interval: Math.max(1, rec.interval || 1) };
    if (rec.freq === 'DAILY') pattern.type = 'daily';
    else if (rec.freq === 'WEEKLY') { pattern.type = 'weekly'; pattern.daysOfWeek = (rec.byDay && rec.byDay.length ? rec.byDay : [sd.getDay()]).map((d) => GDOW[d]); pattern.firstDayOfWeek = 'monday'; }
    else if (rec.freq === 'MONTHLY') { if (rec.nth) { pattern.type = 'relativeMonthly'; pattern.daysOfWeek = [GDOW[rec.nth.dow]]; pattern.index = IDX[rec.nth.n]; } else { pattern.type = 'absoluteMonthly'; pattern.dayOfMonth = sd.getDate(); } }
    else { pattern.type = 'absoluteYearly'; pattern.dayOfMonth = sd.getDate(); pattern.month = sd.getMonth() + 1; }
    const e = rec.end || { type: 'never' }, startDate = ymd(sd);
    const range = e.type === 'count' ? { type: 'numbered', startDate, numberOfOccurrences: e.count } : e.type === 'until' && e.until ? { type: 'endDate', startDate, endDate: e.until } : { type: 'noEnd', startDate };
    return { pattern, range };
  }
  function fromGraph(r) {
    if (!r || !r.pattern) return null;
    const p = r.pattern, rg = r.range || {}, rec = { interval: p.interval || 1, end: { type: 'never' } };
    if (p.type === 'daily') rec.freq = 'DAILY';
    else if (p.type === 'weekly') { rec.freq = 'WEEKLY'; rec.byDay = (p.daysOfWeek || []).map((d) => GDOW.indexOf(d)); }
    else if (p.type === 'absoluteMonthly') rec.freq = 'MONTHLY';
    else if (p.type === 'relativeMonthly') { rec.freq = 'MONTHLY'; const n = Object.keys(IDX).find((k) => IDX[k] === p.index); if (!n || (p.daysOfWeek || []).length !== 1) return { unsupported: true, raw: JSON.stringify(p) }; rec.nth = { n: +n, dow: GDOW.indexOf(p.daysOfWeek[0]) }; }
    else if (p.type === 'absoluteYearly') rec.freq = 'YEARLY';
    else return { unsupported: true, raw: JSON.stringify(p) };
    if (rg.type === 'numbered') rec.end = { type: 'count', count: rg.numberOfOccurrences };
    else if (rg.type === 'endDate') rec.end = { type: 'until', until: rg.endDate };
    return rec;
  }

  const TH = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  function describe(rec) {
    if (!rec) return 'Không lặp lại'; if (rec.unsupported) return 'Lặp tuỳ chỉnh (giữ nguyên)';
    const n = rec.interval || 1; let t;
    if (rec.freq === 'DAILY') t = n === 1 ? 'Hằng ngày' : `Mỗi ${n} ngày`;
    else if (rec.freq === 'WEEKLY') { const d = (rec.byDay || []).map((x) => TH[x]).join(', '); t = (n === 1 ? 'Hằng tuần' : `Mỗi ${n} tuần`) + (d ? ' vào ' + d : ''); }
    else if (rec.freq === 'MONTHLY') t = (n === 1 ? 'Hằng tháng' : `Mỗi ${n} tháng`) + (rec.nth ? ` vào ${TH[rec.nth.dow]} ${rec.nth.n === -1 ? 'cuối cùng' : 'thứ ' + rec.nth.n}` : '');
    else t = n === 1 ? 'Hằng năm' : `Mỗi ${n} năm`;
    const e = rec.end || {};
    if (e.type === 'count') t += `, ${e.count} lần`; else if (e.type === 'until') t += `, đến ${e.until.split('-').reverse().join('/')}`;
    return t;
  }

  const api = { expand, toRRule, fromRRule, toGraph, fromGraph, describe, nthOf, nthWeekday, ymd, parseYmd, addDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Recur = api;
})(typeof window !== 'undefined' ? window : globalThis);
