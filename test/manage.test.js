const test = require('node:test');
const assert = require('node:assert');
const { profile, source, state, event } = require('./helpers');

const task = (id, extra = {}) => ({ id, accountId: 'local', listId: 'local', title: 'Việc ' + id, due: null, done: false, ...extra });
const ids = (items) => items.map((item) => item.id);

function setup(t) {
  const p = profile(t);
  const store = source('src/store');
  const data = store.load();
  data.local.calendars.push({ id: 'site', name: 'Công trường', color: '#33b679' });
  data.local.events.push(event('e1', { calId: 'site' }), event('e2'));
  data.local.taskLists.push({ id: 'work', name: 'Hồ sơ' });
  data.local.tasks.push(task('t1', { listId: 'work', calendarKey: 'local|site' }), task('t2'));
  data.taskCalendars = { 'g|l|r': 'local|site' };
  data.settings.hiddenCals = ['local|site'];
  data.settings.calendarReminders = { 'local|site': 30 };
  store.save();
  const backups = () => p.files().filter((name) => name.startsWith('local-before-delete-'));
  return { p, store, backups, manage: source('src/manage') };
}

test('xoá lịch và chuyển sự kiện sang lịch khác', (t) => {
  const s = setup(t);
  const { local, settings } = s.manage.deleteCalendar({ id: 'site', moveTo: 'local' });
  assert.deepStrictEqual(ids(local.calendars), ['local']);
  assert.deepStrictEqual(local.events.map((e) => e.calId), ['local', 'local']);
  assert.strictEqual(local.tasks[0].calendarKey, 'local|local');
  assert.deepStrictEqual(s.store.load().taskCalendars, { 'g|l|r': 'local|local' });
  assert.deepStrictEqual([settings.hiddenCals, settings.calendarReminders], [[], {}]);
});

test('xoá lịch cùng sự kiện; bản sao lưu nhập lại được bằng Gộp', async (t) => {
  const s = setup(t);
  const { local, backup } = s.manage.deleteCalendar({ id: 'site' });
  assert.deepStrictEqual(ids(local.events), ['e2']);
  assert.strictEqual(local.tasks[0].calendarKey, null);
  assert.deepStrictEqual(s.store.load().taskCalendars, {});
  source('app-main');
  state.open = { canceled: false, filePaths: [backup] };
  state.answer = 0;
  await state.handlers['import:open']();
  const restored = source('src/store').load().local;
  assert.deepStrictEqual(ids(restored.events).sort(), ['e1', 'e2']);
  assert.deepStrictEqual(ids(restored.calendars), ['local', 'site']);
});

test('không xoá được lịch hoặc danh sách mặc định, đích không hợp lệ; dữ liệu giữ nguyên', (t) => {
  const s = setup(t);
  const before = structuredClone(s.store.load().local);
  for (const run of [
    () => s.manage.deleteCalendar({ id: 'local' }),
    () => s.manage.deleteCalendar({ id: 'khong-co' }),
    () => s.manage.deleteCalendar({ id: 'site', moveTo: 'site' }),
    () => s.manage.deleteCalendar({ id: 'site', moveTo: 'khong-co' }),
    () => s.manage.deleteList({ id: 'local' }),
    () => s.manage.deleteList({ id: 'work', moveTo: 'work' }),
  ]) assert.throws(run);
  assert.deepStrictEqual(s.store.load().local, before);
  assert.deepStrictEqual(s.backups(), []);
});

test('tạo và đổi tên danh sách, không cho trùng tên', (t) => {
  const s = setup(t);
  const { id } = s.manage.saveList({ name: '  Mua sắm ' });
  assert.strictEqual(s.store.load().local.taskLists.at(-1).name, 'Mua sắm');
  s.manage.saveList({ id, name: 'Vật tư' });
  s.manage.saveList({ id, name: 'vật tư' });
  assert.throws(() => s.manage.saveList({ name: 'hồ sơ' }), /trùng tên/);
  assert.throws(() => s.manage.saveList({ id, name: '   ' }), /nhập tên/);
  assert.throws(() => s.manage.saveList({ id: 'khong-co', name: 'x' }), /Không tìm thấy/);
});

test('xoá danh sách: chuyển công việc hoặc xoá cùng', (t) => {
  const s = setup(t);
  assert.deepStrictEqual(s.manage.deleteList({ id: 'work', moveTo: 'local' }).local.tasks.map((x) => x.listId), ['local', 'local']);
  const { id } = s.manage.saveList({ name: 'Tạm' });
  s.store.load().local.tasks.push(task('t3', { listId: id }));
  assert.deepStrictEqual(ids(s.manage.deleteList({ id }).local.tasks), ['t1', 't2']);
  assert.strictEqual(s.backups().length, 2);
});

function withProject(t) {
  const s = setup(t);
  const projects = source('src/projectsvc');
  const { id } = projects.saveProject({ name: 'Nhà xưởng' });
  const columns = s.store.load().local.taskLists.find((l) => l.id === id).project.columns;
  const add = (taskId, column, extra = {}) => {
    const card = task(taskId, { listId: id, project: { columnId: columns[column].id, ...extra } });
    projects.taskProject(s.store.load().local, card);
    s.store.load().local.tasks.push(card);
  };
  return { ...s, projects, id, columns, add, cards: () => s.store.load().local.tasks.filter((x) => x.listId === id) };
}

test('xoá dự án và giữ công việc: bỏ thông tin thẻ', (t) => {
  const s = withProject(t);
  s.add('c1', 0);
  const { local } = s.manage.deleteList({ id: s.id, moveTo: 'local' });
  const moved = local.tasks.find((x) => x.id === 'c1');
  assert.strictEqual(moved.listId, 'local');
  assert.strictEqual(moved.project, undefined);
});

test('xoá cột: thẻ (kể cả lưu trữ) xuống cuối cột đích và đổi trạng thái theo cột', (t) => {
  const s = withProject(t);
  s.add('a', 3); s.add('b', 1); s.add('c', 1, { archived: true });
  const local = s.projects.deleteColumn({ id: s.id, columnId: s.columns[1].id, moveTo: s.columns[3].id });
  assert.strictEqual(local.taskLists.find((l) => l.id === s.id).project.columns.length, 3);
  const cards = s.cards().sort((x, y) => x.project.position - y.project.position);
  assert.deepStrictEqual(ids(cards), ['a', 'b', 'c']);
  assert.ok(cards.every((card) => card.done && card.project.columnId === s.columns[3].id));
  assert.strictEqual(cards[2].project.archived, true);
});

test('xoá cột trống không cần đích', (t) => {
  const s = withProject(t);
  s.projects.deleteColumn({ id: s.id, columnId: s.columns[2].id });
  assert.strictEqual(s.store.load().local.taskLists.find((l) => l.id === s.id).project.columns.length, 3);
});

test('giữ ít nhất một cột hoàn thành, một cột chưa hoàn thành và đích hợp lệ', (t) => {
  const s = withProject(t);
  s.add('a', 0);
  const remove = (column, moveTo) => s.projects.deleteColumn({ id: s.id, columnId: s.columns[column].id, moveTo });
  assert.throws(() => remove(3, s.columns[0].id), /cột hoàn thành/);
  assert.throws(() => remove(0), /Hãy chọn cột/);
  assert.throws(() => remove(0, s.columns[0].id), /Hãy chọn cột/);
  remove(1); remove(2);
  assert.throws(() => remove(0, s.columns[3].id), /chưa hoàn thành/);
});

test('xoá được đồng bộ sang máy khác', async (t) => {
  const s = setup(t);
  await source('src/local-sync').createLocalSync(s.store, () => {}).connect(s.p.file('shared'));
  s.manage.deleteCalendar({ id: 'site' });
  const tombstones = s.store.load().localSync.records.filter((r) => r.value === null).map((r) => r.id).sort();
  assert.deepStrictEqual(tombstones, ['e1', 'site']);
});
