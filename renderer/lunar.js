// Âm lịch Việt Nam (múi giờ UTC+7), tính theo phương pháp Hồ Ngọc Đức mô tả, dùng công thức
// thiên văn của Jean Meeus cho điểm sóc (trăng non) và kinh độ Mặt Trời.
// Kiểm thử đối chiếu với ngày lễ âm lịch 1976–2100 trong vietnam-holidays.js.
(function (root) {
  'use strict';
  const TIMEZONE = 7, SYNODIC = 29.530588853, EPOCH = 2415021.076998695, RAD = Math.PI / 180;
  const int = Math.floor, sin = (degrees) => Math.sin(degrees * RAD);
  // Số ngày Julius của một ngày dương lịch.
  function julianDay(year, month, day) {
    const a = int((14 - month) / 12), y = year + 4800 - a, m = month + 12 * a - 3;
    return day + int((153 * m + 2) / 5) + 365 * y + int(y / 4) - int(y / 100) + int(y / 400) - 32045;
  }
  // Ngày (giờ Việt Nam) chứa điểm sóc thứ k tính từ năm 1900.
  function newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T;
    const mean = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3 + 0.00033 * sin(166.56 + 132.87 * T - 0.009173 * T2);
    const sun = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const moon = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const node = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    const correction = (0.1734 - 0.000393 * T) * sin(sun) + 0.0021 * sin(2 * sun) - 0.4068 * sin(moon) + 0.0161 * sin(2 * moon)
      - 0.0004 * sin(3 * moon) + 0.0104 * sin(2 * node) - 0.0051 * sin(sun + moon) - 0.0074 * sin(sun - moon)
      + 0.0004 * sin(2 * node + sun) - 0.0004 * sin(2 * node - sun) - 0.0006 * sin(2 * node + moon)
      + 0.0010 * sin(2 * node - moon) + 0.0005 * sin(2 * moon + sun);
    const deltaT = T < -11 ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    return int(mean + correction - deltaT + 0.5 + TIMEZONE / 24);
  }
  // Cung 30° (0–11) của Mặt Trời lúc 0 giờ ngày đã cho; cung 9 bắt đầu từ Đông chí.
  function sunSector(day) {
    const T = (day - 2451545.5 - TIMEZONE / 24) / 36525, T2 = T * T;
    const anomaly = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const mean = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    const center = (1.914600 - 0.004817 * T - 0.000014 * T2) * sin(anomaly)
      + (0.019993 - 0.000101 * T) * sin(2 * anomaly) + 0.000290 * sin(3 * anomaly);
    const longitude = (((mean + center) % 360) + 360) % 360;
    return int(longitude / 30);
  }
  // Ngày đầu tháng 11 âm lịch (tháng chứa Đông chí) của năm dương lịch.
  function month11(year) {
    const k = int((julianDay(year, 12, 31) - 2415021) / SYNODIC);
    const start = newMoon(k);
    return sunSector(start) >= 9 ? newMoon(k - 1) : start;
  }
  // Vị trí tháng nhuận sau tháng 11: tháng đầu tiên không có trung khí.
  function leapOffset(start) {
    const k = int((start - EPOCH) / SYNODIC + 0.5);
    let i = 1, sector = sunSector(newMoon(k + i)), previous;
    do { previous = sector; i++; sector = sunSector(newMoon(k + i)); } while (sector !== previous && i < 14);
    return i - 1;
  }
  const cache = new Map();
  function convert(date) {
    const year = date.getFullYear(), today = julianDay(year, date.getMonth() + 1, date.getDate());
    let result = cache.get(today);
    if (result) return result;
    let k = int((today - EPOCH) / SYNODIC) + 1;
    while (newMoon(k) > today) k--;
    const monthStart = newMoon(k);
    let a11 = month11(year), b11 = a11, lunarYear;
    if (a11 >= monthStart) { lunarYear = year; a11 = month11(year - 1); }
    else { lunarYear = year + 1; b11 = month11(year + 1); }
    const index = int((monthStart - a11) / 29);
    let month = index + 11, leap = false;
    if (b11 - a11 > 365) {
      const offset = leapOffset(a11);
      if (index >= offset) { month = index + 10; leap = index === offset; }
    }
    if (month > 12) month -= 12;
    if (month >= 11 && index < 4) lunarYear -= 1;
    result = Object.freeze({ day: today - monthStart + 1, month, year: lunarYear, leap });
    cache.set(today, result);
    return result;
  }
  // Nhãn ngắn trong ô lịch: ngày; kèm tháng ở mùng 1 hoặc khi yêu cầu. "N" là tháng nhuận.
  function label(date, full = false) {
    const lunar = convert(date);
    return full || lunar.day === 1 ? `${lunar.day}/${lunar.month}${lunar.leap ? 'N' : ''}` : String(lunar.day);
  }
  const describe = (date) => {
    const lunar = convert(date);
    return `Âm lịch: ngày ${lunar.day} tháng ${lunar.month}${lunar.leap ? ' nhuận' : ''} năm ${lunar.year}`;
  };
  const api = { convert, label, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Lunar = api;
})(typeof window !== 'undefined' ? window : globalThis);
