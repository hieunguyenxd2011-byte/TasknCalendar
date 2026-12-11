const test = require('node:test');
const assert = require('node:assert');
const { profile, source } = require('./helpers');

const at = (day, hour = 9, minute = 0) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, hour, minute).toISOString(); };
const plus = (day, n) => { const Recur = source('renderer/recur.js'); return Recur.ymd(Recur.addDays(Recur.parseYmd(day), n)); };

// Tạo chuỗi cục bộ rồi trả về các hàm giống thao tác của giao diện.
async function series(t, recurrence, first = '2026-12-07', extra = {}) {
  profile(t);
  const svc = source('src/eventsvc');
  const store = source('src/store');
  const Recur = source('renderer/recur.js');
  const saved = await svc.save({ accountId: 'local', calId: 'local', title: 'Giao ban', start: at(first), end: at(first, 10), recurrence, ...extra });
  const all = () => store.load().local.events;
  const days = (from = '2026-11-01', to = '2027-04-01') => all()
    .flatMap((item) => (item.recurrence ? Recur.expand(item, Recur.parseYmd(from), Recur.parseYmd(to)).map((o) => o.occ) : [Recur.ymd(new Date(item.start))]))
    .sort();
  const move = (occ, to, { scope = 'all', hour = 9, recurrence: rule, id = saved.id } = {}) => svc.save({
    accountId: 'local', calId: 'local', id, title: 'Giao ban', allDay: false, occ, scope,
    origStart: at(occ), origEnd: at(occ, 10), start: at(to, hour), end: at(to, hour + 1),
    ...(rule === undefined ? {} : { recurrence: rule }),
  });
  const remove = (occ) => svc.remove({ ...saved, occ }, 'one');
  return { saved, svc, all, days, move, remove, Recur };
}
const weekly = (byDay, extra = {}) => ({ freq: 'WEEKLY', interval: 1, byDay, end: { type: 'never' }, ...extra });
const count = (n) => ({ type: 'count', count: n });

test('dời cả chuỗi tuần từ Thứ Hai sang Thứ Ba giữ đủ mọi lần', async (t) => {
  const s = await series(t, weekly([1], { end: count(4) }));
  await s.move('2026-12-14', '2026-12-15');
  assert.deepStrictEqual(s.days(), ['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
  assert.deepStrictEqual(s.all()[0].recurrence.byDay, [2]);
});

test('dời lùi một ngày giữ nguyên lần đầu tiên', async (t) => {
  const s = await series(t, weekly([1], { end: count(3) }));
  await s.move('2026-12-14', '2026-12-13');
  assert.deepStrictEqual(s.days(), ['2026-12-06', '2026-12-13', '2026-12-20']);
});

test('lần đã xoá được dời theo chuỗi, không sống lại', async (t) => {
  const s = await series(t, { freq: 'DAILY', interval: 1, end: count(5) });
  await s.remove('2026-12-09');
  await s.move('2026-12-07', '2026-12-08');
  assert.deepStrictEqual(s.days(), ['2026-12-08', '2026-12-09', '2026-12-11', '2026-12-12']);
});

test('ngày kết thúc được dời cùng chuỗi', async (t) => {
  const s = await series(t, weekly([1], { end: { type: 'until', until: '2026-12-28' } }));
  await s.move('2026-12-07', '2026-12-10');
  assert.deepStrictEqual(s.days(), ['2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
});

test('chỉ đổi giờ giữ nguyên ngày, kể cả ngoại lệ', async (t) => {
  const s = await series(t, weekly([1, 3], { end: count(4) }));
  await s.remove('2026-12-09');
  await s.move('2026-12-14', '2026-12-14', { hour: 14 });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-14', '2026-12-16']);
  assert.strictEqual(new Date(s.all()[0].start).getHours(), 14);
});

test('chuỗi nhiều thứ dời một ngày: mọi thứ cùng dời', async (t) => {
  const s = await series(t, weekly([1, 3], { end: count(4) }));
  await s.move('2026-12-09', '2026-12-10');
  assert.deepStrictEqual(s.days(), ['2026-12-08', '2026-12-10', '2026-12-15', '2026-12-17']);
});

test('chuỗi cách tuần dời từ Chủ nhật sang Thứ Hai giữ đúng nhịp', async (t) => {
  const s = await series(t, weekly([0], { interval: 2, end: count(3) }), '2026-12-13');
  await s.move('2026-12-13', '2026-12-14');
  assert.deepStrictEqual(s.days(), ['2026-12-14', '2026-12-28', '2027-01-11']);
});

test('chuỗi cách tuần không dời được thì báo lỗi và không đổi dữ liệu', async (t) => {
  const s = await series(t, weekly([1, 0], { interval: 2 }));
  const before = structuredClone(s.all());
  await assert.rejects(s.move('2026-12-07', '2026-12-08'), /cách tuần/);
  assert.deepStrictEqual(s.all(), before);
});

test('hộp thoại gửi quy tắc đã tính theo ngày mới: vẫn dời ngoại lệ', async (t) => {
  const s = await series(t, weekly([1], { end: count(4) }));
  await s.remove('2026-12-14');
  await s.move('2026-12-07', '2026-12-08', { recurrence: weekly([2], { end: count(4) }) });
  assert.deepStrictEqual(s.days(), ['2026-12-08', '2026-12-22', '2026-12-29']);
});

test('giữ "Thứ Hai – Thứ Sáu" khi đổi ngày trong hộp thoại', async (t) => {
  const rule = weekly([1, 2, 3, 4, 5], { end: count(7) });
  const s = await series(t, rule);
  await s.move('2026-12-09', '2026-12-10', { recurrence: rule, hour: 15 });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15']);
});

test('chỉ đổi điều kiện kết thúc thì giữ các lần đã xoá', async (t) => {
  const s = await series(t, weekly([1], { end: count(4) }));
  await s.remove('2026-12-14');
  await s.move('2026-12-07', '2026-12-07', { recurrence: weekly([1], { end: count(5) }) });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-21', '2026-12-28', '2027-01-04']);
});

test('đổi sang quy tắc khác thì dùng quy tắc mới', async (t) => {
  const s = await series(t, weekly([1], { end: count(3) }));
  await s.remove('2026-12-14');
  await s.move('2026-12-07', '2026-12-07', { recurrence: { freq: 'DAILY', interval: 1, end: count(3) } });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-08', '2026-12-09']);
});

test('bỏ lặp lại biến chuỗi thành một sự kiện', async (t) => {
  const s = await series(t, weekly([1]));
  await s.move('2026-12-07', '2026-12-08', { recurrence: null });
  assert.strictEqual(s.all()[0].recurrence, undefined);
  assert.deepStrictEqual(s.days(), ['2026-12-08']);
});

test('chuỗi theo ngày trong tháng', async (t) => {
  const s = await series(t, { freq: 'MONTHLY', interval: 1, end: count(3) }, '2026-12-10');
  await s.remove('2027-01-10');
  await s.move('2027-02-10', '2027-02-12');
  assert.deepStrictEqual(s.days(), ['2026-12-12', '2027-02-12']);
});

test('chuyển sang ngày 31: tháng không có ngày 31 được bỏ qua', async (t) => {
  const s = await series(t, { freq: 'MONTHLY', interval: 1, end: count(3) }, '2027-01-30');
  await s.move('2027-01-30', '2027-01-31');
  assert.deepStrictEqual(s.days('2027-01-01', '2027-08-01'), ['2027-01-31', '2027-03-31', '2027-05-31']);
});

test('chuỗi theo thứ trong tháng', async (t) => {
  const s = await series(t, { freq: 'MONTHLY', interval: 1, nth: { n: 2, dow: 1 }, end: count(3) }, '2026-12-14');
  await s.move('2027-01-11', '2027-01-12');
  assert.deepStrictEqual(s.days(), ['2026-12-08', '2027-01-12', '2027-02-09']);
});

test('chuỗi hằng năm', async (t) => {
  const s = await series(t, { freq: 'YEARLY', interval: 1, end: count(2) }, '2026-12-07');
  await s.move('2027-12-07', '2027-12-09');
  assert.deepStrictEqual(s.days('2026-01-01', '2030-01-01'), ['2026-12-09', '2027-12-09']);
});

test('sự kiện cả ngày nhiều ngày giữ độ dài', async (t) => {
  profile(t);
  const svc = source('src/eventsvc');
  const store = source('src/store');
  const saved = await svc.save({ accountId: 'local', calId: 'local', title: 'Đợt', allDay: true, start: '2026-12-07', end: '2026-12-09', recurrence: weekly([1]) });
  await svc.save({ accountId: 'local', calId: 'local', id: saved.id, title: 'Đợt', allDay: true, occ: '2026-12-14', scope: 'all', start: '2026-12-16', end: '2026-12-18' });
  const [item] = store.load().local.events;
  assert.deepStrictEqual([item.start, item.end, item.recurrence.byDay], ['2026-12-09', '2026-12-11', [3]]);
});

test('"từ lần này trở đi": ngoại lệ, số lần và phần cũ đều đúng', async (t) => {
  const s = await series(t, { freq: 'DAILY', interval: 1, end: count(6) });
  await s.remove('2026-12-11');
  await s.move('2026-12-09', '2026-12-10', { scope: 'future' });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11', '2026-12-13']);
});

test('"từ lần này trở đi" với quy tắc tuần được tính lại trong hộp thoại', async (t) => {
  const s = await series(t, weekly([1], { end: count(5) }));
  await s.remove('2026-12-28');
  await s.move('2026-12-21', '2026-12-22', { scope: 'future', recurrence: weekly([2], { end: count(5) }) });
  assert.deepStrictEqual(s.days(), ['2026-12-07', '2026-12-14', '2026-12-22', '2027-01-05']);
});

for (const [label, recurrence] of [
  ['hằng ngày', { freq: 'DAILY', interval: 1 }],
  ['hằng tuần', { freq: 'WEEKLY', interval: 1, byDay: [1, 2, 3, 4, 5, 6, 0] }],
  ['hằng tháng', { freq: 'MONTHLY', interval: 1 }],
]) {
  test(`chuỗi ${label} bắt đầu rất lâu vẫn hiển thị`, (t) => {
    profile(t);
    const Recur = source('renderer/recur.js');
    const old = { start: at('1500-01-01'), end: at('1500-01-01', 10), recurrence };
    const found = Recur.expand(old, new Date(2026, 11, 1), new Date(2027, 0, 8));
    assert.ok(found.length >= 2, String(found.length));
  });
}

test('chuỗi hằng ngày từ 2009 hiện đủ một tuần', (t) => {
  profile(t);
  const Recur = source('renderer/recur.js');
  const old = { start: at('2009-01-01'), end: at('2009-01-01', 10), recurrence: { freq: 'DAILY', interval: 1 } };
  const found = Recur.expand(old, Recur.parseYmd('2026-12-01'), Recur.parseYmd(plus('2026-12-01', 7))).map((o) => o.occ);
  assert.deepStrictEqual(found, [0, 1, 2, 3, 4, 5, 6].map((n) => plus('2026-12-01', n)));
});
