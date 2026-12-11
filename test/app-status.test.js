// Ứng dụng khác tự cập nhật từ app-status.json. Chỉ dùng thư mục giả.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { cleanFeed } = require('../src/app-feed');
const { createAppProfiles, validProfile } = require('../src/app-profiles');
const { createAppStatus } = require('../src/app-status');

const status = {
  updated: '2026-12-11', version: '2.1.0',
  releases: [{ platform: 'Windows', version: '2.1.0', date: '2026-12-11', notes: 'Thêm xuất PDF' }],
  journal: [{ date: '2026-12-01', kind: 'fix', text: 'Sửa lỗi cũ' }, { date: '2026-12-11', kind: 'feature', version: '2.1.0', text: 'Xuất PDF' }],
  backlog: [{ state: 'todo', text: 'Bản web' }],
};

function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appst-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const data = { local: { taskLists: [], appProfiles: [] } };
  let saves = 0, changes = 0;
  const store = { load: () => data, save: () => { saves++; } };
  const profiles = createAppProfiles(store);
  const reader = createAppStatus({
    store, changed: () => { changes++; }, join: path.join,
    oneDrive: { resolve: async () => dir },
  });
  const { entry } = profiles['app-profile:save']({ name: 'Tính cọc', status: 'development', source: 'OneDrive\\Du an\\Tinh coc' });
  const write = (value) => fs.writeFileSync(path.join(dir, 'app-status.json'), typeof value === 'string' ? value : JSON.stringify(value));
  const app = () => data.local.appProfiles.find((item) => item.id === entry.id);
  return { data, profiles, reader, write, app, entry, counts: () => ({ saves, changes }) };
}

test('tệp trạng thái: bỏ mục sai, xếp nhật ký mới trước, tệp lạ không được nhận', () => {
  const feed = cleanFeed({ ...status, journal: [...status.journal, { date: '2026-13-40', text: 'ngày sai' }, null],
    backlog: [...status.backlog, { state: 'la', text: 'bỏ' }, { state: 'doing', text: 'x'.repeat(999) }] });
  assert.deepEqual(feed.journal.map((item) => item.date), ['2026-12-11', '2026-12-01']);
  assert.equal(feed.backlog.length, 2);
  assert.equal(feed.backlog[1].text.length, 300);
  assert.deepEqual(cleanFeed(feed), feed);
  for (const junk of [null, [], 'abc', {}, { name: 'gói khác' }]) assert.equal(cleanFeed(junk), null);
  const long = cleanFeed({ journal: Array.from({ length: 100 }, () => ({ date: '2026-12-11', text: 'a'.repeat(500) })),
    releases: Array.from({ length: 30 }, (_, i) => ({ platform: 'W', version: String(i), notes: 'b'.repeat(1200) })) });
  assert.ok(JSON.stringify(long).length <= 60000);
});

test('đọc tệp vào hồ sơ, chỉ lưu khi đổi, giữ khi sửa hồ sơ, bỏ khi đổi thư mục', async (t) => {
  const { reader, write, app, profiles, entry, counts } = setup(t);
  assert.equal((await reader.refresh()).states[entry.id], 'missing');
  write('{ hỏng');
  assert.equal((await reader.refresh()).states[entry.id], 'invalid');
  assert.equal(app().feed, undefined);
  write('\uFEFF' + JSON.stringify(status));
  assert.equal((await reader.refresh()).states[entry.id], 'ok');
  assert.equal(app().feed.version, '2.1.0');
  assert.ok(validProfile(app()));
  const before = counts();
  await reader.refresh();
  assert.deepEqual(counts(), before, 'không đổi thì không lưu lại');
  write({ ...status, updated: '2026-12-01', version: '1.0.0' });
  await reader.refresh();
  assert.equal(app().feed.version, '2.1.0', 'bản cũ hơn không ghi đè');
  const base = { id: entry.id, name: 'Tính cọc', status: 'testing', source: 'OneDrive\\Du an\\Tinh coc' };
  profiles['app-profile:save'](base);
  assert.equal(app().feed.version, '2.1.0');
  profiles['app-profile:save']({ ...base, source: 'OneDrive\\Du an\\Khac' });
  assert.equal(app().feed, undefined);
  assert.ok(!validProfile({ ...app(), feed: { updated: '', version: '', releases: [], journal: [], backlog: [] } }));
});

test('tab Ứng dụng hiện nhật ký, việc còn lại và phiên bản đọc được, không cho sửa', () => {
  const source = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app', 'app-studio.js'), 'utf8');
  const context = { S: { local: { appProfiles: [], tasks: [] } }, esc: String, shortDay: String, window: { api: { platform: 'win32' } } };
  const run = vm.runInNewContext(source + '\n({ work: studioWork, journal: studioJournalOf, platforms: studioPlatforms, versions: studioVersions, line: studioStatusLine })', context);
  const app = { id: 'a', name: 'Tính cọc', releases: [], journal: [{ id: 'n', date: '2026-12-05', kind: 'note', text: 'tay' }], source: 'D:\\x', feed: cleanFeed(status) };
  assert.ok(run.work(app).includes('Bản web'));
  assert.deepEqual(Array.from(run.journal(app), (item) => item.text), ['Xuất PDF', 'tay', 'Sửa lỗi cũ']);
  const groups = run.platforms(app);
  assert.equal(groups[0].released.version, '2.1.0');
  assert.ok(!run.versions(app, groups).includes('data-id="auto-0"'));
  assert.ok(run.line(app).includes('Tự cập nhật từ app-status.json'));
  assert.ok(run.line({ ...app, feed: undefined }).includes('Chưa có app-status.json'));
});
