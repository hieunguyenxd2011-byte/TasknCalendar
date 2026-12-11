const test = require('node:test');
const assert = require('node:assert');
const { limitSeries, nearest } = require('../renderer/search-results');
const { keepFailed, changed } = require('../renderer/sync-merge');

const day = (d) => new Date(2026, 11, d);
const item = (d, extra = {}) => ({ accountId: 'local', calId: 'local', id: 'e' + d, _s: day(d), _e: day(d + 1), ...extra });

test('chuỗi lặp chỉ hiện 5 lần sắp tới, sự kiện đơn hiện đủ', () => {
  const series = Array.from({ length: 20 }, (_, i) => item(i + 1, { id: 's', occ: 'x' + i }));
  const out = limitSeries([...series, item(2), item(25)], day(10));
  assert.deepStrictEqual(out.filter((e) => e.occ).map((e) => e._s.getDate()), [10, 11, 12, 13, 14]);
  assert.strictEqual(out.filter((e) => !e.occ).length, 2);
});

test('chuỗi đã kết thúc hiện lần gần nhất', () => {
  const series = [1, 2, 3].map((d) => item(d, { accountId: 'g', seriesId: 's' }));
  assert.deepStrictEqual(limitSeries(series, day(20)).map((e) => e._s.getDate()), [3]);
});

test('quá nhiều kết quả: giữ phần gần hôm nay theo thứ tự thời gian', () => {
  const rows = [1, 30, 9, 11, 10].map((n) => ({ time: n }));
  const out = nearest(rows, 10, 3);
  assert.deepStrictEqual(out.rows.map((r) => r.time), [9, 10, 11]);
  assert.strictEqual(out.hidden, 2);
});

test('giữ dữ liệu cũ của lịch và tài khoản chưa đọc được', () => {
  const key = (e) => e.accountId + '|' + e.calId;
  const previous = [{ accountId: 'a', calId: '1', id: 'x' }, { accountId: 'a', calId: '2', id: 'y' }, { accountId: 'b', calId: '1', id: 'z' }];
  const next = [{ accountId: 'a', calId: '1', id: 'moi' }];
  assert.deepStrictEqual(keepFailed(next, previous, ['a|2', 'b'], key).map((e) => e.id), ['moi', 'y', 'z']);
  assert.deepStrictEqual(keepFailed(next, previous, [], key), next);
});

test('thứ tự trả về khác nhau không bị coi là thay đổi', () => {
  assert.strictEqual(changed([{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 1 }]), false);
  assert.strictEqual(changed([{ id: 1, title: 'a' }], [{ id: 1, title: 'b' }]), true);
});

test('đồng bộ báo đúng lịch và tài khoản bị lỗi', async (t) => {
  const { profile, source, state } = require('./helpers');
  profile(t);
  source('app-main');
  const providers = source('src/providers');
  source('src/store').load().accounts.push({ id: 'g', provider: 'google', email: 'g@example.com' }, { id: 'm', provider: 'microsoft', email: 'm@example.com' });
  const pages = [];
  providers.google.calendars = async () => [{ id: 'ok' }, { id: 'bad' }];
  providers.google.events = async (_, calendar, min, max, limit) => { pages.push(limit); if (calendar === 'bad') throw new Error('mạng'); return [{ id: 'e' }]; };
  providers.microsoft.calendars = async () => { throw new Error('mạng'); };
  const result = await state.handlers['sync:events'](null, 'a', 'b', [], 40);
  assert.deepStrictEqual(result.failed.sort(), ['g|bad', 'm']);
  assert.strictEqual(result.errors.length, 2);
  assert.deepStrictEqual(pages, [40, 40]);
});
