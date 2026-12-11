const test = require('node:test');
const assert = require('node:assert');
const { profile, source, state } = require('./helpers');
const { createServer, createDevice, sorted, plain, SERVER, KEY } = require('./sync-helpers');

const event = (title, extra = {}) => ({ accountId: 'local', calId: 'local', title, start: '2026-12-07T02:00:00.000Z', end: '2026-12-07T03:00:00.000Z', ...extra });
const task = (title, extra = {}) => ({ accountId: 'local', listId: 'local', title, due: '2026-12-08', done: false, ...extra });
const titles = (items) => items.map((item) => item.title).sort();
async function pairTwo() {
  const server = await createServer();
  const a = createDevice(server), b = createDevice(server);
  await a.join();
  await b.join();
  return { server, a, b };
}
async function settle(...devices) { for (let i = 0; i < 2; i++) for (const device of devices) await device.sync(); }
async function same(...devices) {
  const [first, ...rest] = await Promise.all(devices.map(async (d) => sorted(await d.local())));
  for (const other of rest) assert.deepStrictEqual(other, first);
  return first;
}

test('thiết bị thứ hai nhận dữ liệu đang có và gửi thêm mục của riêng nó', async () => {
  const server = await createServer();
  const a = createDevice(server), b = createDevice(server);
  await a.call('event:save', event('Từ máy A'));
  await a.call('cal:update', { accountId: 'local', id: 'local', name: 'Lịch công ty', color: '#33b679', visible: true, reminder: null });
  await b.call('task:save', task('Từ máy B'));
  await a.join();
  const status = await b.join();
  assert.strictEqual(status.connected, true);
  assert.strictEqual(status.pending, 0);
  await a.sync();
  const local = await same(a, b);
  assert.deepStrictEqual(titles(local.events), ['Từ máy A']);
  assert.deepStrictEqual(titles(local.tasks), ['Từ máy B']);
  // Lịch mặc định giữ tên đã đặt trên máy chủ, không bị bản mặc định của máy mới ghi đè.
  assert.strictEqual(local.calendars.find((c) => c.id === 'local').name, 'Lịch công ty');
});

test('ghép bằng mã tạo từ thiết bị đã ghép', async () => {
  const server = await createServer();
  const a = createDevice(server), b = createDevice(server);
  await a.join();
  const { code } = await a.call('cloud:code');
  await b.join({ code });
  assert.strictEqual((await a.call('cloud:devices')).length, 2);
});

test('thêm, sửa, xoá lan sang thiết bị khác và giao diện được báo', async () => {
  const { a, b } = await pairTwo();
  const saved = await a.call('event:save', event('Họp'));
  await settle(a, b);
  assert.deepStrictEqual(titles((await b.local()).events), ['Họp']);
  assert.ok(b.changes > 0);
  await b.call('event:save', { ...saved, title: 'Họp dời' });
  await settle(b, a);
  assert.deepStrictEqual(titles((await a.local()).events), ['Họp dời']);
  await a.call('event:delete', saved);
  await settle(a, b);
  assert.deepStrictEqual((await b.local()).events, []);
});

test('sửa khi mất mạng không mất, gửi đi khi có mạng lại', async () => {
  const { a, b } = await pairTwo();
  a.offline = true;
  await a.call('event:save', event('Làm lúc mất mạng'));
  const status = await a.sync();
  assert.match(status.message, /Không kết nối được máy chủ/);
  assert.strictEqual(status.pending, 1);
  await b.call('task:save', task('Máy kia vẫn làm'));
  await b.sync();
  a.offline = false;
  await settle(a, b);
  const local = await same(a, b);
  assert.deepStrictEqual(titles(local.events), ['Làm lúc mất mạng']);
  assert.deepStrictEqual(titles(local.tasks), ['Máy kia vẫn làm']);
});

test('thay đổi chờ gửi còn nguyên sau khi đóng và mở lại ứng dụng', async () => {
  const { server, a, b } = await pairTwo();
  a.offline = true;
  await a.call('event:save', event('Chưa gửi'));
  const reopened = createDevice(server, a.storage);
  assert.strictEqual((await reopened.call('cloud:status')).pending, 1);
  await settle(reopened, b);
  assert.deepStrictEqual(titles((await b.local()).events), ['Chưa gửi']);
});

test('cùng sửa một mục lúc mất mạng thì mọi máy giữ cùng một bản', async () => {
  const { a, b } = await pairTwo();
  const saved = await a.call('event:save', event('Gốc'));
  await settle(a, b);
  a.offline = b.offline = true;
  await a.call('event:save', { ...saved, title: 'Sửa ở A' });
  await b.call('event:save', { ...saved, title: 'Sửa ở B' });
  a.offline = b.offline = false;
  await settle(a, b);
  const local = await same(a, b);
  assert.strictEqual(local.events.length, 1);
  assert.ok(['Sửa ở A', 'Sửa ở B'].includes(local.events[0].title));
});

test('sửa tiếp trong lúc đang gửi thì bản sau cũng được gửi', async () => {
  const { server, a, b } = await pairTwo();
  const saved = await a.call('event:save', event('Lần một'));
  const original = server.fetch;
  let edited = false;
  server.fetch = async (url, init) => {
    const response = await original(url, init);
    if (!edited && String(init?.body).includes('Lần một')) { edited = true; await a.call('event:save', { ...saved, title: 'Lần hai' }); }
    return response;
  };
  await settle(a, b);
  assert.ok(edited);
  assert.deepStrictEqual(titles((await b.local()).events), ['Lần hai']);
});

test('xoá danh sách ở máy này, thêm việc vào đó ở máy kia: việc không bị mất', async () => {
  const { a, b } = await pairTwo();
  const { id } = await a.call('list:save', { name: 'Mua sắm' });
  await settle(a, b);
  a.offline = b.offline = true;
  await a.call('list:delete', { id });
  await b.call('task:save', task('Mua thép', { listId: id }));
  a.offline = b.offline = false;
  await settle(b, a, b);
  const local = await same(a, b);
  assert.deepStrictEqual(titles(local.tasks), ['Mua thép']);
  assert.ok(local.taskLists.some((list) => list.id === id), 'danh sách chứa việc được dựng lại');
});

test('máy chủ được tạo lại thì thiết bị ghép lại và gửi đủ dữ liệu', async () => {
  const { server, a } = await pairTwo();
  await a.call('event:save', event('Còn trên máy'));
  await a.sync();
  server.newDatabase();
  assert.match((await a.sync()).message, /đã bị gỡ/);
  await a.call('cloud:disconnect');
  await a.join();
  const fresh = createDevice(server);
  await fresh.join();
  assert.deepStrictEqual(titles((await fresh.local()).events), ['Còn trên máy']);
});

test('thiết bị bị gỡ thôi đồng bộ nhưng giữ dữ liệu; ngắt thì dữ liệu còn nguyên', async () => {
  const { a, b } = await pairTwo();
  await b.call('event:save', event('Của B'));
  await settle(b, a);
  const other = (await a.call('cloud:devices')).find((d) => !d.current);
  await a.call('cloud:revoke', other.id);
  assert.match((await b.sync()).message, /đã bị gỡ/);
  assert.deepStrictEqual(titles((await b.local()).events), ['Của B']);
  assert.strictEqual((await b.call('cloud:disconnect')).connected, false);
  assert.deepStrictEqual(titles((await b.local()).events), ['Của B']);
});

test('ngắt thì thiết bị được gỡ khỏi máy chủ', async () => {
  const { a, b } = await pairTwo();
  await b.call('cloud:disconnect');
  assert.strictEqual((await a.call('cloud:devices')).length, 1);
});

test('không ghép được thì dữ liệu và trạng thái giữ nguyên', async () => {
  const server = await createServer();
  const a = createDevice(server);
  await a.call('event:save', event('Giữ'));
  await assert.rejects(a.join({ code: 'AAAA-AAAA' }), /không đúng/);
  await assert.rejects(a.call('cloud:connect', { server: 'http://may-chu.vn', code: 'AAAA-AAAA' }), /https/);
  await assert.rejects(a.join({}), /nhập mã ghép/);
  a.offline = true;
  await assert.rejects(a.join(), /Không kết nối được/);
  assert.strictEqual((await a.call('cloud:status')).connected, false);
  assert.deepStrictEqual(titles((await a.local()).events), ['Giữ']);
});

test('mục quá lớn ở lại trên thiết bị, không chặn các mục khác', async () => {
  const { a, b } = await pairTwo();
  await a.call('event:save', event('Rất lớn', { description: 'ộ'.repeat(600000) }));
  await a.call('event:save', event('Bình thường'));
  const status = await a.sync();
  assert.match(status.message, /1 mục quá lớn/);
  assert.strictEqual(status.pending, 0);
  await b.sync();
  assert.deepStrictEqual(titles((await b.local()).events), ['Bình thường']);
  assert.deepStrictEqual(titles((await a.local()).events), ['Bình thường', 'Rất lớn']);
});

test('nhiều mục tiếng Việt dài được chia thành các lượt máy chủ nhận được', async () => {
  const { server, a, b } = await pairTwo();
  a.offline = true;
  for (let i = 0; i < 12; i++) await a.call('event:save', event('Dài ' + i, { description: 'ệ'.repeat(120000) }));
  a.offline = false;
  server.requests.length = 0;
  assert.strictEqual((await a.sync()).pending, 0);
  assert.ok(server.requests.every((r) => Buffer.byteLength(r.init.body || '') <= 1200000));
  await b.sync();
  assert.strictEqual((await b.local()).events.length, 12);
});

test('mã truy cập không nằm trong dữ liệu xuất ra hay trạng thái gửi cho giao diện', async () => {
  const server = await createServer();
  const a = createDevice(server);
  await a.join();
  const secret = JSON.parse(a.storage.values.get('tokens')).cloud;
  assert.match(secret, /^[0-9a-f]{64}$/);
  assert.ok(!a.storage.values.get('data').includes(secret));
  assert.ok(!JSON.stringify([await a.call('cloud:status'), await a.call('state:get')]).includes(secret));
});

test('thao tác ngẫu nhiên trên ba thiết bị cuối cùng cho cùng một dữ liệu', async () => {
  for (const initial of [3, 17, 2024]) {
    let seed = initial;
    const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    const pick = (items) => items[random(items.length)];
    const server = await createServer();
    const devices = [createDevice(server), createDevice(server), createDevice(server)];
    for (const device of devices) await device.join();
    for (let step = 0; step < 160; step++) {
      const device = pick(devices), local = await device.local(), kind = random(10);
      const events = local.events, lists = local.taskLists.filter((l) => l.id !== 'local' && !l.project);
      if (kind === 0) device.offline = !device.offline;
      else if (kind === 1) await device.sync();
      else if (kind === 2 || !events.length) await device.call('event:save', event('S' + step));
      else if (kind === 3) await device.call('event:save', { ...pick(events), title: 'Đ' + step });
      else if (kind === 4) await device.call('event:delete', pick(events));
      else if (kind === 5) await device.call('task:save', task('V' + step, { listId: pick(local.taskLists).id }));
      else if (kind === 6) await device.call('list:save', { name: 'L' + step });
      else if (kind === 7 && lists.length) await device.call('list:delete', { id: pick(lists).id, moveTo: random(2) ? 'local' : null });
      else if (kind === 8 && local.tasks.length) await device.call('task:delete', pick(local.tasks));
      else await device.sync();
    }
    for (const device of devices) device.offline = false;
    await settle(...devices);
    await settle(...devices);
    const local = await same(...devices);
    for (const device of devices) assert.strictEqual((await device.call('cloud:status')).pending, 0, 'seed ' + initial);
    const stored = (await server.records()).filter((r) => r.value !== null);
    assert.strictEqual(stored.length, Object.values(local).reduce((n, items) => n + items.length, 0), 'seed ' + initial);
    for (const item of local.tasks) assert.ok(local.taskLists.some((l) => l.id === item.listId), 'việc mồ côi, seed ' + initial);
  }
});

test('bản Windows và bản web đồng bộ với nhau', async (t) => {
  const server = await createServer();
  const real = globalThis.fetch;
  globalThis.fetch = server.fetch;
  t.after(() => { globalThis.fetch = real; });
  const p = profile(t);
  source('app-main');
  const desktop = (channel, ...args) => Promise.resolve(state.handlers[channel](null, ...structuredClone(args))).then(plain);
  await desktop('event:save', event('Từ Windows'));
  await desktop('cloud:connect', { server: SERVER, key: KEY, name: 'Windows' });
  const phone = createDevice(server);
  await phone.join();
  await phone.call('task:save', task('Từ điện thoại'));
  await phone.sync();
  await desktop('cloud:run');
  const local = (await desktop('state:get')).local;
  assert.deepStrictEqual(sorted(local), sorted(await phone.local()));
  assert.deepStrictEqual(titles(local.tasks), ['Từ điện thoại']);
  // Mã truy cập được giữ trong tệp riêng, trạng thái đồng bộ không nằm trong phần dữ liệu xuất ra.
  assert.ok(p.files().includes('tokens.bin'));
  assert.ok(!('cloudSync' in local));
  assert.ok(!JSON.stringify(p.json('data.json')).includes(JSON.parse(require('node:fs').readFileSync(p.file('tokens.bin'), 'utf8')).cloud));
});

test('không bật cùng lúc đồng bộ thư mục và đồng bộ máy chủ', async (t) => {
  const server = await createServer();
  const real = globalThis.fetch;
  globalThis.fetch = server.fetch;
  t.after(() => { globalThis.fetch = real; });
  profile(t);
  source('app-main');
  const desktop = (channel, ...args) => Promise.resolve(state.handlers[channel](null, ...args));
  await desktop('cloud:connect', { server: SERVER, key: KEY, name: 'Windows' });
  await assert.rejects(desktop('local-sync:connect'), /đang đồng bộ qua máy chủ/);
});
