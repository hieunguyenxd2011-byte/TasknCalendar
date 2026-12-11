const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createAutoRestart, newer, QUIET_MS } = require('../src/auto-restart');

const prompt = (title, message = '') => ({ title, message, buttons: ['Khởi động lại ngay', 'Để sau'] });
const source = () => prompt('Cập nhật mã nguồn', 'Có mã nguồn mới.');

function setup(t, { marker, now = () => 1000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'auto-restart-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const version = (value) => fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ version: value }));
  version('1.0.0');
  if (marker) fs.writeFileSync(path.join(dir, 'auto-restart.json'), JSON.stringify(marker));
  const world = { asked: 0, relaunched: 0, quit: 0, ticks: 0, state: { busy: false, idle: QUIET_MS }, visible: true, ran: [] };
  const dialog = { showMessageBox: async () => { world.asked++; return { response: 0 }; } };
  const win = {
    isDestroyed: () => false, isVisible: () => world.visible, isMinimized: () => false, isMaximized: () => false,
    isFocused: () => false, getNormalBounds: () => ({ x: 1, y: 2, width: 900, height: 600 }),
    webContents: { executeJavaScript: async (code) => { world.ran.push(code); return code === 'restartState()' ? world.state : undefined; } },
  };
  const app = { relaunch: () => world.relaunched++, quit: () => world.quit++ };
  const auto = createAutoRestart({ app, dialog, userData: dir, root: dir, getWindow: () => win, now, every: () => ++world.ticks, stop: () => {} });
  auto.intercept();
  return { world, dialog, auto, version, dir };
}

test('so phiên bản theo số', () => {
  assert.ok(newer('1.3.10', '1.3.9'));
  assert.ok(!newer('1.3.9', '1.3.9'));
  assert.ok(!newer('', '1.0.0'));
});

test('có bản mới thì không hỏi, chờ rảnh rồi mới khởi động lại', async (t) => {
  const { world, dialog, auto, version, dir } = setup(t);
  version('1.0.1');
  assert.deepStrictEqual(await dialog.showMessageBox({}, source()), { response: 1 });
  assert.deepStrictEqual([world.asked, world.ticks], [0, 1]);
  assert.deepStrictEqual(world.ran, ['announceRestart()']);
  world.state = { busy: true, idle: QUIET_MS * 10 };
  await auto.tick();
  world.state = { busy: false, idle: QUIET_MS - 1 };
  await auto.tick();
  assert.strictEqual(world.relaunched, 0);
  world.state = { busy: false, idle: QUIET_MS };
  await auto.tick();
  assert.deepStrictEqual([world.relaunched, world.quit], [1, 1]);
  assert.strictEqual(world.ran.at(-1), 'saveView()', 'ghi lại màn hình đang đứng trước khi thoát');
  const marker = JSON.parse(fs.readFileSync(path.join(dir, 'auto-restart.json'), 'utf8'));
  assert.deepStrictEqual([marker.version, marker.window.hidden], ['1.0.1', false]);
});

test('cửa sổ đang ẩn thì không cần chờ ngừng tay nhưng vẫn giữ việc đang làm dở', async (t) => {
  const { world, dialog, auto } = setup(t);
  await dialog.showMessageBox(prompt('Cập nhật', 'Đã có phiên bản 1.2.0'));
  world.visible = false;
  world.state = { busy: true, idle: 0 };
  await auto.tick();
  assert.strictEqual(world.relaunched, 0);
  world.state = { busy: false, idle: 0 };
  await auto.tick();
  assert.strictEqual(world.relaunched, 1);
});

test('mã sửa dở chưa tăng phiên bản thì bỏ qua; hộp hỏi khác vẫn hiện', async (t) => {
  const { world, dialog } = setup(t);
  assert.deepStrictEqual(await dialog.showMessageBox({}, source()), { response: 1 });
  assert.deepStrictEqual([world.asked, world.ticks], [0, 0]);
  await dialog.showMessageBox({}, { title: 'Nhập dữ liệu', buttons: ['Gộp'] });
  assert.strictEqual(world.asked, 1);
});

test('đã khởi động lại cho bản đó mà vẫn chạy bản cũ thì hỏi như trước, không lặp', async (t) => {
  const { world, dialog } = setup(t, { marker: { version: '1.0.1' } });
  await dialog.showMessageBox(prompt('Cập nhật', 'Đã có phiên bản 1.0.1'));
  assert.deepStrictEqual([world.asked, world.ticks], [1, 0]);
});

test('khôi phục trạng thái cửa sổ đúng một lần và chỉ ngay sau khi tự khởi động lại', (t) => {
  const state = { hidden: true };
  const fresh = setup(t, { marker: { version: '1.0.0', at: 500, window: state } });
  assert.deepStrictEqual(fresh.auto.resume(), state);
  assert.strictEqual(fresh.auto.resume(), null);
  const old = setup(t, { marker: { version: '1.0.0', at: 500, window: state }, now: () => 10 * 60 * 1000 });
  assert.strictEqual(old.auto.resume(), null);
});
