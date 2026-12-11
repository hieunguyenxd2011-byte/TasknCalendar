const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, generateKeyPairSync, sign } = require('node:crypto');
const { signedWindowsRelease, releaseStatus } = require('../src/desktop-release');

test('nguồn Windows đọc update.json đã ký và từ chối gói sai SHA-256', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-release-status-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const version = '1.4.2', file = 'update-' + version + '.zip', packageFile = path.join(folder, file);
  const sha256 = createHash('sha256').update('gói thử').digest('hex');
  const sig = sign(null, Buffer.from(version + '\n' + sha256), privateKey).toString('base64');
  fs.writeFileSync(path.join(folder, 'update.json'), JSON.stringify({ version, file, sha256, sig }));
  fs.writeFileSync(packageFile, 'gói thử');
  assert.deepEqual(signedWindowsRelease(folder, publicKey), { version });
  fs.writeFileSync(packageFile, 'hỏng');
  assert.throws(() => signedWindowsRelease(folder, publicKey), /không khớp/);
});

test('Cloudflare vẫn trả phiên bản web và iPad khi máy thiếu thư mục Windows', async () => {
  const cloud = { app: 'taskncalendar', web: '1.4.9', ipad: '1.4.8' };
  const result = await releaseStatus({ folder: '', publicKey: () => null, send: (url, options) => {
    assert.equal(new URL(url).pathname, '/release-info.json');
    assert.equal(options.cache, 'no-store');
    return Response.json(cloud);
  } });
  assert.match(result.windows.error, /Chưa chọn thư mục/);
  assert.deepEqual(result.cloud, cloud);
});

test('Cloudflare hiển thị số bản Windows mới ngay, bản Web/iPad giữ nguyên và từ chối gói giả hoặc bản cũ', async () => {
  const { createServer, SERVER } = require('./sync-helpers');
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const manifest = (version) => {
    const sha256 = createHash('sha256').update('gói thử ' + version).digest('hex');
    const sig = sign(null, Buffer.from(version + '\n' + sha256), privateKey).toString('base64');
    return { version, file: 'update-' + version + '.zip', sha256, sig };
  };
  const staticInfo = { app: 'taskncalendar', windows: { version: '1.3.8' }, web: '1.3.4', ipad: '1.3.4' };
  const server = await createServer({
    WINDOWS_UPDATE_PUBLIC_KEY: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    ASSETS: { fetch: async () => Response.json(staticInfo) },
  });
  const read = () => server.fetch(SERVER + '/release-info.json', { method: 'GET' });
  const send = (body) => server.api('/api/windows-release', { method: 'POST', body });
  assert.deepEqual(await (await read()).json(), staticInfo);
  assert.equal((await send({ ...manifest('1.3.100'), sig: manifest('1.3.10').sig })).status, 400);
  assert.equal((await send(manifest('1.3.10'))).body.version, '1.3.10');
  assert.equal((await send(manifest('1.3.9'))).body.version, '1.3.10');
  const response = await read();
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { ...staticInfo, windows: { version: '1.3.10', source: 'folder' } });
});

test('ứng dụng Windows thử gửi lại khi mất mạng, nhận manifest đổi và tránh gửi lại bản cũ mỗi phút', async (t) => {
  const { watchWindowsRelease } = require('../src/desktop-release');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-release-watch-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publish = (version) => {
    const file = 'update-' + version + '.zip';
    const sha256 = createHash('sha256').update(version).digest('hex');
    const sig = sign(null, Buffer.from(version + '\n' + sha256), privateKey).toString('base64');
    fs.writeFileSync(path.join(folder, file), version);
    fs.writeFileSync(path.join(folder, 'update.json'), JSON.stringify({ version, file, sha256, sig }));
  };
  let online = false;
  const sent = [];
  const watcher = watchWindowsRelease({ folder: () => folder, publicKey: () => publicKey, send: async (url, options) => {
    const { version } = JSON.parse(options.body);
    sent.push(version);
    if (!online) throw new Error('Mất mạng');
    return Response.json({ version });
  } });
  publish('1.3.10');
  await watcher.check();
  online = true;
  await Promise.all([watcher.check(), watcher.check()]);
  await watcher.check();
  publish('1.3.11');
  await watcher.check();
  assert.deepEqual(sent, ['1.3.10', '1.3.10', '1.3.11']);
});
