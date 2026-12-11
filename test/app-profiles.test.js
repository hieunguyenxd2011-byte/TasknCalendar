const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, createDevice } = require('./sync-helpers');
const backup = require('../src/backup');

const profileInput = { name: 'Ứng dụng thử', status: 'development', repository: 'https://example.test/source' };
const release = (appId, platform, version) => ({ appId, platform, version, status: 'released', date: '2026-12-11' });

test('mỗi nền tảng có phiên bản riêng, sửa hồ sơ giữ lịch sử và xoá hồ sơ giữ dự án', async () => {
  const device = createDevice(await createServer());
  const project = await device.call('project:save', { name: 'Dự án thử' });
  const { entry: app } = await device.call('app-profile:save', { ...profileInput, projectId: project.id });
  await device.call('app-release:save', release(app.id, 'Windows', '1.0'));
  await device.call('app-release:save', release(app.id, 'iPad', '1.0'));
  await assert.rejects(device.call('app-release:save', release(app.id, 'WINDOWS', '1.0')), /đã có phiên bản/);
  await assert.rejects(device.call('app-release:save', { ...release(app.id, 'Web', '2.0'), date: '2026-02-31' }), /không hợp lệ/);
  const { entry: edited } = await device.call('app-profile:save', { ...app, nextStep: 'Kiểm thử' });
  assert.deepEqual(edited.releases.map((item) => item.platform), ['iPad', 'Windows']);
  const local = await device.local();
  const exported = backup.read(JSON.stringify(local));
  assert.deepEqual(exported.appProfiles, local.appProfiles);
  delete exported.appProfiles;
  assert.deepEqual(backup.replace(local, exported).local.appProfiles, local.appProfiles);
  assert.deepEqual(backup.replace(local, { ...exported, appProfiles: [] }).local.appProfiles, []);
  await device.call('app-profile:delete', { id: app.id });
  assert.ok((await device.local()).taskLists.some((list) => list.id === project.id));
  await device.call('history:undo');
  assert.deepEqual((await device.local()).appProfiles, [edited]);
});

test('hồ sơ đồng bộ giữa các thiết bị mới, máy cũ vẫn nhận lịch và công việc', async () => {
  const server = await createServer();
  const a = createDevice(server), b = createDevice(server);
  await a.join();
  await b.join();
  const source = 'OneDrive\\CLAUDEnCODEX\\WDLOADING';
  const { entry: app } = await a.call('app-profile:save', { ...profileInput, source });
  assert.equal(app.source, '');
  assert.equal(app.oneDriveSource, source);
  await a.call('app-release:save', release(app.id, 'Windows', '1.1'));
  await a.call('task:save', { accountId: 'local', listId: 'local', title: 'Việc trên lịch' });
  await a.sync();
  await b.sync();
  assert.deepEqual((await b.local()).appProfiles, (await a.local()).appProfiles);
  assert.equal((await b.local()).appProfiles[0].oneDriveSource, source);
  const legacy = await server.pair('Máy phiên bản cũ');
  const pull = (include) => server.api('/api/sync', { method: 'POST', token: legacy.token,
    body: { since: 0, changes: [], ...(include ? { appProfiles: true } : {}) } });
  const old = await pull(false), upgraded = await pull(true);
  assert.ok(old.body.records.some((row) => row.collection === 'tasks'));
  assert.ok(!old.body.records.some((row) => row.collection === 'appProfiles'));
  assert.ok(upgraded.body.records.some((row) => row.collection === 'appProfiles'));
  assert.equal(old.body.cursor, upgraded.body.cursor);
  await b.call('app-profile:delete', { id: app.id });
  await b.sync();
  await a.sync();
  assert.deepEqual((await a.local()).appProfiles, []);
});

test('nhật ký: thêm, sửa, lọc lỗi, giữ khi sửa hồ sơ hay ghi phiên bản, hoàn tác và đồng bộ sang máy khác', async () => {
  const server = await createServer();
  const a = createDevice(server), b = createDevice(server);
  await a.join();
  await b.join();
  const { entry: app } = await a.call('app-profile:save', profileInput);
  const note = (extra) => ({ appId: app.id, kind: 'decision', date: '2026-12-11', text: 'Dùng OneDrive cho mã nguồn', ...extra });
  const { entry: first } = await a.call('app-journal:save', note());
  assert.deepEqual(first.journal.map((item) => [item.kind, item.date, item.text]), [['decision', '2026-12-11', 'Dùng OneDrive cho mã nguồn']]);
  await assert.rejects(a.call('app-journal:save', note({ text: '  ' })), /ngày và nội dung/);
  await assert.rejects(a.call('app-journal:save', note({ date: '2026-02-30' })), /không hợp lệ/);
  await assert.rejects(a.call('app-journal:save', note({ kind: 'spam' })), /Loại ghi chú/);
  await assert.rejects(a.call('app-journal:save', note({ text: 'x'.repeat(2001) })), /tối đa 2000/);
  const id = first.journal[0].id;
  const { entry: edited } = await a.call('app-journal:save', note({ id, kind: 'issue', text: 'Đổi sang vướng mắc' }));
  assert.deepEqual(edited.journal.map((item) => [item.id, item.kind, item.text]), [[id, 'issue', 'Đổi sang vướng mắc']]);
  await assert.rejects(a.call('app-journal:save', note({ id: 'khong-co' })), /đã bị xoá/);
  // Sửa hồ sơ và ghi phiên bản không làm mất nhật ký.
  const { entry: renamed } = await a.call('app-profile:save', { ...edited, nextStep: 'Phát hành' });
  assert.equal(renamed.journal.length, 1);
  const { entry: released } = await a.call('app-release:save', release(app.id, 'Windows', '2.0'));
  assert.equal(released.journal.length, 1);
  await a.call('app-journal:save', note({ date: '2026-12-12', kind: 'idea', text: 'Thêm thống kê' }));
  await a.sync();
  await b.sync();
  assert.deepEqual((await b.local()).appProfiles[0].journal, (await a.local()).appProfiles[0].journal);
  await b.call('app-journal:delete', { appId: app.id, id });
  assert.deepEqual((await b.local()).appProfiles[0].journal.map((item) => item.kind), ['idea']);
  await b.call('history:undo');
  assert.equal((await b.local()).appProfiles[0].journal.length, 2);
});

test('hồ sơ có nhật ký hỏng bị từ chối, hồ sơ cũ không có nhật ký vẫn hợp lệ', () => {
  const { validProfile } = require('../src/app-profiles');
  const base = { id: 'a', name: 'Ứng dụng', status: 'development', projectId: null, description: '', nextStep: '', blocker: '', source: '',
    repository: '', live: '', download: '', handover: '', admin: '', releases: [] };
  const good = { id: 'n1', date: '2026-12-11', kind: 'note', text: 'Ghi chú' };
  assert.equal(validProfile(base), true);
  assert.equal(validProfile({ ...base, journal: [good] }), true);
  assert.equal(validProfile({ ...base, journal: [good, { ...good }] }), false);
  assert.equal(validProfile({ ...base, journal: [{ ...good, extra: 1 }] }), false);
  assert.equal(validProfile({ ...base, journal: [{ ...good, text: ' Ghi chú' }] }), false);
  assert.equal(validProfile({ ...base, journal: 'x' }), false);
  assert.equal(validProfile({ ...base, journal: Array.from({ length: 201 }, (_, i) => ({ ...good, id: 'n' + i })) }), false);
});