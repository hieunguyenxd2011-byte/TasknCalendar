const test = require('node:test');
const assert = require('node:assert');
const Stats = require('../renderer/project-stats');

const today = '2026-12-02';
const board = {
  id: 'p', name: 'Nhà xưởng',
  project: { columns: [{ id: 'todo', name: 'Cần làm', done: false }, { id: 'doing', name: 'Đang làm', done: false }, { id: 'end', name: 'Hoàn thành', done: true }] },
};
const card = (id, columnId, meta = {}, extra = {}) => ({ id, listId: 'p', title: 'Thẻ ' + id, done: columnId === 'end', project: { columnId, ...meta }, ...extra });
const tasks = [
  card('a', 'todo', { deadline: '2026-12-01', assignee: 'An', checklist: [{ done: true }, { done: false }] }),
  card('b', 'doing', { deadline: '2026-12-02', assignee: 'an ', labels: [{ name: 'Móng' }] }, { priority: 'high' }),
  card('c', 'doing', { deadline: '2026-12-09' }),
  card('d', 'todo', { deadline: '2026-12-10', assignee: 'Bình' }),
  card('e', 'end', { deadline: '2026-11-01', assignee: 'Bình' }),
  card('f', 'cot-da-mat'),
  card('g', 'todo', { archived: true, deadline: '2026-01-01' }),
  { id: 'h', listId: 'khac', title: 'Ngoài dự án', done: false },
];
const items = Stats.rows([board], tasks);
const ids = (rows) => rows.map((row) => row.task.id);

test('dòng thẻ bỏ thẻ lưu trữ, thẻ ngoài dự án; thẻ mất cột tính vào cột đầu', () => {
  assert.deepStrictEqual(ids(items), ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.strictEqual(items.at(-1).column.id, 'todo');
});

test('tổng hợp: hạn hôm nay chưa quá hạn, cửa sổ 7 ngày gồm ngày thứ 7, thẻ xong không tính trễ', () => {
  const sum = Stats.summarize(items, today);
  assert.deepStrictEqual(sum, { total: 6, done: 1, open: 5, overdue: 1, soon: 2, noDeadline: 1, checkDone: 1, checkTotal: 2, next: '2026-12-02', percent: 17 });
  assert.strictEqual(Stats.summarize([], today).percent, 0);
  assert.strictEqual(Stats.plusDays('2026-12-28', 7), '2027-01-04');
});

test('theo cột và theo người phụ trách', () => {
  assert.deepStrictEqual(Stats.byColumn(board.project, items).map((column) => column.count), [3, 2, 1]);
  const people = Stats.byAssignee(items, today);
  assert.deepStrictEqual(people.map((p) => [p.name, p.open, p.overdue, p.done]), [['An', 2, 1, 0], ['', 2, 0, 0], ['Bình', 1, 0, 1]]);
});

test('danh sách cần chú ý xếp theo hạn', () => {
  assert.deepStrictEqual(ids(Stats.attention(items, today)), ['a', 'b', 'c']);
});

test('lọc theo trạng thái, cột, người, nhãn, ưu tiên và từ khoá', () => {
  const find = (options) => ids(Stats.filter(items, options, today));
  assert.deepStrictEqual(find({}), ids(items));
  assert.deepStrictEqual(find({ status: 'overdue' }), ['a']);
  assert.deepStrictEqual(find({ status: 'nodate' }), ['f']);
  assert.deepStrictEqual(find({ status: 'done' }), ['e']);
  assert.deepStrictEqual(find({ column: 'doing' }), ['b', 'c']);
  assert.deepStrictEqual(find({ assignee: 'AN' }), ['a', 'b']);
  assert.deepStrictEqual(find({ assignee: '' }), ['c', 'f']);
  assert.deepStrictEqual(find({ label: 'Móng' }), ['b']);
  assert.deepStrictEqual(find({ priority: 'normal', column: 'doing' }), ['c']);
  assert.deepStrictEqual(find({ query: 'móng' }), ['b']);
});

test('sắp xếp: mục chưa đặt giá trị luôn ở cuối', () => {
  assert.deepStrictEqual(ids(Stats.sort(items, 'deadline', 1)), ['e', 'a', 'b', 'c', 'd', 'f']);
  assert.deepStrictEqual(ids(Stats.sort(items, 'deadline', -1)), ['d', 'c', 'b', 'a', 'e', 'f']);
  assert.strictEqual(ids(Stats.sort(items, 'priority', 1))[0], 'b');
  assert.deepStrictEqual(ids(Stats.sort(items, 'column', 1)), ['a', 'd', 'f', 'b', 'c', 'e']);
});

test('phân loại: nhóm không phân biệt hoa thường, chưa phân loại xếp cuối', () => {
  const entry = (id, category) => ({ id, project: { category } });
  const groups = Stats.byCategory([entry('1'), entry('2', 'Thiết kế'), entry('3', 'Thẩm tra'), entry('4', 'thiết kế ')]);
  assert.deepStrictEqual(groups.map((group) => [group.name, group.lists.map((item) => item.id)]),
    [['Thẩm tra', ['3']], ['Thiết kế', ['2', '4']], ['', ['1']]]);
});

test('nhóm con: nằm trong loại, dự án không có loại thì không có nhóm con', () => {
  const entry = (id, category, subcategory) => ({ id, project: { category, subcategory } });
  const subs = Stats.byCategory([entry('1', 'Thiết kế'), entry('2', 'Thiết kế', 'Chung cư'), entry('3', 'Thiết kế', 'chung cư')], Stats.subcategoryOf);
  assert.deepStrictEqual(subs.map((group) => [group.name, group.lists.map((item) => item.id)]), [['Chung cư', ['2', '3']], ['', ['1']]]);
  assert.strictEqual(Stats.subcategoryOf(entry('4', '', 'Lạc')), '');
});

test('nhóm con dùng chung: loại nào cũng chọn được, tên trong loại đang chọn đứng trước', () => {
  const entry = (category, subcategory) => ({ project: { category, subcategory } });
  const lists = [entry('Thiết kế', 'Chung cư'), entry('Thẩm tra', 'Trường học'), entry('Thẩm tra', 'chung cư'), entry('Thiết kế', 'Nhà xưởng')];
  assert.deepStrictEqual(Stats.subcategoryNames(lists, 'Thẩm tra'), ['chung cư', 'Trường học', 'Nhà xưởng']);
  assert.deepStrictEqual(Stats.subcategoryNames(lists, 'Loại mới'), ['Chung cư', 'Nhà xưởng', 'Trường học']);
});

test('tên trên lịch gắn tên dự án, không lặp nhãn gõ tay', () => {
  const name = '2024.14-EMASI QUY NHƠN';
  assert.strictEqual(Stats.captionTitle('Nộp TKCS', name), `[${name}] Nộp TKCS`);
  assert.strictEqual(Stats.captionTitle('[2024.14-EMASI] Nộp TKCS', name), `[${name}] Nộp TKCS`);
  assert.strictEqual(Stats.captionTitle(`[${name}] Nộp TKCS`, name), `[${name}] Nộp TKCS`);
  assert.strictEqual(Stats.captionTitle('[GẤP] Nộp TKCS', name), `[${name}] [GẤP] Nộp TKCS`);
  assert.strictEqual(Stats.captionTitle('[GẤP] Nộp TKCS', ''), '[GẤP] Nộp TKCS');
});

test('phần tiêu đề đứng sau tên dự án bỏ nhãn trùng', () => {
  assert.strictEqual(Stats.plainTitle('[2024.14-EMASI] Nộp TKCS', '2024.14-EMASI QUY NHƠN'), 'Nộp TKCS');
  assert.strictEqual(Stats.plainTitle('[C2] Nộp', '2506-CHUNG CƯ C2'), '[C2] Nộp');
});

test('bảng tiến độ: khoảng đã làm, còn lại, mốc và số ngày', () => {
  const span = (meta, done = false) => Stats.taskSpan({ done, project: meta }, '2026-12-07');
  assert.deepStrictEqual(span({ start: '2026-12-01', deadline: '2026-12-10' }).worked, ['2026-12-01', '2026-12-07']);
  assert.deepStrictEqual(span({ start: '2026-12-01', deadline: '2026-12-10' }).plan, ['2026-12-08', '2026-12-10']);
  assert.deepStrictEqual(span({ start: '2026-11-30', deadline: '2026-12-10', doneAt: '2026-12-02' }, true).worked, ['2026-11-30', '2026-12-02']);
  // Thẻ xong từ trước khi có ngày hoàn thành: tính đến hạn chót, không quá hôm nay.
  assert.deepStrictEqual(span({ start: '2026-12-01', deadline: '2026-12-20' }, true).worked, ['2026-12-01', '2026-12-07']);
  assert.deepStrictEqual([span({ deadline: '2026-12-03' }).milestone, span({ deadline: '2026-12-03' }).worked], ['2026-12-03', null]);
  assert.deepStrictEqual(span({ start: '2026-12-09', deadline: '2026-12-11' }).plan, ['2026-12-09', '2026-12-11']);
  // 06/12/2026 là Chủ nhật.
  const ranges = [['2026-12-04', '2026-12-07'], ['2026-12-07', '2026-12-07']];
  assert.strictEqual(Stats.countDays(Stats.daySegments(ranges, false)), 4);
  assert.deepStrictEqual(Stats.daySegments(ranges, true), [['2026-12-04', '2026-12-05'], ['2026-12-07', '2026-12-07']]);
});
