const test = require('node:test');
const assert = require('node:assert');
const { randomUUID } = require('node:crypto');
const { createServer, plain, KEY } = require('./sync-helpers');
const records = require('../src/records');

const author = '11111111-1111-4111-8111-111111111111';
const row = (id, clock, title, extra = {}) => ({
  collection: 'tasks', id, clock, author: clock ? author : null,
  value: title === null ? null : { id, accountId: 'local', listId: 'local', title }, ...extra,
});
const sync = (server, token, changes = [], since = 0, epoch) => server.api('/api/sync', { method: 'POST', token, body: { since, changes, epoch } });

test('ghép bằng khoá thiết lập; khoá sai và khoá quá ngắn bị từ chối', async () => {
  const server = await createServer();
  const ok = await server.api('/api/pair', { method: 'POST', body: { key: KEY, name: 'Máy tính' } });
  assert.strictEqual(ok.status, 200);
  assert.match(ok.body.token, /^[0-9a-f]{64}$/);
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { key: 'sai' + KEY } })).status, 403);
  const weak = await createServer({ SETUP_KEY: 'ngan' });
  assert.strictEqual((await weak.api('/api/pair', { method: 'POST', body: { key: 'ngan' } })).status, 503);
});

test('cơ sở dữ liệu không lưu mã truy cập hay mã ghép dạng đọc được', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const { body } = await server.api('/api/codes', { method: 'POST', body: {}, token });
  const dump = JSON.stringify([
    (await server.env.DB.prepare('SELECT * FROM devices').all()).results,
    (await server.env.DB.prepare('SELECT * FROM codes').all()).results,
  ]);
  assert.ok(!dump.includes(token) && !dump.includes(body.code) && !dump.includes(body.code.replace('-', '')));
});

test('mã ghép dùng được một lần, gõ thường hay thiếu gạch vẫn nhận', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const { body } = await server.api('/api/codes', { method: 'POST', body: {}, token });
  assert.match(body.code, /^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
  const typed = ' ' + body.code.replace('-', '').toLowerCase() + ' ';
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { code: typed } })).status, 200);
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { code: body.code } })).status, 403);
});

test('mã ghép hết hạn không dùng được', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const { body } = await server.api('/api/codes', { method: 'POST', body: {}, token });
  await server.env.DB.prepare('UPDATE codes SET expires = ?').bind(Date.now() - 1).run();
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { code: body.code } })).status, 403);
});

test('nhập sai nhiều lần thì tạm khoá việc ghép', async () => {
  const server = await createServer();
  for (let i = 0; i < 10; i++) assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { code: 'AAAA-AAAA' } })).status, 403);
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { key: KEY } })).status, 429);
  await server.env.DB.prepare('UPDATE failures SET time = ?').bind(Date.now() - 16 * 60 * 1000).run();
  assert.strictEqual((await server.api('/api/pair', { method: 'POST', body: { key: KEY } })).status, 200);
});

test('thiếu hoặc sai mã truy cập thì không đọc, ghi được gì', async () => {
  const server = await createServer();
  await server.pair();
  for (const [path, method] of [['/api/sync', 'POST'], ['/api/codes', 'POST'], ['/api/devices', 'GET'], ['/api/devices/self', 'DELETE']]) {
    for (const token of [undefined, 'a'.repeat(64)]) {
      const response = await server.api(path, { method, token, body: method === 'POST' ? { since: 0, changes: [] } : undefined });
      assert.strictEqual(response.status, 401, path);
    }
  }
});

test('gỡ thiết bị thì mã của nó hết hiệu lực', async () => {
  const server = await createServer();
  const first = await server.pair('Một'), second = await server.pair('Hai');
  const list = await server.api('/api/devices', { token: first.token });
  assert.deepStrictEqual(list.body.devices.map((d) => [d.name, d.current]), [['Một', true], ['Hai', false]]);
  assert.ok(!('token' in list.body.devices[0]));
  await server.api('/api/devices/' + second.device, { method: 'DELETE', token: first.token });
  assert.strictEqual((await sync(server, second.token)).status, 401);
});

test('yêu cầu sai dạng hoặc quá lớn bị từ chối', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const auth = { Authorization: 'Bearer ' + token };
  assert.strictEqual((await server.api('/api/sync', { method: 'POST', headers: { ...auth, 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  const json = { ...auth, 'Content-Type': 'application/json' };
  assert.strictEqual((await server.api('/api/sync', { method: 'POST', headers: json, body: '[' })).status, 400);
  assert.strictEqual((await server.api('/api/sync', { method: 'POST', headers: json, body: 'x'.repeat(1300000) })).status, 413);
  assert.strictEqual((await sync(server, token, [{ collection: 'settings', id: 'a', clock: 1, author, value: null }])).status, 400);
  assert.strictEqual((await sync(server, token, Array.from({ length: 201 }, (_, i) => row('m' + i, 1, 'x')))).status, 400);
  assert.strictEqual((await server.api('/api/khong-co', { token })).status, 404);
});

test('đường dẫn ngoài /api là tệp của bản web', async () => {
  const server = await createServer();
  assert.strictEqual(await (await server.fetch('https://lich.test/index.html')).text(), 'tệp tĩnh');
});

test('mục quá lớn bị báo lại, các mục khác vẫn được lưu', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const response = await sync(server, token, [row('to', 1, 'x'.repeat(300000)), row('nho', 1, 'y')]);
  assert.deepStrictEqual(response.body.rejected, ['tasks|to']);
  assert.deepStrictEqual(response.body.records.map((r) => r.id), ['nho']);
});

test('bản mới thắng, bản cũ bị bỏ và thiết bị nhận lại bản đang giữ', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const first = (await sync(server, token, [row('a', 5, 'mới')])).body;
  const second = (await sync(server, token, [row('a', 3, 'cũ')], first.cursor)).body;
  assert.deepStrictEqual(second.records, []);
  assert.strictEqual((await sync(server, token)).body.records[0].value.title, 'mới');
  const third = (await sync(server, token, [row('a', 6, null)], first.cursor)).body;
  assert.strictEqual(third.records[0].value, null);
});

test('chỉ trả phần thay đổi sau mốc đã nhận, chia trang khi nhiều', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  for (let start = 0; start < 450; start += 150) await sync(server, token, Array.from({ length: 150 }, (_, i) => row('m' + (start + i), 1, 'x')), 1e9);
  let since = 0, total = 0, pages = 0, more = true;
  while (more) {
    const { body } = await sync(server, token, [], since);
    total += body.records.length; since = body.cursor; more = body.more; pages++;
  }
  assert.deepStrictEqual([total, pages], [450, 3]);
  assert.deepStrictEqual((await sync(server, token, [], since)).body.records, []);
});

test('cơ sở dữ liệu tạo lại thì báo thiết bị gửi lại từ đầu', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const { epoch } = (await sync(server, token)).body;
  server.newDatabase();
  const again = await server.pair();
  assert.strictEqual((await sync(server, again.token, [row('a', 1, 'x')], 5, epoch)).body.reset, true);
  assert.deepStrictEqual(await server.records(), []);
});

// Máy chủ (SQL) và thiết bị (merge trong records.js) phải chọn cùng một bản, nếu không dữ liệu sẽ lệch nhau.
test('quy tắc chọn bản trên máy chủ giống trên thiết bị', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  const authors = [author, '22222222-2222-4222-8222-222222222222', '99999999-9999-4999-8999-999999999999'];
  let seed = 11;
  const random = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  let local = { device: randomUUID(), clock: 0, records: [] };
  for (let step = 0; step < 400; step++) {
    const clock = random(5), id = 'm' + random(12);
    const title = random(5) === 0 ? null : ['a', 'B', 'ă', 'Đ', 'z', ''][random(6)];
    const change = row(id, clock, title, { author: clock ? authors[random(3)] : null });
    // Cùng đồng hồ và tác giả thì nội dung phải giống nhau (một thiết bị chỉ ghi một giá trị cho mỗi đồng hồ).
    if (clock) change.value = change.value && { ...change.value, title: `${clock}-${change.author[0]}` };
    if (clock && step % 7 === 0) change.value = null;
    const known = local.records.find((r) => r.id === id);
    if (clock && known && known.clock === clock && known.author === change.author) continue;
    local = records.merge(local, [change]);
    await sync(server, token, [change]);
  }
  const fromServer = (await server.records()).map((r) => ({ id: r.id, clock: r.clock, author: r.author, value: r.value && JSON.parse(r.value) }));
  const expected = local.records.map((r) => ({ id: r.id, clock: r.clock, author: r.author, value: plain(r.value) })).sort((a, b) => a.id.localeCompare(b.id));
  assert.deepStrictEqual(fromServer.sort((a, b) => a.id.localeCompare(b.id)), expected);
});
