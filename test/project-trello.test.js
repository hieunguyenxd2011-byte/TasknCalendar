const test = require('node:test');
const assert = require('node:assert');
const { profile, source, state } = require('./helpers');
const Stats = require('../renderer/project-stats');

function setup(t, input = {}) {
  profile(t);
  const store = source('src/store'), projects = source('src/projectsvc');
  const { id } = projects.saveProject({ name: 'Bảng', ...input });
  const board = () => store.load().local.taskLists.find((list) => list.id === id).project;
  const add = (taskId, column, extra = {}, meta = {}) => {
    const task = { id: taskId, accountId: 'local', listId: id, title: taskId, done: false, ...extra, project: { columnId: board().columns[column].id, ...meta } };
    projects.taskProject(store.load().local, task);
    store.load().local.tasks.push(task);
    return task;
  };
  const get = (taskId) => store.load().local.tasks.find((task) => task.id === taskId);
  const save = (change) => projects.saveProject({ id, name: 'Bảng', columns: board().columns, ...change });
  return { store, projects, id, board, add, get, save };
}
const image = 'data:image/jpeg;base64,' + 'A'.repeat(100);

test('đánh dấu công việc còn giờ chuyển ngay sang cột hoàn thành của bảng Trello', async (t) => {
  const s = setup(t, { freeDone: true });
  source('app-main.js');
  assert.ok(s.board().columns.every((column) => !column.done));
  const original = s.add('a', 1, { due: '2099-12-10', time: '10:00', durationMinutes: 120 });
  const saveTask = (task, done) => state.handlers['task:save'](null, { ...task, done });
  const done = await saveTask(original, true);
  assert.strictEqual(done.done, true);
  assert.strictEqual(done.project.columnId, s.board().columns[3].id);
  assert.deepStrictEqual([done.due, done.time, done.durationMinutes], ['2099-12-10', '10:00', 120]);
  const reopened = await saveTask(done, false);
  assert.strictEqual(reopened.done, false);
  assert.strictEqual(reopened.project.columnId, s.board().columns[0].id);
  await saveTask(reopened, true);
  s.projects.moveProjectCard({ id: 'a', columnId: s.board().columns[2].id });
  assert.strictEqual(s.get('a').done, true);
  s.projects.deleteColumn({ id: s.id, columnId: s.board().columns[2].id, moveTo: s.board().columns[0].id });
  assert.strictEqual(s.get('a').done, true);
});

test('bảng Trello thiếu cột hoàn thành vẫn đánh dấu xong tại chỗ', (t) => {
  const s = setup(t, { freeDone: true });
  s.save({ columns: s.board().columns.map((column, i) => i === 3 ? { ...column, name: 'Tổng hợp' } : column) });
  const card = s.add('a', 1);
  const done = { ...card, done: true };
  s.projects.taskProject(s.store.load().local, done, card);
  assert.strictEqual(done.done, true);
  assert.strictEqual(done.project.columnId, card.project.columnId);
});

test('đổi qua lại giữa danh sách hoàn thành và đánh dấu trên thẻ giữ đúng trạng thái', (t) => {
  const s = setup(t);
  s.add('xong', 3); s.add('dang', 1);
  s.save({ freeDone: true });
  assert.deepStrictEqual([s.get('xong').done, s.get('dang').done], [true, false]);
  s.get('dang').done = true;
  s.save({ freeDone: false });
  const last = s.board().columns.at(-1);
  assert.strictEqual(last.done, true);
  assert.deepStrictEqual([s.get('dang').done, s.get('dang').project.columnId], [true, last.id]);
});

test('màu danh sách và nền bảng được giữ, xoá được; dữ liệu lạ bị loại', (t) => {
  const s = setup(t);
  s.save({ columns: s.board().columns.map((column, i) => (i ? column : { ...column, color: '#AE2E24' })), background: 'ocean' });
  assert.deepStrictEqual([s.board().columns[0].color, s.board().background], ['#ae2e24', 'ocean']);
  s.save({});
  assert.deepStrictEqual([s.board().columns[0].color, s.board().background], ['#ae2e24', 'ocean']);
  s.save({ columns: s.board().columns.map((column) => ({ ...column, color: null })), background: image });
  assert.deepStrictEqual([s.board().columns[0].color, s.board().background], [undefined, image]);
  assert.throws(() => s.save({ background: 'url(https://x)' }), /Ảnh nền/);
  assert.throws(() => s.save({ background: 'data:image/jpeg;base64,' + 'A'.repeat(200000) }), /Ảnh nền/);
});

test('thẻ lưu ngày bắt đầu, bìa, nhận xét trong giới hạn đồng bộ', (t) => {
  const s = setup(t);
  const card = s.add('a', 0, {}, { start: '2026-12-01', cover: image, comments: [{ text: ' Đã gửi ', at: '2026-12-02T03:00:00.000Z' }, { text: '' }] });
  assert.deepStrictEqual([card.project.start, card.project.cover, card.project.comments], ['2026-12-01', image, [{ text: 'Đã gửi', at: '2026-12-02T03:00:00.000Z' }]]);
  const bad = s.add('b', 0, {}, { start: 'mai', cover: 'javascript:alert(1)', comments: Array.from({ length: 200 }, () => ({ text: 'x'.repeat(5000) })) });
  assert.deepStrictEqual([bad.project.start, bad.project.cover, bad.project.comments.length], [undefined, undefined, 60]);
  const huge = s.add('c', 0, { notes: 'x' }, { cover: 'data:image/jpeg;base64,' + 'A'.repeat(100000), comments: bad.project.comments });
  assert.ok(!huge.project.cover && JSON.stringify(huge).length < 200000);
});

test('nhiều thành viên trên một thẻ được tính cho từng người', () => {
  const list = { id: 'p', project: { columns: [{ id: 'c', name: 'C' }] } };
  const rows = Stats.rows([list], [{ id: '1', listId: 'p', title: 'a', project: { columnId: 'c', assignee: 'An, Bình; an' } }]);
  assert.deepStrictEqual(Stats.members(rows[0].task), ['An', 'Bình']);
  assert.deepStrictEqual(Stats.byAssignee(rows, '2026-12-02').map((person) => person.name), ['An', 'Bình']);
  assert.strictEqual(Stats.filter(rows, { assignee: 'bình' }, '2026-12-02').length, 1);
  assert.strictEqual(Stats.filter(rows, { assignee: '' }, '2026-12-02').length, 0);
});

test('phân loại dự án: lưu, giữ nguyên khi không gửi, gộp cách viết và bỏ được', (t) => {
  const s = setup(t, { category: '  Thiết   kế ' });
  assert.strictEqual(s.board().category, 'Thiết kế');
  s.save({});
  assert.strictEqual(s.board().category, 'Thiết kế');
  const other = s.projects.saveProject({ name: 'Khác', category: 'THIẾT KẾ' });
  const found = () => s.store.load().local.taskLists.find((list) => list.id === other.id).project;
  assert.strictEqual(found().category, 'Thiết kế');
  s.save({ category: '' });
  assert.ok(!('category' in s.board()));
});

test('nhóm con: giữ khi không gửi, mất khi đổi loại hoặc bỏ loại', (t) => {
  const s = setup(t, { category: 'Thiết kế', subcategory: ' Chung   cư ' });
  assert.strictEqual(s.board().subcategory, 'Chung cư');
  s.save({});
  s.save({ category: 'thiết kế' });
  assert.strictEqual(s.board().subcategory, 'Chung cư');
  s.save({ category: 'Thẩm tra' });
  assert.ok(!('subcategory' in s.board()));
  s.save({ subcategory: 'Nhà xưởng' });
  assert.strictEqual(s.board().subcategory, 'Nhà xưởng');
  s.save({ category: '', subcategory: 'Nhà xưởng' });
  assert.ok(!('subcategory' in s.board()));
});

test('đổi tên thư mục: áp dụng cho mọi dự án bên trong, trùng tên thì gộp', (t) => {
  const s = setup(t, { category: 'Thiết kế', subcategory: 'Chung cư' });
  const add = (input) => s.projects.saveProject(input).id;
  const second = add({ name: 'B', category: 'Thiết kế', archived: true });
  const third = add({ name: 'C', category: 'Thẩm tra', subcategory: 'Chung cư' });
  const of = (id) => s.store.load().local.taskLists.find((list) => list.id === id).project;
  s.projects.renameFolder({ category: 'thiết kế', subcategory: 'Chung cư', name: ' Cao  tầng ' });
  assert.deepStrictEqual([of(s.id).subcategory, of(third).subcategory], ['Cao tầng', 'Chung cư']);
  s.projects.renameFolder({ category: 'Thiết kế', name: 'THẨM TRA' });
  assert.deepStrictEqual([of(s.id).category, of(second).category, of(s.id).subcategory], ['Thẩm tra', 'Thẩm tra', 'Cao tầng']);
  assert.throws(() => s.projects.renameFolder({ category: 'Không có', name: 'X' }));
  assert.throws(() => s.projects.renameFolder({ category: 'Thẩm tra', name: '  ' }));
});

test('nhóm con dùng chung: gộp cách viết giữa các loại, đổi tên ở một loại hoặc mọi loại', (t) => {
  const s = setup(t, { category: 'Thiết kế', subcategory: 'Chung cư' });
  const other = s.projects.saveProject({ name: 'B', category: 'Thẩm tra', subcategory: 'CHUNG CƯ' }).id;
  const of = (id) => s.store.load().local.taskLists.find((list) => list.id === id).project;
  assert.strictEqual(of(other).subcategory, 'Chung cư');
  s.projects.renameFolder({ category: 'Thẩm tra', subcategory: 'Chung cư', name: 'Cao tầng', everywhere: true });
  assert.deepStrictEqual([of(s.id).subcategory, of(other).subcategory], ['Cao tầng', 'Cao tầng']);
  s.projects.renameFolder({ category: 'Thẩm tra', subcategory: 'Cao tầng', name: 'Riêng' });
  assert.deepStrictEqual([of(s.id).subcategory, of(other).subcategory], ['Cao tầng', 'Riêng']);
});

test('danh mục tự khai báo: thêm, dùng, đổi tên và xoá', (t) => {
  const s = setup(t);
  const root = () => s.store.load().local.taskLists.find((list) => list.id === 'local');
  s.projects.declareFolder({ kind: 'category', name: ' Kết   cấu ' });
  s.projects.declareFolder({ kind: 'subcategory', name: 'Chung cư' });
  assert.deepStrictEqual(root().folders, { categories: ['Kết cấu'], subcategories: ['Chung cư'] });
  assert.throws(() => s.projects.declareFolder({ kind: 'category', name: 'KẾT CẤU' }));
  assert.throws(() => s.projects.declareFolder({ kind: 'khac', name: 'X' }));
  s.save({ category: 'kết cấu', subcategory: 'CHUNG CƯ' });
  assert.deepStrictEqual([s.board().category, s.board().subcategory], ['Kết cấu', 'Chung cư']);
  s.projects.renameFolder({ category: 'Kết cấu', name: 'Thiết kế KC' });
  s.projects.renameFolder({ category: '', subcategory: 'Chung cư', name: 'Cao tầng', everywhere: true });
  assert.deepStrictEqual(root().folders, { categories: ['Thiết kế KC'], subcategories: ['Cao tầng'] });
  assert.deepStrictEqual([s.board().category, s.board().subcategory], ['Thiết kế KC', 'Cao tầng']);
  s.projects.removeFolder({ kind: 'subcategory', name: 'cao tầng' });
  assert.deepStrictEqual([s.board().category, s.board().subcategory], ['Thiết kế KC', undefined]);
  s.projects.removeFolder({ kind: 'category', name: 'Thiết kế KC' });
  assert.ok(!('category' in s.board()));
  assert.deepStrictEqual(root().folders, { categories: [], subcategories: [] });
});

test('thẻ chỉ có một hạn chót dùng cho cả lịch: bên nào đổi thì bên kia theo', (t) => {
  const s = setup(t, { freeDone: true });
  const now = new Date(), day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const dates = (task) => [task.due, task.project.deadline];
  assert.deepStrictEqual(dates(s.add('a', 0)), [day, day]);
  assert.deepStrictEqual(dates(s.add('b', 0, {}, { deadline: '2027-01-05' })), ['2027-01-05', '2027-01-05']);
  const change = (id, extra = {}, meta = {}) => {
    const previous = s.get(id), next = { ...previous, ...extra, project: { ...previous.project, ...meta } };
    s.projects.taskProject(s.store.load().local, next, previous);
    s.store.load().local.tasks = s.store.load().local.tasks.map((task) => (task.id === id ? next : task));
    return dates(next);
  };
  assert.deepStrictEqual(change('a', {}, { deadline: '2027-03-03' }), ['2027-03-03', '2027-03-03']);
  assert.deepStrictEqual(change('a', { due: '2027-04-04', time: '08:00' }), ['2027-04-04', '2027-04-04']);
  assert.deepStrictEqual(change('a', {}, { deadline: null }), [null, null]);
  assert.strictEqual(s.get('a').time, null);
  // Thẻ cũ có hai ngày khác nhau không bị đổi khi chỉ đánh dấu xong.
  Object.assign(s.get('b'), { due: '2027-01-02' });
  assert.deepStrictEqual(change('b', { done: true }), ['2027-01-02', '2027-01-05']);
});
test('sự kiện gắn dự án: lưu, giữ khi sửa, bỏ được và theo khi chuyển đổi', async (t) => {
  const s = setup(t, { freeDone: true });
  const events = source('src/eventsvc');
  const base = { accountId: 'local', calId: 'local', title: 'Họp công trường', start: '2027-01-05', end: '2027-01-06', allDay: true };
  const made = await events.save({ ...base, projectId: s.id });
  assert.strictEqual(made.projectId, s.id);
  const { projectId, ...without } = made;
  assert.strictEqual((await events.save({ ...without, title: 'Họp' })).projectId, s.id);
  let local = events.convertLocal({ from: 'event', id: made.id });
  const task = local.tasks.find((item) => item.title === 'Họp');
  assert.deepStrictEqual([task.listId, task.due, !!task.project.columnId], [s.id, '2027-01-05', true]);
  local = events.convertLocal({ from: 'task', id: task.id });
  const again = local.events.find((item) => item.title === 'Họp');
  assert.strictEqual(again.projectId, s.id);
  assert.strictEqual((await events.save({ ...again, projectId: '' })).projectId, '');
  assert.strictEqual((await events.save({ ...base, projectId: 'khong-co' })).projectId, '');
});

test('màu dự án giữ khi chỉnh thông tin và không ghi đè màu riêng của công việc', (t) => {
  const s = setup(t, { color: '#DB9941' });
  const task = s.add('a', 0, { color: '#33b679' });
  assert.strictEqual(s.board().color, '#db9941');
  s.save({ name: 'Đổi tên dự án' });
  assert.strictEqual(s.board().color, '#db9941');
  s.save({ color: '#39444d' });
  assert.strictEqual(s.board().color, '#39444d');
  assert.strictEqual(task.color, '#33b679');
  assert.throws(() => s.save({ color: ['#abcdef'] }), /Màu dự án không hợp lệ/);
  assert.strictEqual(s.board().color, '#39444d');
  s.save({ color: null });
  assert.strictEqual(s.board().color, undefined);
  assert.strictEqual(s.get('a').color, '#33b679');
});

test('đánh dấu xong ghi ngày hoàn thành, bỏ đánh dấu thì xoá, thẻ cũ không tự thêm ngày', (t) => {
  const s = setup(t, { freeDone: true });
  const card = s.add('a', 1);
  assert.strictEqual(card.project.doneAt, undefined);
  const save = (previous, change) => {
    const next = { ...previous, ...change };
    s.projects.taskProject(s.store.load().local, next, previous);
    return next;
  };
  const done = save(card, { done: true });
  assert.match(done.project.doneAt, /^\d{4}-\d{2}-\d{2}$/);
  const earlier = { ...done, project: { ...done.project, doneAt: '2026-01-05' } };
  assert.strictEqual(save(earlier, { title: 'đổi tên' }).project.doneAt, '2026-01-05');
  assert.strictEqual(save(earlier, { done: false }).project.doneAt, undefined);
  const { doneAt, ...old } = done.project;
  assert.strictEqual(save({ ...done, project: old }, { title: 'sửa' }).project.doneAt, undefined);
});

test('kéo thẻ vào và ra cột hoàn thành cũng ghi và xoá ngày hoàn thành', (t) => {
  const s = setup(t);
  s.add('a', 1);
  s.projects.moveProjectCard({ id: 'a', columnId: s.board().columns[3].id });
  assert.match(s.get('a').project.doneAt, /^\d{4}-\d{2}-\d{2}$/);
  s.projects.moveProjectCard({ id: 'a', columnId: s.board().columns[1].id });
  assert.strictEqual(s.get('a').project.doneAt, undefined);
});
