const test = require('node:test');
const assert = require('node:assert');
const { profile, source } = require('./helpers');
const Stats = require('../renderer/project-stats');

function setup(t) {
  profile(t);
  const store = source('src/store'), projects = source('src/projectsvc');
  const { id } = projects.saveProject({ name: 'Bảng' });
  const column = store.load().local.taskLists.find((list) => list.id === id).project.columns[0].id;
  // Lưu thẻ như khi người dùng bấm Lưu: dữ liệu đi qua taskProject.
  const card = (meta, extra = {}) => {
    const task = { id: 'c', accountId: 'local', listId: id, title: 'Thẻ', done: false, ...extra, project: { columnId: column, ...meta } };
    projects.taskProject(store.load().local, task);
    return task;
  };
  return { projects, store, card };
}
const withoutIds = (items) => items.map(({ id, ...item }) => item);
const entry = (title, ...items) => ({ title, items: items.map((text) => (typeof text === 'string' ? { text, done: false } : text)) });

test('thẻ có nhiều danh sách việc, mỗi danh sách có mã, tên và các mục riêng', (t) => {
  const { card } = setup(t);
  const { checklists } = card({ checklists: [entry('Giai đoạn 1', 'a', { text: 'b', done: true }), entry('Việc cần làm', 'c')] }).project;
  assert.deepStrictEqual(checklists.map((c) => [c.title, c.items.map((i) => [i.text, i.done])]),
    [['Giai đoạn 1', [['a', false], ['b', true]]], ['Việc cần làm', [['c', false]]]]);
  assert.strictEqual(new Set(checklists.map((c) => c.id)).size, 2);
  assert.ok(checklists.every((c) => typeof c.id === 'string' && c.id));
});

test('tên trống thành "Việc cần làm", mục trống bị bỏ, danh sách rỗng vẫn giữ', (t) => {
  const { card } = setup(t);
  const { checklists } = card({ checklists: [{ title: '   ', items: [{ text: '  ' }, { text: ' x ', done: 1 }] }, { title: 'Rỗng', items: [] }, { title: 'Sai', items: 5 }] }).project;
  assert.deepStrictEqual(checklists.map((c) => [c.title, withoutIds(c.items)]), [['Việc cần làm', [{ text: 'x', done: true }]], ['Rỗng', []], ['Sai', []]]);
});

test('mã danh sách giữ nguyên khi lưu lại, mã trùng hoặc sai được cấp mã mới', (t) => {
  const { card } = setup(t);
  const first = card({ checklists: [entry('A', 'x'), entry('B', 'y')] }).project.checklists;
  const again = card({ checklists: first }).project.checklists;
  assert.deepStrictEqual(again.map((c) => c.id), first.map((c) => c.id));
  const dup = card({ checklists: [{ ...first[0] }, { ...first[0], title: 'Bản sao' }, { id: 'có dấu cách', title: 'C', items: [] }] }).project.checklists;
  assert.strictEqual(new Set(dup.map((c) => c.id)).size, 3);
  assert.strictEqual(dup[0].id, first[0].id);
});

test('giới hạn 12 danh sách, mỗi danh sách 250 mục, tên 100 ký tự, mục 300 ký tự', (t) => {
  const { card } = setup(t);
  const many = Array.from({ length: 15 }, (_, i) => entry('L' + i));
  assert.strictEqual(card({ checklists: many }).project.checklists.length, 12);
  const big = card({ checklists: [entry('x'.repeat(150), ...Array.from({ length: 300 }, (_, i) => 'm' + i))] }).project.checklists[0];
  assert.strictEqual(big.title.length, 100);
  assert.strictEqual(big.items.length, 250);
  assert.strictEqual(card({ checklists: [entry('A', 'y'.repeat(400))] }).project.checklists[0].items[0].text.length, 300);
});

test('thẻ cũ có danh sách phẳng được chuyển thành một danh sách "Việc cần làm", khoá cũ bị bỏ', (t) => {
  const { card } = setup(t);
  const project = card({ checklist: [{ text: 'a', done: true }, { text: 'b', done: false }] }).project;
  assert.ok(!('checklist' in project));
  assert.deepStrictEqual(project.checklists.map((c) => [c.title, withoutIds(c.items)]), [['Việc cần làm', [{ text: 'a', done: true }, { text: 'b', done: false }]]]);
  assert.deepStrictEqual(card({ checklist: [] }).project.checklists, []);
});

test('khi có cả hai kiểu thì danh sách mới thắng', (t) => {
  const { card } = setup(t);
  const project = card({ checklist: [{ text: 'cũ' }], checklists: [entry('Mới', 'n')] }).project;
  assert.deepStrictEqual(project.checklists.map((c) => c.title), ['Mới']);
  assert.ok(!('checklist' in project));
});

test('sửa thẻ ở nơi khác không làm mất danh sách việc', (t) => {
  const { card, projects, store } = setup(t);
  const saved = card({ checklists: [entry('A', 'x')] });
  store.load().local.tasks.push(saved);
  const edited = { ...saved, title: 'Đổi tên', project: { ...saved.project, assignee: 'An' } };
  projects.taskProject(store.load().local, edited, saved);
  assert.deepStrictEqual(edited.project.checklists, saved.project.checklists);
});

test('số liệu: thẻ mới, thẻ cũ và thẻ không có danh sách', () => {
  const fresh = { project: { checklists: [entry('A', { text: 'a', done: true }, 'b'), entry('B', { text: 'c', done: true }), entry('Rỗng')] } };
  const legacy = { project: { checklist: [{ text: 'x', done: true }, { text: 'y' }, { text: 'z' }] } };
  assert.deepStrictEqual(Stats.checks(fresh), { done: 2, total: 3 });
  assert.deepStrictEqual(Stats.checks(legacy), { done: 1, total: 3 });
  assert.deepStrictEqual(Stats.checks({ project: {} }), { done: 0, total: 0 });
  assert.deepStrictEqual(Stats.checks({}), { done: 0, total: 0 });
  assert.deepStrictEqual(Stats.checklists(legacy).map((c) => [c.id, c.title, c.items.length]), [['legacy', 'Việc cần làm', 3]]);
  assert.deepStrictEqual(Stats.checklists({ project: { checklists: [null, {}] } }).map((c) => [c.title, c.items]), [['Việc cần làm', []], ['Việc cần làm', []]]);
});

test('tổng quan và sắp xếp theo tiến độ tính trên mọi danh sách', () => {
  const list = { id: 'p', project: { columns: [{ id: 'c', name: 'C' }] } };
  const task = (id, project) => ({ id, listId: 'p', title: id, done: false, project: { columnId: 'c', ...project } });
  const tasks = [
    task('nhieu', { checklists: [entry('A', { text: '1', done: true }, '2'), entry('B', { text: '3', done: true })] }),
    task('cu', { checklist: [{ text: 'x', done: true }, { text: 'y' }] }),
    task('khong', {}),
  ];
  const rows = Stats.rows([list], tasks);
  const sum = Stats.summarize(rows, '2026-12-01');
  assert.deepStrictEqual([sum.checkDone, sum.checkTotal], [3, 5]);
  assert.deepStrictEqual(Stats.sort(rows, 'progress', 1).map((row) => row.task.id), ['cu', 'nhieu', 'khong']);
  assert.deepStrictEqual(Stats.sort(rows, 'progress', -1).map((row) => row.task.id), ['nhieu', 'cu', 'khong']);
});

test('mỗi mục giữ ngày riêng; ngày sai bị bỏ, mục không có ngày không thêm khoá', (t) => {
  const { card } = setup(t);
  const { checklists } = card({ checklists: [entry('A', { text: 'x', date: '2026-12-18' }, { text: 'y', date: '18/12' }, 'z')] }).project;
  assert.deepStrictEqual(withoutIds(checklists[0].items), [{ text: 'x', done: false, date: '2026-12-18' }, { text: 'y', done: false }, { text: 'z', done: false }]);
});

test('mục việc giữ ngày bắt đầu; ngày đánh dấu xong chỉ giữ khi mục đã xong', (t) => {
  const { card } = setup(t);
  const { checklists } = card({ checklists: [entry('A',
    { text: 'x', done: true, start: '2026-12-01', date: '2026-12-09', doneAt: '2026-12-05' },
    { text: 'y', done: false, start: '2026-12-02', doneAt: '2026-12-05' })] }).project;
  assert.deepStrictEqual(withoutIds(checklists[0].items), [
    { text: 'x', done: true, start: '2026-12-01', date: '2026-12-09', doneAt: '2026-12-05' },
    { text: 'y', done: false, start: '2026-12-02' }]);
});

test('đánh dấu từ lịch dùng đúng mục sau khi đổi thứ tự và cập nhật cả việc cha', (t) => {
  const { card, projects, store } = setup(t);
  const parent = card({ checklists: [entry('Có lịch', { text: 'Bản nháp', start: '2026-12-08', time: '09:00', endTime: '10:15' }), entry('Chưa có ngày', 'Gửi duyệt')] });
  store.load().local.tasks.push(parent);
  const [a, b] = Stats.checklists(parent);
  const first = projects.setChecklistDone({ taskId: parent.id, ref: Stats.checklistRef(a, a.items[0], 0), done: true });
  assert.strictEqual(first.done, false);
  assert.strictEqual(first.project.checklists[0].items[0].endTime, '10:15');
  const oldRef = Stats.checklistRef(b, b.items[0], 0);
  first.project.checklists[1].items.unshift({ id: 'first', text: 'Mục đã xong', done: true });
  const done = projects.setChecklistDone({ taskId: parent.id, ref: oldRef, done: true });
  assert.strictEqual(done.done, true);
  assert.match(done.project.doneAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(done.project.checklists[1].items[1].id, oldRef.id);
  assert.strictEqual(done.project.checklists[1].items[1].doneAt, done.project.doneAt);
  assert.strictEqual(store.load().local.taskLists.find((list) => list.id === done.listId).project.columns.find((col) => col.id === done.project.columnId).done, true);
  const reopened = projects.setChecklistDone({ taskId: parent.id, ref: oldRef, done: false });
  assert.strictEqual(reopened.done, false);
  assert.ok(!reopened.project.doneAt);
  assert.ok(!reopened.project.checklists[1].items[1].doneAt);
});

test('mục cũ có thể đánh dấu bằng tham chiếu cũ, mục vừa sửa hoặc đã dời bị từ chối', (t) => {
  const { card, projects, store } = setup(t);
  const parent = card({});
  parent.project.checklist = [{ text: 'Cũ', done: false, date: '2026-12-09' }];
  delete parent.project.checklists;
  store.load().local.tasks.push(parent);
  const [entry] = Stats.checklists(parent), ref = Stats.checklistRef(entry, entry.items[0], 0);
  parent.project.checklist.unshift({ text: 'Mới', done: false });
  assert.throws(() => projects.setChecklistDone({ taskId: parent.id, ref, done: true }), /đã thay đổi/);
  parent.project.checklist.shift();
  const saved = projects.setChecklistDone({ taskId: parent.id, ref, done: true });
  assert.ok(saved.project.checklists[0].items[0].id);
  assert.strictEqual(saved.done, true);
});

test('lịch phân biệt việc con cả ngày, có giờ, chưa có ngày và tuỳ chọn của thẻ cha', () => {
  assert.deepStrictEqual(Stats.checklistSchedule({ start: '2026-12-13', date: '2026-12-11' }), { first: '2026-12-11', last: '2026-12-13' });
  assert.deepStrictEqual(Stats.checklistSchedule({ start: '2026-12-11', date: '2026-12-13', time: '08:00', endTime: '09:00' }),
    { first: '2026-12-11', last: '2026-12-11', time: '08:00', endTime: '09:00' });
  assert.strictEqual(Stats.checklistSchedule({ text: 'Chưa có lịch' }), null);
  const task = { due: '2026-12-09', project: { checklists: [entry('A', 'x')] } };
  assert.strictEqual(Stats.showParentOnCalendar(task), false);
  assert.strictEqual(Stats.showParentOnCalendar({ ...task, time: '08:00' }), true);
  assert.strictEqual(Stats.showParentOnCalendar({ ...task, project: { ...task.project, showOnCalendar: true } }), true);
});

test('dời việc con giữ độ dài khoảng ngày, trạng thái và lịch riêng của việc cha', (t) => {
  const { card, projects, store } = setup(t);
  const parent = card({ start: '2026-12-09', deadline: '2026-12-12', showOnCalendar: true, checklists: [
    entry('A', { text: 'Mục cần dời', done: true, start: '2026-12-09', date: '2026-12-10', time: '09:00', endTime: '10:30', doneAt: '2026-12-08' }),
    entry('B', 'Chưa có lịch')
  ] });
  store.load().local.tasks.push(parent);
  const [list] = Stats.checklists(parent), [item] = list.items;
  const ref = Stats.checklistRef(list, item, 0), before = Stats.checklistSchedule(item);
  const timed = projects.setChecklistSchedule({ taskId: parent.id, ref, before, shiftDays: 2, time: '11:00', endTime: '12:30' });
  const moved = timed.project.checklists[0].items[0];
  assert.deepStrictEqual(moved, { ...item, start: '2026-12-11', date: '2026-12-12', time: '11:00', endTime: '12:30' });
  assert.deepStrictEqual(Stats.parentAllDayRange(timed), { first: '2026-12-09', last: '2026-12-12', days: 4 });
  assert.strictEqual(timed.done, false);
  assert.throws(() => projects.setChecklistSchedule({ taskId: parent.id, ref, before, shiftDays: 1 }), /đã thay đổi/);
  assert.throws(() => projects.setChecklistSchedule({ taskId: parent.id, ref, before: Stats.checklistSchedule(moved), shiftDays: 0, time: '11:00', endTime: '10:00' }), /không hợp lệ/);
  const allDay = projects.setChecklistSchedule({ taskId: parent.id, ref, before: Stats.checklistSchedule(moved), shiftDays: 0, time: null, endTime: null });
  assert.deepStrictEqual(Stats.checklistSchedule(allDay.project.checklists[0].items[0]), { first: '2026-12-11', last: '2026-12-12' });
});

test('kéo mép việc con cả ngày chỉ đổi một đầu và không làm thay đổi lịch cha', (t) => {
  const { card, projects, store } = setup(t);
  const task = card({ start: '2026-12-09', deadline: '2026-12-15', showOnCalendar: true, checklists: [
    entry('A', { text: 'Mục cả ngày', date: '2026-12-12', done: true, doneAt: '2026-12-10' })
  ] });
  store.load().local.tasks.push(task);
  const [list] = Stats.checklists(task), [item] = list.items, ref = Stats.checklistRef(list, item, 0);
  const resize = (before, edge, day) => projects.setChecklistSchedule({ taskId: task.id, ref, before, dateEdge: { edge, day } });
  const initial = Stats.checklistSchedule(item);
  const first = resize(initial, 'left', '2026-12-11');
  const updated = first.project.checklists[0].items[0];
  assert.deepStrictEqual([updated.start, updated.date, updated.doneAt], ['2026-12-11', '2026-12-12', '2026-12-10']);
  assert.throws(() => resize(initial, 'right', '2026-12-13'), /đã thay đổi/);
  const second = resize(Stats.checklistSchedule(updated), 'right', '2026-12-15');
  assert.deepStrictEqual(Stats.checklistSchedule(second.project.checklists[0].items[0]), { first: '2026-12-11', last: '2026-12-15' });
  assert.deepStrictEqual(Stats.parentAllDayRange(second), { first: '2026-12-09', last: '2026-12-15', days: 7 });
  assert.deepStrictEqual(Stats.resizeChecklistRange(initial, 'left', '2026-12-14'), { first: '2026-12-12', last: '2026-12-12' });
  assert.strictEqual(Stats.resizeChecklistRange(initial, 'right', '2026-02-30'), null);
  assert.strictEqual(Stats.resizeChecklistRange({ ...initial, time: '09:00' }, 'right', '2026-12-13'), null);
});

test('nhiều buổi cùng một việc con, giữ dữ liệu cũ và đổi từng buổi độc lập', (t) => {
  const { card, projects, store } = setup(t);
  const parent = card({ checklists: [entry('A', { text: 'Soạn', done: true, start: '2026-12-09', date: '2026-12-12',
    time: '09:00', endTime: '10:30', doneAt: '2026-12-09' })] });
  store.load().local.tasks.push(parent);
  const [list] = Stats.checklists(parent), [item] = list.items, ref = Stats.checklistRef(list, item, 0);
  const added = projects.setChecklistSession({ taskId: parent.id, ref, value: { day: '2026-12-11', time: '14:00', endTime: '16:00' } });
  let current = added.project.checklists[0].items[0];
  assert.deepStrictEqual([current.start, current.date, current.doneAt], ['2026-12-09', '2026-12-12', '2026-12-09']);
  const [first, second] = Stats.checklistSlots(current);
  assert.deepStrictEqual([first.first, first.time, second.first, second.time], ['2026-12-09', '09:00', '2026-12-11', '14:00']);
  assert.notStrictEqual(first.sessionId, second.sessionId);
  assert.deepStrictEqual(Stats.checks(added), { total: 1, done: 1 });
  const moved = projects.setChecklistSchedule({ taskId: parent.id, ref, sessionId: second.sessionId, before: second,
    shiftDays: 2, time: '15:00', endTime: '17:00' });
  const [unchanged, changed] = Stats.checklistSlots(moved.project.checklists[0].items[0]);
  assert.deepStrictEqual(unchanged, first);
  assert.deepStrictEqual([changed.first, changed.time, changed.endTime], ['2026-12-13', '15:00', '17:00']);
  assert.throws(() => projects.setChecklistSession({ taskId: parent.id, ref, sessionId: second.sessionId, before: second, remove: true }), /đã thay đổi/);
  const copied = projects.setChecklistSchedule({ taskId: parent.id, ref, sessionId: first.sessionId, before: first,
    shiftDays: 1, time: '13:30', endTime: '15:00', copy: true });
  const [original, clone] = copied.project.checklists[0].items;
  assert.strictEqual(original.done, true);
  assert.strictEqual(original.sessions.length, 2);
  assert.notStrictEqual(clone.id, original.id);
  assert.deepStrictEqual(Stats.checklistSlots(clone), [{ first: '2026-12-10', last: '2026-12-10', time: '13:30', endTime: '15:00' }]);
  assert.strictEqual(clone.done, false);
  assert.strictEqual(copied.done, false);
  const edited = projects.setChecklistSession({ taskId: parent.id, ref, sessionId: first.sessionId, before: first,
    value: { day: '2026-12-08', time: '08:30' } });
  const editedSlot = Stats.checklistSlots(edited.project.checklists[0].items[0])[0];
  assert.deepStrictEqual([editedSlot.sessionId, editedSlot.first, editedSlot.time], [first.sessionId, '2026-12-08', '08:30']);
  projects.setChecklistSession({ taskId: parent.id, ref, sessionId: first.sessionId, before: editedSlot, remove: true });
  const last = projects.setChecklistSession({ taskId: parent.id, ref, sessionId: changed.sessionId, before: changed, remove: true });
  assert.deepStrictEqual(Stats.checklistSlots(last.project.checklists[0].items[0]), []);
});

test('sao chép việc con cả ngày giữ đúng số ngày và không sao chép ngày hoàn thành', (t) => {
  const { card, projects, store } = setup(t);
  const parent = card({ checklists: [entry('A', { text: 'Thi công', done: true, doneAt: '2026-12-08', start: '2026-12-09', date: '2026-12-11' })] });
  store.load().local.tasks.push(parent);
  const [list] = Stats.checklists(parent), [item] = list.items;
  const copied = projects.setChecklistSchedule({ taskId: parent.id, ref: Stats.checklistRef(list, item, 0),
    before: Stats.checklistSchedule(item), shiftDays: 4, copy: true });
  const clone = copied.project.checklists[0].items[1];
  assert.deepStrictEqual(Stats.checklistSlots(clone), [{ first: '2026-12-13', last: '2026-12-15' }]);
  assert.strictEqual(clone.done, false);
  assert.ok(!clone.doneAt);
});

