// Dùng trên máy phát triển.
//   node publish-update.js keygen            → tạo cặp khoá (chỉ làm 1 lần, rồi BUILD LẠI .exe để nhúng khoá công khai)
//   node publish-update.js announce [thư_mục] → gửi thông tin từ gói đã phát hành lên Cloudflare
//   node publish-update.js check             → kiểm tra khoá ký trước khi tăng phiên bản
//   node publish-update.js [thư_mục_đích]    → đóng gói mã hiện tại thành bản cập nhật, ký số, ghi vào thư mục đích (mặc định ./updates)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = __dirname, keyDir = path.join(root, 'keys'), priv = path.join(keyDir, 'update-private.pem'), pub = path.join(root, 'update-pubkey.pem');

async function announce(folder) {
  const { announceWindowsRelease } = require('./src/desktop-release');
  const version = await announceWindowsRelease(folder, fs.readFileSync(pub));
  console.log(`Web/iPad đang nhận bản Windows ${version}.`);
}

if (process.argv[2] === 'announce') {
  announce(path.resolve(process.argv[3] || path.join(root, 'updates'))).catch((error) => {
    console.error(error.message); process.exitCode = 1;
  });
  return;
}

if (process.argv[2] === 'keygen') {
  if (fs.existsSync(priv)) { console.error('Đã có khoá tại keys/. Xoá thủ công nếu thật sự muốn tạo lại (các .exe cũ sẽ không nhận cập nhật mới nữa).'); process.exit(1); }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.mkdirSync(keyDir, { recursive: true });
  fs.writeFileSync(priv, privateKey.export({ type: 'pkcs8', format: 'pem' }));
  fs.writeFileSync(pub, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('Đã tạo keys/update-private.pem (GIỮ BÍ MẬT) và update-pubkey.pem. Hãy build lại .exe.'); process.exit(0);
}
if (!fs.existsSync(priv)) { console.error('Chưa có keys/update-private.pem. Hãy chép khoá cũ vào thư mục keys; nếu đã mất, chạy "npm run keygen" rồi build và cài lại .exe.'); process.exit(1); }
// Khoá riêng phải khớp khoá công khai nhúng trong .exe, nếu không máy đã cài sẽ từ chối bản cập nhật.
const probe = Buffer.from('taskncalendar');
if (!fs.existsSync(pub) || !crypto.verify(null, probe, fs.readFileSync(pub), crypto.sign(null, probe, fs.readFileSync(priv)))) {
  console.error('keys/update-private.pem không khớp update-pubkey.pem. Chưa ghi gì.'); process.exit(1);
}
if (process.argv[2] === 'check') { console.log('Khoá ký hợp lệ.'); process.exit(0); }
const AdmZip = require('adm-zip');
const out = path.resolve(process.argv[2] || path.join(root, 'updates'));
const ver = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const zip = new AdmZip();
['app-main.js', 'preload.js', 'package.json'].forEach((f) => zip.addLocalFile(path.join(root, f)));
zip.addLocalFolder(path.join(root, 'src'), 'src'); zip.addLocalFolder(path.join(root, 'renderer'), 'renderer');
const buf = zip.toBuffer(), sha = crypto.createHash('sha256').update(buf).digest('hex');
const sig = crypto.sign(null, Buffer.from(`${ver}\n${sha}`), fs.readFileSync(priv)).toString('base64');
fs.mkdirSync(out, { recursive: true });
function publishFile(name, content) {
  const temporary = path.join(out, name + '.' + crypto.randomUUID() + '.tmp');
  fs.writeFileSync(temporary, content);
  fs.renameSync(temporary, path.join(out, name));
}
const file = `update-${ver}.zip`;
publishFile(file, buf);
publishFile('update.json', JSON.stringify({ version: ver, file, sha256: sha, sig }, null, 2));
console.log(`Đã phát hành bản ${ver} → ${out}`);
if (out === path.join(root, 'updates')) announce(out).catch((error) => {
  console.warn('Đã lưu gói Windows. Chưa báo được cho Web/iPad: ' + error.message);
});
