const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MINUTE = 60000;
const pad = (n) => String(n).padStart(2, '0');

function load(state) {
  const context = vm.createContext({
    S: state, MINUTE, localStorage: { getItem: () => null }, ProjectStats: require('../renderer/project-stats'),
    parseYmd: (text) => { const [y, m, d] = text.split('-').map(Number); return new Date(y, m - 1, d); },
    taskDate: (day, time) => new Date(`${day}T${time}:00`),
    taskDuration: (task) => task.durationMinutes || 30,
    addDays: (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n),
    taskKey: (task) => task.id,
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app', 'mascot-overdue.js'), 'utf8'), context);
  return context;
}

test('việc quá hạn: tính theo hết thời lượng hoặc hết ngày, lâu nhất trước, bỏ việc đã xong và lịch ẩn', () => {
  const now = +new Date(2026, 11, 5, 12, 0);
  const day = (n) => `2026-12-${pad(n)}`;
  const task = (id, due, extra = {}) => ({ id, due, done: false, ...extra });
  const app = load({
    settings: { hiddenCals: ['local|an'] },
    local: { taskLists: [], tasks: [
      task('gio', day(5), { time: '11:00' }), // kết thúc 11:30
      task('dang-lam', day(5), { time: '11:45' }), // kết thúc 12:15
      task('hom-nay', day(5)),
      task('hom-qua', day(4)),
      task('xong', day(1), { done: true }),
      task('luu-tru', day(1), { project: { archived: true } }),
      task('an', day(1), { calendarKey: 'local|an' }),
      task('khong-han', undefined),
    ] },
    rTasks: [task('xa', day(1), { time: '08:00' })],
  });
  assert.deepStrictEqual(Array.from(app.overdueTasks(now), (entry) => entry.key), ['xa', 'hom-qua', 'gio']);
  assert.strictEqual(app.lateText(now - 5 * MINUTE, now), 'Quá hạn 5 phút');
  assert.strictEqual(app.lateText(now - 150 * MINUTE, now), 'Quá hạn 2 giờ');
  assert.strictEqual(app.lateText(now - 3 * 1440 * MINUTE, now), 'Quá hạn 3 ngày');
});

test('Cala tính việc con quá hạn theo hạn chót hoặc buổi cuối và đếm một lần', () => {
  const now = +new Date(2026, 11, 11, 12);
  const group = [
    { id: 'old', text: 'Việc cả ngày', date: '2026-12-08' },
    { id: 'multi', text: 'Hai buổi đã qua', sessions: [
      { id: 'a', day: '2026-12-09', time: '10:00' }, { id: 'b', day: '2026-12-11', time: '09:00', endTime: '11:00' }] },
    { id: 'future', text: 'Còn một buổi', sessions: [
      { id: 'a', day: '2026-12-09', time: '10:00' }, { id: 'b', day: '2026-12-12', time: '09:00' }] },
    { id: 'explicit', text: 'Hạn chót trước lịch', date: '2026-12-10', sessions: [{ id: 'c', day: '2026-12-12', time: '09:00' }] },
    { id: 'today', text: 'Hạn hôm nay', date: '2026-12-11', sessions: [{ id: 'd', day: '2026-12-08', time: '10:00' }] },
    { id: 'done', text: 'Đã xong', date: '2026-12-01', done: true },
    { id: 'blank', text: 'Chưa có lịch' }
  ];
  const task = (id, extra = {}) => ({
    id, listId: 'project', due: '2026-12-20', project: { checklists: [{ id: 'group', items: group }] }, ...extra
  });
  const app = load({ settings: { hiddenCals: ['local|hidden'] }, local: {
    taskLists: [{ id: 'project', project: {} }, { id: 'archived', project: { archived: true } }],
    tasks: [task('parent'), task('hidden', { calendarKey: 'local|hidden' }), task('archived', { listId: 'archived' })]
  }, rTasks: [] });
  assert.deepStrictEqual(Array.from(app.overdueTasks(now), ({ key, ref, end }) => [key, ref.id, end]), [
    ['parent', 'old', +new Date(2026, 11, 9)],
    ['parent', 'explicit', +new Date(2026, 11, 11)],
    ['parent', 'multi', +new Date(2026, 11, 11, 11)]
  ]);
});

