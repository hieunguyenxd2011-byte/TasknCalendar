const test = require('node:test');
const assert = require('node:assert');
const { createBackground } = require('../src/tray');

function setup({ closeToTray = true, brokenTray = false } = {}) {
  const handlers = {}, log = [];
  const settings = { closeToTray };
  class Tray {
    constructor() { if (brokenTray) throw new Error('no tray'); log.push('tray'); }
    setToolTip() {} setContextMenu(menu) { this.constructor.menu = menu; } on() {}
    displayBalloon() { log.push('balloon'); }
    destroy() { log.push('destroy'); }
  }
  const window = {
    on: (name, fn) => { handlers[name] = fn; }, isDestroyed: () => false, isMinimized: () => false,
    show: () => log.push('show'), focus: () => {}, hide: () => log.push('hide'),
  };
  const app = { on: (name, fn) => { handlers[name] = fn; }, quit: () => { handlers['before-quit'](); log.push('quit'); } };
  const background = createBackground({
    app, Tray, Menu: { buildFromTemplate: (items) => items }, nativeImage: { createFromPath: () => ({}) },
    store: { load: () => ({ settings }), save: () => log.push('save') }, iconPath: 'icon.ico',
  });
  background.attach(window);
  const close = () => { let prevented = false; handlers.close({ preventDefault: () => { prevented = true; } }); return prevented; };
  return { background, handlers, log, settings, close, Tray };
}

test('đóng cửa sổ chỉ ẩn xuống khay và giải thích một lần', () => {
  const s = setup();
  assert.strictEqual(s.close(), true);
  assert.strictEqual(s.close(), true);
  assert.deepStrictEqual(s.log, ['tray', 'hide', 'balloon', 'save', 'hide']);
});

test('chọn Thoát ở khay thì đóng hẳn', () => {
  const s = setup();
  s.Tray.menu.find((item) => item.label === 'Thoát').click();
  assert.strictEqual(s.close(), false);
});

test('lệnh thoát từ nơi khác và tắt máy không bị chặn', () => {
  for (const name of ['before-quit', 'session-end']) {
    const s = setup();
    s.handlers[name]();
    assert.strictEqual(s.close(), false, name);
  }
});

test('tắt tuỳ chọn thì gỡ biểu tượng và đóng như thường; bật lại thì tạo lại', () => {
  const s = setup();
  s.settings.closeToTray = false;
  s.background.sync();
  assert.strictEqual(s.close(), false);
  s.settings.closeToTray = true;
  s.background.sync();
  assert.strictEqual(s.close(), true);
  assert.deepStrictEqual(s.log.slice(0, 3), ['tray', 'destroy', 'tray']);
});

test('không tạo được biểu tượng thì đóng cửa sổ vẫn thoát', (t) => {
  t.mock.method(console, 'warn', () => {});
  const s = setup({ brokenTray: true });
  assert.strictEqual(s.close(), false);
});

test('mở lại hiện cửa sổ', () => {
  const s = setup();
  s.background.show();
  assert.ok(s.log.includes('show'));
});
