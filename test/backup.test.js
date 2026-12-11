const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { state, profile, source, event } = require('./helpers');

const calendar = (id, name = id) => ({ id, name, color: '#33b679' });
const task = (id, extra = {}) => ({ id, accountId: 'local', listId: 'local', title: 'Việc ' + id, due: null, ...extra });
const file = (extra = {}) => ({
  calendars: [calendar('local', 'Lịch cục bộ'), calendar('site', 'Công trường')],
  events: [event('new', { calId: 'site' })],
  taskLists: [{ id: 'local', name: 'Công việc của tôi' }],
  tasks: [task('t-new')],
  ...extra,
});
const ids = (items) => items.map((item) => item.id);

// Mở ứng dụng giả lập đang có sự kiện "old" rồi chọn tệp sao lưu và trả lời hộp thoại.
function setup(t, backupFile, answer) {
  const p = profile(t);
  source('app-main');
  const store = source('src/store');
  store.load().local.events.push(event('old'));
  store.save();
  fs.writeFileSync(p.file('backup.json'), typeof backupFile === 'string' ? backupFile : JSON.stringify(backupFile));
  state.open = { canceled: false, filePaths: [p.file('backup.json')] };
  state.answer = answer;
  const safety = () => p.files().filter((name) => name.startsWith('local-before-import-'));
  return { p, store, safety, run: () => state.handlers['import:open']() };
}

test('huỷ ở hộp thoại xác nhận thì không đổi dữ liệu', async (t) => {
  const { store, safety, run } = setup(t, file(), 2);
  assert.strictEqual(await run(), false);
  assert.deepStrictEqual(ids(store.load().local.events), ['old']);
  assert.deepStrictEqual(safety(), []);
  assert.strictEqual(state.prompts[0].cancelId, 2);
});

test('gộp: giữ dữ liệu đang có, thêm sự kiện và lịch tự tạo', async (t) => {
  const { p, store, safety, run } = setup(t, file(), 0);
  const result = await run();
  const local = store.load().local;
  assert.deepStrictEqual(ids(local.events), ['old', 'new']);
  assert.deepStrictEqual(ids(local.calendars), ['local', 'site']);
  assert.deepStrictEqual(ids(local.tasks), ['t-new']);
  assert.match(result.message, /Đã thêm 1 sự kiện, 1 công việc/);
  assert.deepStrictEqual(ids(p.json(safety()[0]).events), ['old']);
});

test('gộp: mục trùng mã giữ bản đang có', async (t) => {
  const { store, run } = setup(t, file({ events: [event('old', { title: 'Bản trong file' })] }), 0);
  await run();
  assert.deepStrictEqual(store.load().local.events.map((item) => item.title), ['Sự kiện old']);
});

test('thay thế: dữ liệu đúng như file, bản cũ được sao lưu và nhập lại được', async (t) => {
  const { p, store, safety, run } = setup(t, file(), 1);
  await run();
  assert.deepStrictEqual(ids(store.load().local.events), ['new']);
  assert.deepStrictEqual(ids(store.load().local.calendars), ['local', 'site']);
  state.open = { canceled: false, filePaths: [p.file(safety()[0])] };
  await run();
  assert.deepStrictEqual(ids(store.load().local.events), ['old']);
});

for (const [label, content] of [
  ['không phải JSON', 'abc'],
  ['thiếu danh sách công việc', { events: [] }],
  ['có mục rỗng', { events: [null], tasks: [] }],
  ['có sự kiện thiếu thời gian', { events: [{ id: 'x', accountId: 'local', calId: 'local', title: 'x' }], tasks: [] }],
  ['trùng mã', { events: [event('x'), event('x')], tasks: [] }],
  ['dự án không có cột', file({ taskLists: [{ id: 'p', name: 'P', project: { columns: [] } }] })],
]) {
  test(`từ chối file ${label} trước khi hỏi và không đổi dữ liệu`, async (t) => {
    const { store, safety, run } = setup(t, content, 1);
    await assert.rejects(run(), /File sao lưu/);
    assert.deepStrictEqual(ids(store.load().local.events), ['old']);
    assert.strictEqual(state.prompts.length, 0);
    assert.deepStrictEqual(safety(), []);
  });
}

test('lịch trùng tên khác mã được đổi tên', (t) => {
  profile(t);
  const backup = source('src/backup');
  const current = { calendars: [calendar('a', 'Công trường')], events: [], taskLists: [], tasks: [] };
  const { local } = backup.merge(current, { calendars: [calendar('b', 'công trường')], events: [], taskLists: [], tasks: [] });
  assert.deepStrictEqual(local.calendars.map((item) => item.name), ['Công trường', 'công trường (2)']);
});

test('bản sao lưu cũ không có lịch giữ lịch đang có; mục mồ côi được cấp chỗ chứa', (t) => {
  profile(t);
  const backup = source('src/backup');
  const current = { calendars: [calendar('local'), calendar('mine')], events: [], taskLists: [{ id: 'local', name: 'L' }], tasks: [] };
  const old = backup.read(JSON.stringify({ events: [event('e', { calId: 'gone' })], tasks: [task('t', { listId: 'lost' })] }));
  const { local } = backup.replace(current, old);
  assert.deepStrictEqual(ids(local.calendars), ['local', 'mine', 'gone']);
  assert.deepStrictEqual(ids(local.taskLists), ['local', 'lost']);
});

test('thẻ dự án trỏ tới cột không tồn tại được đưa về cột phù hợp', (t) => {
  profile(t);
  const backup = source('src/backup');
  const project = { columns: [{ id: 'todo', name: 'Cần làm' }, { id: 'done', name: 'Xong', done: true }] };
  const current = { calendars: [calendar('local')], events: [], taskLists: [{ id: 'p', name: 'P', project }], tasks: [] };
  const incoming = { calendars: [], events: [], taskLists: [], tasks: [task('t', { listId: 'p', done: true, project: { columnId: 'cu' } })] };
  assert.strictEqual(backup.merge(current, incoming).local.tasks[0].project.columnId, 'done');
});
