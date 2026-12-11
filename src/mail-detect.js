// Nhận diện lời mời họp viết tay trong thư, chạy hoàn toàn trên máy.
// Vì lịch được tạo tự động nên chỉ trả 'meeting' khi có đúng một ngày và một giờ rõ ràng; còn lại là 'maybe'.
const B = '(?<![\\p{L}\\p{N}])', E = '(?![\\p{L}\\p{N}])';
const re = (source, flags = 'giu') => new RegExp(source, flags);

const KEYWORD = re(`${B}(?:mời họp|giấy mời|cuộc họp|lịch họp|họp|hội nghị|giao ban|cuộc hẹn|lịch hẹn|meeting)${E}`, 'iu');
const CANCELLED = re(`${B}(?:huỷ|hủy|hoãn|dời lịch|dời cuộc|đổi lịch|cancell?ed|postponed|rescheduled)${E}`, 'iu');
const MINUTES = re(`${B}(?:biên bản|kết luận (?:cuộc )?họp|nội dung đã họp|minutes)${E}`, 'iu');
const REPLY = /^\s*(?:re|fw|fwd|tl|trả lời|chuyển tiếp)\s*:\s*/iu;
const NOISE = /giờ làm việc|giờ hành chính|hotline|tổng đài/iu;
const DAYMS = 86400000;
const WEEKDAYS = { hai: 1, 2: 1, ba: 2, 3: 2, tư: 3, 4: 3, năm: 4, 5: 4, sáu: 5, 6: 5, bảy: 6, bẩy: 6, 7: 6 };

const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
function makeDate(day, month, year, received) {
  const build = (y) => {
    const d = new Date(y, month - 1, day);
    return d.getMonth() === month - 1 && d.getDate() === day ? d : null;
  };
  if (year) return build(year < 100 ? 2000 + year : year);
  const same = build(received.getFullYear());
  // Thư cuối năm nhắc tới đầu năm sau.
  return same && same < addDays(received, -60) ? build(received.getFullYear() + 1) : same;
}

function explicitDates(text, received) {
  const found = [];
  const patterns = [
    re(`${B}ngày\\s+(\\d{1,2})\\s+tháng\\s+(\\d{1,2})(?:\\s+năm\\s+(\\d{4}))?${E}`),
    // Dấu / có thể thiếu năm; dấu - và . bắt buộc đủ năm để không nhầm với khoảng giờ.
    /(?<![\p{L}\p{N}\/.])(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?![\p{N}\/]|[.]\p{N})(?!\p{L})/gu,
    /(?<![\p{L}\p{N}.-])(\d{1,2})[.-](\d{1,2})[.-](\d{4})(?![\p{L}\p{N}])/gu,
  ];
  for (const pattern of patterns) {
    for (const m of text.matchAll(pattern)) {
      if (m[0] === '24/7') continue;
      const date = makeDate(+m[1], +m[2], m[3] ? +m[3] : 0, received);
      if (date) found.push(date);
    }
  }
  return found;
}

function relativeDates(text, received) {
  const today = startOfDay(received), found = [];
  if (re(`${B}hôm nay${E}`, 'iu').test(text)) found.push(today);
  if (re(`${B}(?:ngày|sáng|trưa|chiều|tối) mai${E}|${B}tomorrow${E}`, 'iu').test(text)) found.push(addDays(today, 1));
  if (re(`${B}ngày (?:kia|mốt)${E}`, 'iu').test(text)) found.push(addDays(today, 2));
  const weekday = re(`${B}(?:thứ\\s*(hai|ba|tư|năm|sáu|bảy|bẩy|[2-7])|(chủ nhật))(\\s+tuần\\s+(?:sau|tới))?${E}`);
  for (const m of text.matchAll(weekday)) {
    const target = m[2] ? 0 : WEEKDAYS[m[1].toLowerCase()];
    if (m[3]) {
      const nextMonday = addDays(today, 7 - ((today.getDay() + 6) % 7));
      found.push(addDays(nextMonday, (target + 6) % 7));
    } else found.push(addDays(today, (target - today.getDay() + 7) % 7));
  }
  return found;
}

const PERIOD = '(sáng|trưa|chiều|tối|am|pm)';
const CLOCK = `(\\d{1,2})(?:\\s*(?:giờ|h|g)\\s*(\\d{2})?(?:\\s*phút)?|:(\\d{2}))(?:\\s*${PERIOD})?`;

function toMinutes(hour, minute, period, before) {
  let h = +hour;
  const min = +(minute || 0);
  if (h > 23 || min > 59) return null;
  const word = (period || /(sáng|trưa|chiều|tối)(?![\s\S]*(?:sáng|trưa|chiều|tối))/iu.exec(before)?.[1] || '').toLowerCase();
  if (['chiều', 'tối', 'pm'].includes(word) && h < 12) h += 12;
  else if (word === 'trưa' && h < 6) h += 12;
  else if (word === 'am' && h === 12) h = 0;
  // 1–6 giờ không ghi buổi thì không đoán.
  else if (!word && h >= 1 && h <= 6) return null;
  return h * 60 + min;
}

function times(text) {
  const found = [];
  let unclear = false;
  const range = re(`${B}(?:(\\d{1,2})(?:\\s*(?:giờ|h|g)\\s*(\\d{2})?|:(\\d{2}))?)(?:\\s*${PERIOD})?\\s*(?:-|–|—|đến|tới)\\s*${CLOCK}${E}`);
  const rest = text.replace(range, (...m) => {
    const [all, h1, a1, b1, p1, h2, a2, b2, p2] = m;
    const before = text.slice(Math.max(0, m[m.length - 2] - 30), m[m.length - 2]);
    const end = toMinutes(h2, a2 || b2, p2, before);
    const start = toMinutes(h1, a1 || b1, p1 || (p2 && +h1 <= +h2 ? p2 : ''), before);
    if (start === null || end === null || end <= start) { unclear = true; return ' '.repeat(all.length); }
    found.push({ start, end });
    return ' '.repeat(all.length);
  });
  for (const m of rest.matchAll(re(`${B}${CLOCK}${E}`))) {
    const before = rest.slice(Math.max(0, m.index - 30), m.index);
    // "trong 2 giờ" là thời lượng, "trước 17h" là hạn nộp.
    if (/(?:trong|kéo dài|trước|sau|hạn)\s*(?:khoảng\s*)?$/iu.test(before)) continue;
    const start = toMinutes(m[1], m[2] || m[3], m[4], before);
    if (start === null) unclear = true;
    else found.push({ start, end: null });
  }
  return { found, unclear };
}

function location(text) {
  const labelled = /(?:địa điểm|location)\s*[:：]\s*([^\n]{2,120})/iu.exec(text);
  if (labelled) return labelled[1].trim().replace(/[.;]+$/, '');
  const room = /(?<![\p{L}])phòng họp\s+[^,.;\n]{1,40}/iu.exec(text);
  return room ? room[0].trim() : '';
}

function detect({ subject = '', body = '', receivedAt, bulk = false }, now = new Date()) {
  const received = new Date(receivedAt);
  const topic = String(subject).normalize('NFC');
  const text = String(body).normalize('NFC').split(/\r?\n/).filter((line) => !NOISE.test(line)).join('\n').slice(0, 6000);
  if (!KEYWORD.test(topic) && !KEYWORD.test(text)) return null;
  let title = topic;
  while (REPLY.test(title)) title = title.replace(REPLY, '');
  title = title.trim().slice(0, 150) || 'Cuộc họp';
  const maybe = (reason) => ({ kind: 'maybe', title, reason });
  if (CANCELLED.test(topic) || CANCELLED.test(text.slice(0, 600))) return maybe('Có nhắc huỷ, hoãn hoặc đổi lịch');
  if (MINUTES.test(topic)) return maybe('Có vẻ là biên bản cuộc họp');
  if (bulk) return maybe('Thư quảng bá hoặc gửi tự động');
  // Tiêu đề thư trả lời lặp lại lời mời cũ nên chỉ đọc phần mới viết.
  const source = REPLY.test(topic) ? text : topic + '\n' + text;
  let dates = explicitDates(source, received);
  if (!dates.length) dates = relativeDates(source, received);
  const days = [...new Set(dates.map(Number))];
  const clock = times(source);
  const starts = [...new Set(clock.found.map((t) => t.start))];
  if (!days.length) return maybe('Chưa thấy ngày họp rõ ràng');
  if (days.length > 1) return maybe('Thư nhắc nhiều ngày');
  if (!starts.length || clock.unclear) return maybe('Chưa thấy giờ họp rõ ràng');
  if (starts.length > 1) return maybe('Thư nhắc nhiều giờ');
  const end = clock.found.find((t) => t.end !== null)?.end ?? starts[0] + 60;
  const day = new Date(days[0]);
  const at = (minutes) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
  if (+at(starts[0]) < +now) return maybe('Thời gian họp đã qua');
  if (+at(starts[0]) - +now > 366 * DAYMS) return maybe('Ngày họp quá xa');
  return { kind: 'meeting', title, start: at(starts[0]).toISOString(), end: at(end).toISOString(), location: location(text) };
}

module.exports = { detect };
