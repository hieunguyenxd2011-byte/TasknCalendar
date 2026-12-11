const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { profile, source, state } = require('./helpers');
const { bundle, build } = require('../web/build');

const { code, ids } = bundle();
const plain = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));

function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  const storage = {
    values, broken: false,
    get: async (key) => values.get(key) ?? null,
    write: async (entries) => {
      if (storage.broken) throw new Error('đầy bộ nhớ');
      for (const [key, value] of Object.entries(entries)) if (value === null) values.delete(key); else values.set(key, value);
    },
  };
  return storage;
}

// Mỗi lần gọi giống một lần mở trang: mã được nạp mới, dùng lại kho đã cho.
function open(storage = memory(), platform = {}, defaults) {
  const context = vm.createContext({ crypto: webcrypto, structuredClone, URL });
  vm.runInContext(code, context);
  const backend = context.TncWeb.createBackend({ storage, platform, version: '0.0.0', defaults });
  const call = async (channel, ...args) => plain(await backend.invoke(channel, ...args));
  return { backend, call, storage, local: async () => (await call('state:get')).local };
}

const event = (extra = {}) => ({ accountId: 'local', calId: 'local', title: 'Họp', start: '2026-12-07T02:00:00.000Z', end: '2026-12-07T03:00:00.000Z', ...extra });
const task = (extra = {}) => ({ accountId: 'local', listId: 'local', title: 'Việc', due: '2026-12-08', time: '09:00', done: false, ...extra });

test('gói web không kéo theo mô-đun chỉ có trên Windows', () => {
  for (const name of ['app-main.js', 'src/store.js', 'src/providers.js', 'src/auth.js', 'src/tray.js', 'src/shortcut-icons.js', 'src/local-sync.js']) {
    assert.ok(!ids.includes(name), name);
  }
  assert.ok(ids.includes('src/eventsvc.js') && ids.includes('src/handlers.js'));
});

test('mọi kênh giao diện được phép gọi đều có xử lý trên web', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'preload.js'), 'utf8');
  const allowed = [...preload.match(/const CH = \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const handled = plain(open().backend.channels);
  assert.deepStrictEqual(allowed.filter((channel) => !handled.includes(channel)), []);
});

test('trang web nạp backend.js trước mã giao diện', (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-web-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  build(out);
  const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
  assert.ok(html.indexOf('backend.js') > 0 && html.indexOf('backend.js') < html.indexOf('recur.js'));
  for (const [, file] of html.matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|png))"/g)) assert.ok(fs.existsSync(path.join(out, file)), file);
});

test('bản dựng có đủ phần cài lên Màn hình chính và chạy ngoại tuyến', (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-web-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  build(out);
  const read = (name) => fs.readFileSync(path.join(out, name), 'utf8');
  assert.match(read('index.html'), /viewport-fit=cover[\s\S]*rel="manifest"[\s\S]*apple-mobile-web-app-capable/);
  for (const icon of [...JSON.parse(read('manifest.webmanifest')).icons.map((i) => i.src), 'icons/icon-180.png']) {
    assert.ok(fs.existsSync(path.join(out, icon)), icon);
  }
  const worker = read('sw.js');
  new vm.Script(worker);
  const files = JSON.parse(worker.match(/const FILES = (\[.*\]);/)[1]);
  for (const name of files.slice(1)) assert.ok(fs.existsSync(path.join(out, name)), name);
  // Mọi tệp trang cần đến đều được lưu để mở khi mất mạng.
  for (const [, file] of read('index.html').matchAll(/(?:src|href)="([^"#:]+\.(?:js|css|png|webmanifest))"/g)) assert.ok(files.includes(file), file);
});

test('mã phiên bản ngoại tuyến chỉ đổi khi nội dung đổi', (t) => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-web-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const version = () => fs.readFileSync(path.join(build(out), 'sw.js'), 'utf8').match(/const VERSION = '(\w+)'/)[1];
  assert.strictEqual(version(), version());
});

test('cài đặt riêng của thiết bị chỉ áp dụng khi chưa có dữ liệu', async () => {
  const storage = memory();
  const phone = { defaultView: '7day', customDays: 3 };
  const first = open(storage, {}, phone);
  assert.strictEqual((await first.call('state:get')).settings.customDays, 3);
  await first.call('settings:save', { defaultView: 'month' });
  assert.strictEqual((await open(storage, {}, phone).call('state:get')).settings.defaultView, 'month');
});

test('dữ liệu còn nguyên sau khi mở lại trang', async () => {
  const first = open();
  await first.call('event:save', event());
  await first.call('task:save', task());
  const { id } = await first.call('project:save', { name: 'Nhà xưởng', color: '#DB9941' });
  await first.call('task:save', task({ title: 'Ép cọc', listId: id }));
  const again = await open(first.storage).local();
  assert.deepStrictEqual(again.events.map((e) => e.title), ['Họp']);
  assert.deepStrictEqual(again.tasks.map((e) => e.title), ['Việc', 'Ép cọc']);
  assert.ok(again.tasks[1].project.columnId);
  assert.strictEqual(again.taskLists.find((list) => list.id === id).project.color, '#db9941');
});

test('kết quả trả ra là bản sao, sửa nó không đổi dữ liệu', async () => {
  const app = open();
  await app.call('event:save', event());
  const raw = await app.backend.invoke('state:get');
  raw.local.events.length = 0;
  raw.settings.theme = 'light';
  const state = await app.call('state:get');
  assert.strictEqual(state.local.events.length, 1);
  assert.strictEqual(state.settings.theme, 'dark');
});

test('ghi thất bại thì báo lỗi và dữ liệu giữ như cũ', async () => {
  const app = open();
  await app.call('event:save', event());
  app.storage.broken = true;
  await assert.rejects(app.call('event:save', event({ title: 'Mất' })), /Không lưu được dữ liệu/);
  assert.deepStrictEqual((await app.local()).events.map((e) => e.title), ['Họp']);
  app.storage.broken = false;
  await app.call('event:save', event({ title: 'Sau đó' }));
  assert.deepStrictEqual((await open(app.storage).local()).events.map((e) => e.title), ['Họp', 'Sau đó']);
});

test('dữ liệu hỏng được khôi phục từ bản trước và giữ lại bản hỏng', async () => {
  const app = open();
  await app.call('event:save', event());
  await app.call('event:save', event({ title: 'Thứ hai' }));
  app.storage.values.set('data', '{"local":');
  const again = open(app.storage);
  assert.deepStrictEqual((await again.local()).events.map((e) => e.title), ['Họp']);
  assert.strictEqual(again.backend.recovery().restored, true);
  assert.ok([...app.storage.values.keys()].some((key) => key.startsWith('damaged:')));
});

test('không đọc được kho thì mọi lệnh báo lỗi và không ghi đè', async () => {
  const storage = memory({ data: '{}' });
  storage.get = async () => { throw new Error('kho đang khoá'); };
  const app = open(storage);
  await assert.rejects(app.call('event:save', event()), /kho đang khoá/);
  assert.strictEqual(storage.values.get('data'), '{}');
});

test('xoá có sao lưu, nhập lại bản đó bằng Gộp thì lấy lại được', async () => {
  let offered;
  const app = open(memory(), { chooseImport: async (backups, read) => { offered = backups; return read(backups[0].name); }, ask: async () => 0 });
  const { id } = await app.call('list:save', { name: 'Mua sắm' });
  await app.call('task:save', task({ title: 'Mua thép', listId: id }));
  await app.call('list:delete', { id });
  assert.strictEqual((await app.local()).tasks.length, 0);
  const result = await app.call('import:open');
  assert.match(result.message, /1 công việc/);
  assert.strictEqual(offered.length, 1);
  assert.strictEqual((await app.local()).tasks[0].title, 'Mua thép');
});

test('chỉ giữ 10 bản sao lưu gần nhất', async () => {
  const app = open();
  for (let i = 0; i < 12; i++) {
    const { id } = await app.call('list:save', { name: 'Danh sách ' + i });
    await app.call('list:delete', { id });
  }
  assert.strictEqual([...app.storage.values.keys()].filter((key) => key.startsWith('backup:')).length, 10);
});

test('huỷ chọn tệp hoặc huỷ nhập thì không đổi gì', async () => {
  const file = JSON.stringify({ events: [{ ...event(), id: 'x' }], tasks: [] });
  const cancelled = open(memory(), { chooseImport: async () => null });
  assert.strictEqual(await cancelled.call('import:open'), false);
  const declined = open(memory(), { chooseImport: async () => file, ask: async () => 2 });
  assert.strictEqual(await declined.call('import:open'), false);
  assert.strictEqual((await declined.local()).events.length, 0);
});

test('xuất dữ liệu tải về đúng nội dung', async () => {
  const downloads = [];
  const app = open(memory(), { download: (name, text) => downloads.push({ name, text }) });
  await app.call('event:save', event());
  await app.call('export:save');
  assert.strictEqual(JSON.parse(downloads[0].text).events[0].title, 'Họp');
});

test('chức năng chỉ có trên Windows báo rõ', async () => {
  const app = open();
  await assert.rejects(app.call('account:add', 'google'), /chỉ có trên bản Windows/);
  await assert.rejects(app.call('khong:co'), /Kênh không hợp lệ/);
  assert.deepStrictEqual((await app.call('sync:events', '2026-12-01', '2026-12-08', [])).events, []);
});

// Cùng thao tác trên hai bản phải cho cùng dữ liệu (không kể mã sinh ngẫu nhiên).
test('bản web và bản Windows lưu dữ liệu giống nhau', async (t) => {
  profile(t);
  source('app-main');
  const desktop = (channel, ...args) => Promise.resolve(state.handlers[channel](null, ...structuredClone(args))).then(plain);
  const web = open().call;
  const script = async (call) => {
    const calendar = await call('cal:add', { accountId: 'local', name: 'Công trường', color: '#33b679' });
    const series = await call('event:save', event({ calId: calendar.id, recurrence: { freq: 'WEEKLY', interval: 1, byDay: [1], end: { type: 'never' } } }));
    await call('event:save', { ...series, occ: '2026-12-14', scope: 'one', title: 'Riêng', start: '2026-12-15T02:00:00.000Z', end: '2026-12-15T03:00:00.000Z', recurrence: undefined });
    const all = await call('event:save', { ...series, occ: '2026-12-21', scope: 'future', start: '2026-12-21T04:00:00.000Z', end: '2026-12-21T05:00:00.000Z' });
    await call('event:delete', { ...all, occ: '2026-12-28' }, 'one');
    const board = await call('project:save', { name: 'Nhà xưởng' });
    const card = await call('task:save', task({ listId: board.id, title: 'Thẻ' }));
    const column = board.local.taskLists.find((list) => list.id === board.id).project.columns[1];
    await call('project:move', { id: card.id, columnId: column.id });
    const parent = await call('task:save', task({ listId: board.id, title: 'Thẻ cha', project: {
      checklists: [{ title: 'Việc cần làm', items: [{ text: 'Việc con', start: '2026-12-09', time: '08:00', endTime: '09:30' }] }]
    } }));
    const list = parent.project.checklists[0], item = list.items[0];
    const done = await call('project:checklist-done', { taskId: parent.id, ref: { id: item.id, listId: list.id }, done: true });
    assert.strictEqual(done.done, true);
    assert.strictEqual(done.project.checklists[0].items[0].time, '08:00');
    const rescheduled = await call('project:checklist-schedule', {
      taskId: parent.id, ref: { id: item.id, listId: list.id },
      before: { first: '2026-12-09', last: '2026-12-09', time: '08:00', endTime: '09:30' },
      shiftDays: 1, time: '09:00', endTime: '10:30'
    });
    assert.strictEqual(rescheduled.project.checklists[0].items[0].start, '2026-12-10');
    assert.strictEqual(rescheduled.done, true);
    const withSessions = await call('project:checklist-session', { taskId: parent.id, ref: { id: item.id, listId: list.id },
      value: { day: '2026-12-12', time: '14:00', endTime: '16:00' } });
    const sessions = withSessions.project.checklists[0].items[0].sessions;
    assert.strictEqual(sessions.length, 2);
    const copied = await call('project:checklist-schedule', { taskId: parent.id, ref: { id: item.id, listId: list.id },
      sessionId: sessions[1].id, before: { first: '2026-12-12', last: '2026-12-12', time: '14:00', endTime: '16:00' }, shiftDays: 1, copy: true });
    assert.strictEqual(copied.project.checklists[0].items[1].start, '2026-12-13');
    assert.strictEqual(copied.done, false);
    await call('task:save', task({ title: 'Xấu', time: '99:99', color: 'đỏ' }));
    const converted = await call('event:save', event({ title: 'Thành việc' }));
    await call('item:convert', { from: 'event', id: converted.id });
    await call('cal:delete', { id: calendar.id, moveTo: 'local' });
    await call('settings:save', { theme: 'light' });
    const { local, settings } = await call('state:get');
    const names = new Map();
    const text = JSON.stringify({ local, settings }).replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, (id) => {
      if (!names.has(id)) names.set(id, 'id' + names.size);
      return names.get(id);
    });
    return JSON.parse(text);
  };
  assert.deepStrictEqual(await script(web), await script(desktop));
});
