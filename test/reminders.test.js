const test = require('node:test');
const assert = require('node:assert');
const { dueEvents, dueTasks, LOOKAHEAD_DAYS } = require('../renderer/reminders');

const time = (d, h = 0, m = 0) => +new Date(2026, 11, d, h, m);
const event = (start, extra = {}) => ({ _key: 'k', start: 's', _s: new Date(start), allDay: false, reminders: null, ...extra });
const none = () => 0, ten = () => 10;
const fired = (list, now, fallback = ten) => dueEvents(list, now, fallback).map((due) => due.minutes);

test('nhắc mặc định trước 10 phút, không sớm hơn', () => {
  const list = [event(time(7, 9))];
  assert.deepStrictEqual(fired(list, time(7, 8, 49)), []);
  assert.deepStrictEqual(fired(list, time(7, 8, 50)), [10]);
});

test('vẫn nhắc nếu trễ vài phút, không nhắc sự kiện đã bắt đầu lâu', () => {
  const list = [event(time(7, 9))];
  assert.deepStrictEqual(fired(list, time(7, 9, 4)), [10]);
  assert.deepStrictEqual(fired(list, time(7, 9, 5)), []);
});

test('nhắc trước 1 tuần và 4 tuần', () => {
  const list = [event(time(30, 9), { reminders: [10080, 40320] })];
  assert.deepStrictEqual(fired(list, time(23, 9)), [10080, 40320]);
  assert.ok(LOOKAHEAD_DAYS * 1440 >= 40320);
});

test('tắt nhắc: danh sách rỗng hoặc mặc định 0', () => {
  assert.deepStrictEqual(fired([event(time(7, 9), { reminders: [] })], time(7, 8, 55)), []);
  assert.deepStrictEqual(fired([event(time(7, 9))], time(7, 8, 55), none), []);
});

test('nhắc "tại thời điểm bắt đầu"', () => {
  assert.deepStrictEqual(fired([event(time(7, 9), { reminders: [0] })], time(7, 9)), [0]);
});

test('sự kiện cả ngày dùng mặc định: báo lúc 08:00 đến hết ngày', () => {
  const list = [event(time(7), { allDay: true })];
  assert.deepStrictEqual(fired(list, time(7, 7, 59)), []);
  assert.deepStrictEqual(fired(list, time(7, 8)), [10]);
  assert.deepStrictEqual(fired(list, time(7, 23, 59)), [10]);
  assert.deepStrictEqual(fired(list, time(8, 0)), []);
});

test('sự kiện cả ngày nhắc trước 1 ngày', () => {
  const list = [event(time(8), { allDay: true, reminders: [1440] })];
  assert.deepStrictEqual(fired(list, time(6, 23)), []);
  assert.deepStrictEqual(fired(list, time(7, 9)), [1440]);
});

test('công việc có giờ được nhắc đúng giờ; bỏ qua việc đã xong hoặc không có giờ', () => {
  const task = (extra) => ({ _key: 't', due: '2026-12-07', time: '16:00', done: false, ...extra });
  assert.deepStrictEqual(dueTasks([task()], time(7, 15, 59)), []);
  assert.strictEqual(dueTasks([task()], time(7, 16, 1)).length, 1);
  assert.deepStrictEqual(dueTasks([task()], time(7, 16, 5)), []);
  assert.deepStrictEqual(dueTasks([task({ done: true }), task({ time: null }), task({ due: null })], time(7, 16)), []);
});

test('đổi giờ công việc tạo lời nhắc mới', () => {
  const key = (value) => dueTasks([{ _key: 't', due: '2026-12-07', time: value }], +new Date(`2026-12-07T${value}:00`))[0].key;
  assert.notStrictEqual(key('16:00'), key('17:00'));
});
