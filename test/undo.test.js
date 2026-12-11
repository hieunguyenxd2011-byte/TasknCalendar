const test = require('node:test');
const assert = require('node:assert');
const { profile, source, event } = require('./helpers');

function app(t) {
  profile(t);
  const store = source('src/store.js');
  const handlers = source('src/handlers.js').createHandlers({
    store, evsvc: source('src/eventsvc.js'), manage: source('src/manage.js'), projectsvc: source('src/projectsvc.js'), P: {}, cloud: {},
  });
  return { store, handlers, local: () => store.load().local };
}
const copy = (value) => JSON.parse(JSON.stringify(value));
const task = (id, extra = {}) => ({ id, accountId: 'local', listId: 'local', title: 'Việc ' + id, done: false, ...extra });

test('hoàn tác lần lượt thêm, sửa, xoá và trả mục xoá về đúng chỗ', async (t) => {
  const { handlers, local } = app(t);
  await handlers['event:save'](event(undefined, { title: 'Họp' }));
  await handlers['task:save'](task(undefined, { title: 'A' }));
  await handlers['task:save'](task(undefined, { title: 'B' }));
  const [a] = copy(local().tasks);
  await handlers['task:save']({ ...a, title: 'A sửa' });
  await handlers['task:delete'](copy(local().tasks[0]));
  const titles = () => local().tasks.map((item) => item.title);

  assert.strictEqual(handlers['history:undo']().label, 'xoá “A sửa”');
  assert.deepStrictEqual(titles(), ['A sửa', 'B']);
  handlers['history:undo']();
  assert.deepStrictEqual(titles(), ['A', 'B']);
  handlers['history:undo']();
  handlers['history:undo']();
  assert.deepStrictEqual(titles(), []);
  assert.strictEqual(handlers['history:undo']().label, 'thêm “Họp”');
  assert.strictEqual(local().events.length, 0);
  assert.deepStrictEqual(handlers['history:undo'](), { status: 'empty' });
});

test('một lệnh đổi nhiều mục thì hoàn tác cả nhóm; lưu không đổi gì không tạo bước mới', async (t) => {
  const { handlers, local } = app(t);
  await handlers['event:save'](event(undefined, { title: 'Chuyển đổi' }));
  const [made] = copy(local().events);
  await handlers['event:save'](copy(made));
  await handlers['item:convert']({ from: 'event', id: made.id });
  assert.deepStrictEqual([local().events.length, local().tasks.length], [0, 1]);
  handlers['history:undo']();
  assert.deepStrictEqual([local().events.length, local().tasks.length], [1, 0]);
  assert.strictEqual(handlers['history:undo']().label, 'thêm “Chuyển đổi”');
});


test('đưa công việc dự án và một lần sự kiện lặp vào Việc chưa ấn định và hoàn tác được', async (t) => {
  const { handlers, local } = app(t);
  const { id } = await handlers['project:save']({ name: 'Dự án thử', freeDone: true });
  const taskBefore = await handlers['task:save'](task(undefined, { listId: id, title: 'Thẻ cha', due: '2026-12-11', time: '09:00',
    durationMinutes: 45, notes: 'Giữ ghi chú', project: { start: '2026-12-09', showOnCalendar: true,
      checklists: [{ title: 'Việc con', items: [{ text: 'Có lịch riêng', date: '2026-12-12' }] }] } }));
  await handlers['item:convert']({ from: 'task', id: taskBefore.id, unscheduled: true });
  const child = taskBefore.project.checklists;
  const [pending] = local().tasks;
  assert.deepStrictEqual([pending.id,pending.due,pending.time,pending.durationMinutes,pending.project.deadline],
    [taskBefore.id,null,null,null,null]);
  assert.ok(!pending.project.start && !pending.project.showOnCalendar);
  assert.deepStrictEqual(pending.project.checklists, child);
  assert.strictEqual(pending.notes, 'Giữ ghi chú');
  handlers['history:undo']();
  assert.strictEqual(local().tasks[0].due, '2026-12-11');
  const series = await handlers['event:save'](event(undefined, { projectId: id, allDay: true, start: '2026-12-11', end: '2026-12-12',
    title: 'Họp định kỳ', description: 'Ghi chú họp', location: 'Phòng 3', recurrence: { freq: 'DAILY', interval: 1, end: { type: 'never' } } }));
  await handlers['item:convert']({ from: 'event', id: series.id, occ: '2026-12-12', unscheduled: true });
  assert.deepStrictEqual(local().events[0].exdates, ['2026-12-12']);
  await assert.rejects(async () => handlers['item:convert']({ from: 'event', id: series.id, occ: '2026-12-12', unscheduled: true }), /không còn trong chuỗi/);
  const converted = local().tasks.find((entry) => entry.title === 'Họp định kỳ');
  assert.strictEqual(converted.listId, id);
  assert.deepStrictEqual([converted.due,converted.project.deadline,converted.time,converted.done],[null,null,null,false]);
  assert.match(converted.notes, /Ghi chú họp[\s\S]*Phòng 3/);
  handlers['history:undo']();
  assert.strictEqual(local().events[0].exdates, undefined);
  assert.strictEqual(local().tasks.length, 1);
});

test('không ghi đè mục đã đổi từ nơi khác và không lùi qua thao tác tài khoản ngoài', async (t) => {
  const { store, handlers, local } = app(t);
  await handlers['task:save'](task(undefined, { title: 'Của tôi' }));
  local().tasks[0] = { ...local().tasks[0], title: 'Máy khác sửa' };
  store.save();
  assert.strictEqual(handlers['history:undo']().status, 'changed');
  assert.strictEqual(local().tasks[0].title, 'Máy khác sửa');

  await handlers['task:save'](task(undefined, { title: 'Cục bộ' }));
  await assert.rejects(handlers['task:delete']({ accountId: 'google-x', listId: 'l', id: '1' }));
  assert.strictEqual(handlers['history:undo']().status, 'done');
});

test('không bỏ lịch vừa thêm khi đã có sự kiện khác đặt vào đó', async (t) => {
  const { store, handlers, local } = app(t);
  const calendar = await handlers['cal:add']({ accountId: 'local', name: 'Mới' });
  local().events.push(event('tu-thu', { calId: calendar.id }));
  store.save();
  assert.strictEqual(handlers['history:undo']().status, 'changed');
  assert.ok(local().calendars.some((item) => item.id === calendar.id));
});
