const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Nhật ký tự động do Claude ghi: phải đọc được, đúng dạng và mới nhất ở đầu.
test('nhật ký tự động hợp lệ và có mục cho phiên bản hiện tại', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app', 'changelog.js'), 'utf8');
  const entries = vm.runInNewContext(source + '\nappChangelog');
  assert.ok(Array.isArray(entries) && entries.length > 0);
  const { version } = require('../package.json');
  let previous = '9999-12-31';
  for (const entry of entries) {
    assert.deepEqual(Object.keys(entry).sort(), ['date', 'kind', 'text', 'version']);
    assert.match(entry.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Date(entry.date + 'T00:00:00Z').toISOString().slice(0, 10), entry.date);
    assert.ok(entry.date <= previous, 'mới nhất phải ở đầu: ' + entry.date);
    previous = entry.date;
    assert.ok(['feature', 'fix', 'decision', 'issue'].includes(entry.kind), entry.kind);
    assert.match(entry.version, /^(\d+\.\d+\.\d+)?$/);
    assert.ok(entry.text.trim() === entry.text && entry.text.length > 0 && entry.text.length <= 300, entry.text);
  }
  assert.ok(entries.some((entry) => entry.version === version), 'chưa ghi nhật ký cho bản ' + version);
});

test('việc phát triển tự động hợp lệ và chỉ hiện ở mục Công việc của TasknCalendar', () => {
  const read = (name) => fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app', name), 'utf8');
  const context = { S: { local: { appProfiles: [], tasks: [] } }, esc: (value) => String(value).replace(/</g, '&lt;'), shortDay: (day) => day };
  const run = vm.runInNewContext(read('changelog.js') + '\n' + read('app-studio.js') +
    '\n({ backlog: appBacklog, date: appBacklogDate, work: studioWork, preset: taskncalendarPreset })', context);
  assert.match(run.date, /^\d{4}-\d{2}-\d{2}$/);
  for (const entry of run.backlog) {
    assert.deepEqual(Object.keys(entry).sort(), ['state', 'text']);
    assert.ok(['doing', 'testing', 'todo', 'proposal'].includes(entry.state), entry.state);
    assert.ok(entry.text.trim() === entry.text && entry.text.length > 0 && entry.text.length <= 200, entry.text);
  }
  const html = run.work(run.preset);
  for (const label of ['Đang làm, làm dở', 'Đã làm, chờ thử thật', 'Chưa làm', 'Đề xuất chưa duyệt']) assert.ok(html.includes(label), label);
  assert.equal(html.match(/<li>/g).length, run.backlog.length);
  assert.ok(!run.work({ id: 'khac', name: 'Ứng dụng khác' }).includes('Việc phát triển'));
});