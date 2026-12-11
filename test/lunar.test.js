const test = require('node:test');
const assert = require('node:assert');
const { convert, label } = require('../renderer/lunar');
require('../renderer/vietnam-holidays');

const ymd = (iso) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const lunar = (iso) => { const l = convert(ymd(iso)); return `${l.day}/${l.month}${l.leap ? 'N' : ''}/${l.year}`; };

test('khớp 375 ngày lễ âm lịch 1976–2100 trong dữ liệu ngày lễ', () => {
  const expected = { tet: [1, 1], 'hung-kings': [10, 3], 'mid-autumn': [15, 8] };
  const wrong = [];
  let checked = 0;
  for (let year = 1976; year <= 2100; year++) {
    for (const [slug, [day, month]] of Object.entries(expected)) {
      const holiday = globalThis.VietnamHolidays.find(`builtin|vn-holidays|${year}-${slug}`);
      const got = convert(ymd(holiday.start));
      checked++;
      if (got.day !== day || got.month !== month || got.leap || got.year !== year) wrong.push(`${holiday.start} ${slug} -> ${lunar(holiday.start)}`);
    }
  }
  assert.strictEqual(checked, 375);
  assert.deepStrictEqual(wrong, []);
});

test('tháng nhuận đã biết', () => {
  assert.strictEqual(lunar('2023-03-22'), '1/2N/2023');
  assert.strictEqual(lunar('2025-07-25'), '1/6N/2025');
  assert.strictEqual(lunar('2025-08-23'), '1/7/2025');
  assert.strictEqual(lunar('2028-06-23'), '1/5N/2028');
});

test('năm 1985 và 2007 theo giờ Việt Nam khác lịch Trung Quốc', () => {
  assert.strictEqual(lunar('1985-01-21'), '1/1/1985');
  assert.strictEqual(lunar('2007-02-17'), '1/1/2007');
});

test('mỗi ngày liên tiếp tăng một hoặc sang mùng 1; tháng dài 29 hoặc 30 ngày', () => {
  let previous = convert(new Date(1976, 0, 1));
  for (let date = new Date(1976, 0, 2); date.getFullYear() <= 2100; date.setDate(date.getDate() + 1)) {
    const current = convert(date);
    if (current.day === 1) assert.ok(previous.day === 29 || previous.day === 30, `${date.toDateString()}: tháng trước dài ${previous.day} ngày`);
    else assert.deepStrictEqual([current.day, current.month, current.leap, current.year], [previous.day + 1, previous.month, previous.leap, previous.year], date.toDateString());
    previous = current;
  }
});

test('nhãn trong ô lịch', () => {
  assert.strictEqual(label(ymd('2026-02-17')), '1/1');
  assert.strictEqual(label(ymd('2026-02-18')), '2');
  assert.strictEqual(label(ymd('2026-02-18'), true), '2/1');
  assert.strictEqual(label(ymd('2025-07-25')), '1/6N');
});
