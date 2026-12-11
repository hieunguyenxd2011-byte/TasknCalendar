const test = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const pem = ({ publicKey, privateKey }) => ({
  pub: publicKey.export({ type: 'spki', format: 'pem' }),
  priv: privateKey.export({ type: 'pkcs8', format: 'pem' }),
});

// Chạy bản sao của publish-update.js trong thư mục tạm với cặp khoá thử.
function check(t, { priv, pub }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tnc-pub-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(path.join(__dirname, '..', 'publish-update.js'), path.join(dir, 'publish-update.js'));
  if (priv) { fs.mkdirSync(path.join(dir, 'keys')); fs.writeFileSync(path.join(dir, 'keys', 'update-private.pem'), priv); }
  if (pub) fs.writeFileSync(path.join(dir, 'update-pubkey.pem'), pub);
  const run = spawnSync(process.execPath, ['publish-update.js', 'check'], { cwd: dir, encoding: 'utf8' });
  return { code: run.status, text: run.stdout + run.stderr, files: fs.readdirSync(dir) };
}
const a = pem(crypto.generateKeyPairSync('ed25519')), b = pem(crypto.generateKeyPairSync('ed25519'));

test('khoá khớp thì cho phát hành', (t) => {
  assert.strictEqual(check(t, a).code, 0);
});

test('thiếu khoá riêng thì dừng', (t) => {
  const result = check(t, { pub: a.pub });
  assert.strictEqual(result.code, 1);
  assert.match(result.text, /Chưa có keys/);
});

test('khoá riêng không khớp khoá công khai thì dừng, không ghi gì', (t) => {
  const result = check(t, { priv: a.priv, pub: b.pub });
  assert.strictEqual(result.code, 1);
  assert.match(result.text, /không khớp/);
  assert.ok(!result.files.includes('updates'));
});
