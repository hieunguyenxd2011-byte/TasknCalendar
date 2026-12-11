const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { state, profile, restart, source, event } = require('./helpers');

test('hai máy đồng bộ qua thư mục: thêm, sửa, xoá lan sang nhau', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-folder-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const first = profile(t).dir;
  const second = profile(t).dir;
  // Mở ứng dụng với dữ liệu của một máy.
  const open = (dir) => {
    state.userData = dir;
    restart();
    const store = source('src/store');
    const sync = source('src/local-sync').createLocalSync(store, () => {});
    return { store, sync };
  };
  const ids = (store) => store.load().local.events.map((item) => item.id).sort();

  let a = open(first);
  a.store.load().local.events.push(event('a'));
  a.store.save();
  const { entry: app } = source('src/app-profiles').createAppProfiles(a.store)['app-profile:save']({ name: 'Ứng dụng thử', status: 'development' });
  assert.strictEqual((await a.sync.connect(folder)).message, '');
  let b = open(second);
  b.store.load().local.events.push(event('b'));
  b.store.save();
  assert.strictEqual((await b.sync.connect(folder)).message, '');
  assert.deepStrictEqual(ids(b.store), ['a', 'b']);
  assert.deepStrictEqual(b.store.load().local.appProfiles, [app]);
  const oldFormat = JSON.parse(fs.readFileSync(path.join(folder, 'TasknCalendar-Sync', a.store.load().localSync.device + '.json'), 'utf8'));
  assert.ok(!oldFormat.records.some((row) => row.collection === 'appProfiles'));
  assert.equal(oldFormat.appProfiles[0].id, app.id);

  const local = b.store.load().local;
  local.events = local.events.filter((item) => item.id !== 'a').map((item) => ({ ...item, title: 'Đã sửa' }));
  b.store.save();
  await b.sync.run();
  a = open(first);
  assert.strictEqual((await a.sync.run()).message, '');
  assert.deepStrictEqual(ids(a.store), ['b']);
  assert.strictEqual(a.store.load().local.events[0].title, 'Đã sửa');
});
