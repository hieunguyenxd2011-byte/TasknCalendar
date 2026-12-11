// Đọc thông tin phát hành đã ký. Kênh này chỉ xem thông tin, không cài bản cập nhật.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, verify } = require('node:crypto');
const { manifestFields, signedText } = require('./release-manifest');
const CLOUD_ORIGIN = 'https://taskncalendar.hieunlich6842.workers.dev';

function parseWindowsRelease(text, key) {
  let meta;
  try { meta = JSON.parse(text.replace(/^﻿/, '')); }
  catch { throw new Error('Không đọc được nội dung update.json.'); }
  const fields = manifestFields(meta);
  if (!fields || !verify(null, Buffer.from(signedText(fields)), key, Buffer.from(fields.sig, 'base64'))) {
    throw new Error('Thông tin gói cập nhật Windows không hợp lệ hoặc sai chữ ký.');
  }
  return fields;
}

function readManifest(folder) {
  if (!folder) throw new Error('Chưa chọn thư mục cập nhật Windows trong Cài đặt.');
  const manifest = path.join(folder, 'update.json');
  if (!fs.existsSync(manifest)) throw new Error('Chưa tìm thấy update.json trong thư mục cập nhật.');
  return fs.readFileSync(manifest, 'utf8');
}

function checkedWindowsManifest(folder, key, raw = readManifest(folder)) {
  const fields = parseWindowsRelease(raw, key);
  const zip = path.join(folder, fields.file);
  if (!fs.statSync(zip, { throwIfNoEntry: false })?.isFile()) {
    throw new Error('Gói Windows được khai báo chưa có trong thư mục cập nhật.');
  }
  if (createHash('sha256').update(fs.readFileSync(zip)).digest('hex') !== fields.sha256) {
    throw new Error('Gói cập nhật Windows không khớp với update.json.');
  }
  return fields;
}

function signedWindowsRelease(folder, key) {
  return { version: checkedWindowsManifest(folder, key).version };
}

async function releaseStatus({ folder, publicKey, send = fetch }) {
  let windows;
  try { windows = signedWindowsRelease(folder, publicKey()); }
  catch (error) { windows = { error: error.code ? 'Không đọc được thư mục cập nhật Windows.' : error.message }; }
  let cloud;
  try {
    const response = await send(CLOUD_ORIGIN + '/release-info.json', {
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('Cloudflare trả lỗi.');
    cloud = await response.json();
  } catch { cloud = null; }
  return { windows, cloud };
}

async function sendWindowsRelease(fields, send) {
  const response = await send(CLOUD_ORIGIN + '/api/windows-release', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(fields),
    redirect: 'error', signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error('Cloudflare chưa nhận bản ghi Windows (HTTP ' + response.status + ').');
  return (await response.json()).version;
}

function announceWindowsRelease(folder, key, send = fetch) {
  return sendWindowsRelease(checkedWindowsManifest(folder, key), send);
}

function watchWindowsRelease({ folder, publicKey, send = fetch, now = Date.now }) {
  let timer, running, accepted, checkedAt = 0;
  function check() {
    if (running) return running;
    running = Promise.resolve().then(async () => {
      const dir = folder();
      if (!dir) return;
      const raw = readManifest(dir);
      if (accepted?.dir === dir && accepted.raw === raw && now() - checkedAt < 6 * 60 * 60 * 1000) return;
      const fields = checkedWindowsManifest(dir, publicKey(), raw);
      await sendWindowsRelease(fields, send);
      accepted = { dir, raw };
      checkedAt = now();
    }).catch(() => { /* Thư mục hoặc mạng chưa sẵn sàng, thử lại ở lượt sau. */ })
      .finally(() => { running = undefined; });
    return running;
  }
  return {
    check,
    start() { if (!timer) { void check(); timer = setInterval(check, 60000); } },
    stop() { clearInterval(timer); timer = undefined; }
  };
}

module.exports = { signedWindowsRelease, releaseStatus, announceWindowsRelease, watchWindowsRelease };
