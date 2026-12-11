const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { profile, restart, source, electron } = require('./helpers');

// Thư mục dữ liệu có sẵn bản cập nhật 9.0.0 đã tải; app-main của nó chỉ ghi nhận là đã chạy.
function withUpdate(t) {
  const p = profile(t);
  const dir = p.file(path.join('override', 'v9.0.0'));
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(p.file(path.join('override', 'current.json')), JSON.stringify({ dir: 'v9.0.0' }));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: '9.0.0' }));
  fs.writeFileSync(path.join(dir, 'app-main.js'), 'global.__ran = (global.__ran || 0) + 1;');
  // Mỗi lần gọi là một tiến trình mới; `locked` = đã có bản khác đang chạy.
  const launch = ({ locked = false } = {}) => {
    restart();
    delete require.cache[path.join(dir, 'app-main.js')];
    global.__csBootOk = undefined;
    let quit = false;
    t.mock.method(electron.app, 'requestSingleInstanceLock', () => !locked);
    t.mock.method(electron.app, 'quit', () => { quit = true; });
    source('boot');
    return { quit };
  };
  t.after(() => { delete global.__ran; delete global.__csBootOk; delete global.__csRoot; });
  return { dir, marker: p.file(path.join('override', '.booting')), launch };
}

test('mở lần hai khi đang chạy thì thoát ngay, không gỡ bản cập nhật', (t) => {
  const s = withUpdate(t);
  s.launch();
  global.__csBootOk();
  assert.deepStrictEqual(s.launch({ locked: true }), { quit: true });
  assert.strictEqual(fs.existsSync(s.marker), false);
  assert.strictEqual(global.__ran, 1);
  s.launch();
  assert.ok(fs.existsSync(s.dir));
  assert.strictEqual(global.__ran, 2);
});

test('bấm mở nhiều lần lúc đang khởi động không gỡ bản cập nhật', (t) => {
  const s = withUpdate(t);
  s.launch(); // chưa tải xong cửa sổ: dấu .booting còn
  s.launch({ locked: true });
  assert.ok(fs.existsSync(s.dir));
  assert.ok(fs.existsSync(s.marker));
});

test('bản cập nhật khởi động lỗi vẫn bị gỡ ở lần mở sau', (t) => {
  const s = withUpdate(t);
  s.launch(); // không bao giờ gọi __csBootOk
  s.launch();
  assert.strictEqual(fs.existsSync(s.dir), false);
});
