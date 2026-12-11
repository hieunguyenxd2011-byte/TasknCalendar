const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createECDH, createDecipheriv, hkdfSync, randomBytes, createPublicKey, verify } = require('node:crypto');
const { createServer, createDevice, KEY } = require('./sync-helpers');
const { buildSchedule, reminderPrefs, applyPrefs } = require('../src/push-schedule');

const push = () => import(pathToFileURL(path.join(__dirname, '..', 'server', 'push.mjs')).href);

// Một trình duyệt giả: giữ khoá riêng để giải mã như dịch vụ thông báo của Apple chuyển tới máy.
function browser(name = 'a') {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  const json = { endpoint: 'https://web.push.apple.com/' + name, keys: { p256dh: ecdh.getPublicKey('base64url'), auth: auth.toString('base64url') } };
  const open = (body) => {
    const data = Buffer.from(body);
    const salt = data.subarray(0, 16), length = data[20], sender = data.subarray(21, 21 + length), sealed = data.subarray(21 + length);
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), sender]);
    const material = Buffer.from(hkdfSync('sha256', ecdh.computeSecret(sender), auth, info, 32));
    const key = Buffer.from(hkdfSync('sha256', material, salt, 'Content-Encoding: aes128gcm\0', 16));
    const nonce = Buffer.from(hkdfSync('sha256', material, salt, 'Content-Encoding: nonce\0', 12));
    const decipher = createDecipheriv('aes-128-gcm', key, nonce);
    decipher.setAuthTag(sealed.subarray(-16));
    const plain = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    assert.strictEqual(plain.at(-1), 2);
    return JSON.parse(plain.subarray(0, -1).toString('utf8'));
  };
  return { json, open };
}

// Máy chủ với dịch vụ thông báo giả; `status` đổi được để thử lỗi.
async function setup() {
  const outbox = [];
  const service = { status: 201 };
  const server = await createServer({
    PUSH_FETCH: async (url, init) => { outbox.push({ url, init }); return new Response(null, { status: service.status }); },
  });
  const { token, device } = await server.pair();
  const post = (route, body, method = 'POST') => server.api(route, { method, token, body });
  return { server, token, device, outbox, service, post };
}

const item = (key, at) => ({ key, at, title: 'Họp [Dự án A] ✓', body: 'Bắt đầu lúc 09:00' });

test('nội dung mã hoá giải được ở phía nhận và chữ ký VAPID đúng', async () => {
  const { server, post, outbox } = await setup();
  const phone = browser();
  assert.strictEqual((await post('/api/push/subscription', phone.json)).status, 200);
  const { body: { key } } = await server.api('/api/push/key', { token: (await server.pair()).token });
  assert.strictEqual((await post('/api/push/test', {})).status, 200);
  const [{ url, init }] = outbox;
  assert.strictEqual(url, phone.json.endpoint);
  assert.strictEqual(init.headers['Content-Encoding'], 'aes128gcm');
  assert.strictEqual(phone.open(init.body).title, 'Thông báo thử');
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(init.headers.Authorization);
  assert.strictEqual(k, key);
  const [head, claims, signature] = jwt.split('.');
  const raw = Buffer.from(key, 'base64url');
  const publicKey = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') } });
  assert.ok(verify('sha256', Buffer.from(head + '.' + claims), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
  const payload = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.strictEqual(payload.aud, 'https://web.push.apple.com');
  assert.strictEqual(payload.sub, 'https://lich.test');
  assert.ok(payload.exp > Date.now() / 1000 && payload.exp <= Date.now() / 1000 + 24 * 3600);
});

test('chỉ nhận địa chỉ của dịch vụ thông báo và phải có mã truy cập', async () => {
  const { server, post } = await setup();
  const { json } = browser();
  for (const endpoint of ['http://web.push.apple.com/a', 'https://example.com/a', 'https://web.push.apple.com.example.com/a', 'https://127.0.0.1/a', 'https://web.push.apple.com:8443/a']) {
    assert.strictEqual((await post('/api/push/subscription', { ...json, endpoint })).status, 400, endpoint);
  }
  assert.strictEqual((await server.api('/api/push/key')).status, 401);
  assert.strictEqual((await server.api('/api/push/subscription', { method: 'POST', body: json })).status, 401);
});

test('đến giờ thì gửi đúng một lần; chưa đến hoặc quá trễ thì không', async () => {
  const { server, post, outbox } = await setup();
  const { sendDue, LATE_MS } = await push();
  const phone = browser();
  await post('/api/push/subscription', phone.json);
  const now = Date.now();
  await post('/api/push/schedule', { cursor: 0, epoch: 'e', items: [item('now', now - 1000), item('later', now + 60000), item('old', now - LATE_MS - 1)] });
  assert.strictEqual(await sendDue(server.env, now), 1);
  assert.strictEqual(await sendDue(server.env, now + 30000), 0);
  assert.strictEqual(outbox.length, 1);
  assert.deepStrictEqual(phone.open(outbox[0].init.body), { title: 'Họp [Dự án A] ✓', body: 'Bắt đầu lúc 09:00', tag: 'now' });
  assert.strictEqual(await sendDue(server.env, now + 60000), 1);
});

test('lỗi tạm thời thì phút sau gửi lại; đăng ký hết hiệu lực thì bỏ', async () => {
  const { server, post, outbox, service } = await setup();
  const { sendDue } = await push();
  await post('/api/push/subscription', browser().json);
  const now = Date.now();
  await post('/api/push/schedule', { cursor: 0, epoch: 'e', items: [item('x', now)] });
  service.status = 500;
  assert.strictEqual(await sendDue(server.env, now), 0);
  service.status = 201;
  assert.strictEqual(await sendDue(server.env, now + 60000), 1);
  await post('/api/push/schedule', { cursor: 0, epoch: 'e', items: [item('y', now)] });
  service.status = 410;
  await sendDue(server.env, now + 60000);
  assert.strictEqual((await server.env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first()).n, 0);
  assert.strictEqual(outbox.length, 3);
});

test('cron gọi được; gỡ thiết bị thì bỏ đăng ký; ghép lại cùng trình duyệt không nhận đôi', async () => {
  const { server, post, device } = await setup();
  const { default: worker } = await import(pathToFileURL(path.join(__dirname, '..', 'server', 'worker.mjs')).href);
  const count = async () => (await server.env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').first()).n;
  const phone = browser();
  await post('/api/push/subscription', phone.json);
  const again = await server.pair();
  await server.api('/api/push/subscription', { method: 'POST', token: again.token, body: phone.json });
  assert.strictEqual(await count(), 1);
  await worker.scheduled({}, server.env);
  assert.notStrictEqual(device, again.device);
  await post('/api/devices/' + again.device, undefined, 'DELETE');
  assert.strictEqual(await count(), 0);
});

test('thiết bị chưa đồng bộ đủ không ghi đè được lịch nhắc mới hơn', async () => {
  const { post } = await setup();
  assert.strictEqual((await post('/api/push/schedule', { cursor: 5, epoch: 'e', items: [] })).body.stored, true);
  assert.strictEqual((await post('/api/push/schedule', { cursor: 4, epoch: 'e', items: [] })).body.stored, false);
  assert.strictEqual((await post('/api/push/schedule', { cursor: 1, epoch: 'khac', items: [] })).body.stored, true);
  assert.strictEqual((await post('/api/push/schedule', { cursor: 1, epoch: 'khac', items: [{ key: 'a' }] })).status, 400);
});

const local = (extra) => ({
  calendars: [{ id: 'local', name: 'Lịch' }], taskLists: [{ id: 'local', name: 'Việc' }, { id: 'p', name: 'Dự án A', project: {} }], events: [], tasks: [], ...extra,
});
const when = (...parts) => +new Date(...parts);

test('lịch nhắc: sự kiện, chuỗi lặp, cả ngày và công việc có giờ', () => {
  const now = when(2026, 11, 3, 8, 0);
  const event = (id, start, extra = {}) => ({ id, accountId: 'local', calId: 'local', title: id, start, end: start, allDay: false, ...extra });
  const items = buildSchedule(local({
    events: [
      event('hop', new Date(2026, 11, 3, 9, 0).toISOString(), { location: 'Phòng 2', projectId: 'p' }),
      event('ngay', '2026-12-05', { end: '2026-12-06', allDay: true }),
      event('tuan', new Date(2026, 10, 2, 10, 0).toISOString(), { recurrence: { freq: 'WEEKLY', interval: 1 }, reminders: [60] }),
      event('tat', new Date(2026, 11, 3, 11, 0).toISOString(), { reminders: [] }),
    ],
    tasks: [
      { id: 't', listId: 'p', title: 'Nộp hồ sơ', done: false, due: '2026-12-04', time: '14:30' },
      { id: 'xong', listId: 'local', title: 'Xong', done: true, due: '2026-12-04', time: '14:30' },
      { id: 'khonggio', listId: 'local', title: 'Không giờ', done: false, due: '2026-12-04', time: null },
    ],
  }), { reminder: 10 }, now);
  const found = (prefix) => items.filter((entry) => entry.title.endsWith(prefix));
  assert.deepStrictEqual(found('hop').map((e) => [e.at, e.title, e.body]), [[when(2026, 11, 3, 8, 50), '[Dự án A] hop', 'Bắt đầu lúc 09:00 · Phòng 2']]);
  assert.deepStrictEqual(found('ngay').map((e) => [e.at, e.body]), [[when(2026, 11, 5, 8, 0), 'Cả ngày hôm nay']]);
  assert.strictEqual(found('tuan')[0].at, when(2026, 11, 7, 9, 0));
  assert.strictEqual(found('tuan').length, 6); // thứ Hai 7/12 đến 11/1, trong 45 ngày
  assert.strictEqual(found('tat').length, 0);
  assert.deepStrictEqual(found('Nộp hồ sơ').map((e) => [e.at, e.body]), [[when(2026, 11, 4, 14, 30), 'Công việc lúc 14:30']]);
  assert.strictEqual(found('Xong').length + found('Không giờ').length, 0);
  assert.deepStrictEqual(items.map((e) => e.at), [...items.map((e) => e.at)].sort((a, b) => a - b));
});

test('cài đặt nhắc việc: so sánh không phụ thuộc thứ tự, giữ lịch của tài khoản trên máy', () => {
  const a = { reminder: 10, calendarReminders: { 'local|b': 5, 'local|a': 0, 'g1|x': 30 } };
  assert.strictEqual(reminderPrefs(a), reminderPrefs({ reminder: '10', calendarReminders: { 'local|a': 0, 'local|b': 5 } }));
  const target = { reminder: 10, calendarReminders: { 'local|cu': 15, 'g1|x': 30 } };
  applyPrefs(target, '{"reminder":20,"calendarReminders":{"local|a":0}}');
  assert.deepStrictEqual(target, { reminder: 20, calendarReminders: { 'g1|x': 30, 'local|a': 0 } });
});

test('hai thiết bị: điện thoại bật thông báo, máy tính sửa việc thì lịch nhắc đổi theo; cài đặt nhắc dùng chung', async () => {
  const server = await createServer({ PUSH_FETCH: async () => new Response(null, { status: 201 }) });
  const pc = createDevice(server), phone = createDevice(server);
  await pc.join();
  await phone.join({ key: KEY });
  const items = async () => JSON.parse((await server.env.DB.prepare('SELECT items FROM push_schedule').first())?.items || 'null');
  const soon = new Date(Date.now() + 2 * 86400000);
  const due = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, '0')}-${String(soon.getDate()).padStart(2, '0')}`;
  await pc.call('task:save', { accountId: 'local', listId: 'local', title: 'Gọi khách', due, time: '09:00' });
  await pc.sync();
  assert.strictEqual(await items(), null, 'chưa ai bật thông báo thì không gửi lịch');

  await phone.call('push:subscribe', browser('phone').json);
  assert.deepStrictEqual((await items()).map((e) => e.title), ['Gọi khách']);
  await pc.call('task:save', { accountId: 'local', listId: 'local', title: 'Nộp báo cáo', due, time: '10:00' });
  await pc.sync();
  assert.deepStrictEqual((await items()).map((e) => e.title), ['Gọi khách', 'Nộp báo cáo']);

  await pc.sync(); await phone.sync();
  await pc.call('settings:save', { reminder: 30 });
  await pc.sync(); await phone.sync();
  assert.strictEqual((await phone.call('state:get')).settings.reminder, 30);
  await phone.call('settings:save', { reminder: 5 });
  await phone.sync(); await pc.sync();
  assert.strictEqual((await pc.call('state:get')).settings.reminder, 5);
  await pc.sync(); await phone.sync();
  assert.strictEqual((await phone.call('state:get')).settings.reminder, 5);
});

test('service worker hiện thông báo khi máy chủ đẩy, kể cả khi nội dung hỏng', async () => {
  const vm = require('node:vm'), fs = require('node:fs');
  const handlers = {}, shown = [];
  const self = {
    addEventListener: (type, handler) => { handlers[type] = handler; },
    registration: { showNotification: async (title, options) => shown.push([title, options.body, options.tag]) },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'sw.js'), 'utf8'), { self, VERSION: 'v', FILES: [] });
  for (const data of [{ json: () => ({ title: 'Họp', body: 'lúc 09:00', tag: 'k' }) }, { json: () => { throw new Error('hỏng'); } }]) {
    let waited;
    handlers.push({ data, waitUntil: (promise) => { waited = promise; } });
    await waited;
  }
  assert.deepStrictEqual(shown, [['Họp', 'lúc 09:00', 'k'], ['Nhắc việc', '', undefined]]);
});
