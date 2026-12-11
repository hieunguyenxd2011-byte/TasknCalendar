const test = require('node:test');
const assert = require('node:assert');
const { createServer, createDevice, KEY } = require('./sync-helpers');

const shape = async (device) => (await device.call('state:get')).settings.mascotShape;

test('hình linh vật đã chọn dùng chung cho các thiết bị đã ghép', async () => {
  const server = await createServer();
  const pc = createDevice(server), pad = createDevice(server);
  await pc.join();
  await pad.join({ key: KEY });
  await pc.sync(); await pad.sync();
  assert.strictEqual(await shape(pad), undefined, 'chưa ai chọn thì không đặt gì');

  await pc.call('settings:save', { mascotShape: 'owl' });
  await pc.sync(); await pad.sync();
  assert.strictEqual(await shape(pad), 'owl');

  await pad.call('settings:save', { mascotShape: 'robot' });
  await pad.sync(); await pc.sync();
  assert.strictEqual(await shape(pc), 'robot');

  // Chọn lại mẫu tròn (chuỗi rỗng) cũng phải lan sang máy kia, rồi đứng yên.
  await pc.call('settings:save', { mascotShape: '' });
  await pc.sync(); await pad.sync(); await pc.sync(); await pad.sync();
  assert.deepStrictEqual([await shape(pc), await shape(pad)], ['', '']);
});

test('thiết bị mới ghép nhận hình đang dùng; máy chọn trước khi máy chủ có thì gửi lên ở lượt sau', async () => {
  const server = await createServer();
  const pc = createDevice(server);
  await pc.call('settings:save', { mascotShape: 'penguin' });
  await pc.join();
  await pc.sync(); await pc.sync();

  const pad = createDevice(server);
  await pad.call('settings:save', { mascotShape: 'calendar' });
  await pad.join({ key: KEY });
  await pad.sync();
  assert.strictEqual(await shape(pad), 'penguin');
  await pc.sync();
  assert.strictEqual(await shape(pc), 'penguin');
});

test('máy chủ từ chối giá trị hình dạng không hợp lệ', async () => {
  const server = await createServer();
  const { token } = await server.pair();
  for (const mascot of ['<svg>', 'a'.repeat(21), 5, null]) {
    const answer = await server.api('/api/sync', { method: 'POST', token, body: { since: 0, changes: [], mascot } });
    assert.strictEqual(answer.status, 400, String(mascot));
  }
});

test('mọi mẫu trong ô chọn đều được máy chủ nhận', async () => {
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'renderer', 'app', 'mascot-shapes.js'), 'utf8');
  const ids = [...source.matchAll(/\{ id: '([^']*)', name:/g)].map((match) => match[1]);
  assert.ok(ids.length >= 9);
  const server = await createServer();
  const { token } = await server.pair();
  for (const mascot of ids) {
    const answer = await server.api('/api/sync', { method: 'POST', token, body: { since: 0, changes: [], mascot } });
    assert.deepStrictEqual([answer.status, answer.body.mascot], [200, mascot], mascot);
  }
});
