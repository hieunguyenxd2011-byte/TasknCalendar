const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { autoUpdate, QUIET_MS } = require('../web/auto-update');

// Trình duyệt giả: đủ sự kiện để điều khiển đồng hồ, thao tác và service worker.
function emitter(extra = {}) {
  const handlers = {};
  return Object.assign(extra, {
    addEventListener: (type, handler) => { (handlers[type] ||= []).push(handler); },
    emit: (type) => { for (const handler of handlers[type] || []) handler(); },
  });
}

function setup({ controller = {} } = {}) {
  const world = { time: 1000000, busy: false, reloads: 0, messages: [], notes: [], updates: 0 };
  world.serviceWorker = emitter({ controller });
  world.registration = emitter({ waiting: null, installing: null, update: async () => { world.updates++; } });
  world.page = emitter({ visibilityState: 'visible' });
  world.target = emitter();
  const timers = [];
  autoUpdate(world.registration, {
    serviceWorker: world.serviceWorker, page: world.page, target: world.target,
    busy: () => world.busy, now: () => world.time, every: (run) => timers.push(run),
    reload: () => { world.reloads++; }, notify: (text) => world.notes.push(text),
  });
  world.tick = (ms = 2000) => { world.time += ms; timers[0](); };
  world.periodic = () => timers[1]();
  world.arrive = () => { // bản mới tải xong và đang chờ
    const next = emitter({ state: 'installing' });
    world.registration.installing = next;
    world.registration.emit('updatefound');
    world.registration.waiting = { postMessage: (message) => world.messages.push(message) };
    next.state = 'installed';
    next.emit('statechange');
  };
  return world;
}

test('bản mới đến lúc chưa chạm gì thì chuyển ngay và tải lại một lần', () => {
  const app = setup();
  app.arrive();
  assert.deepStrictEqual(app.messages, ['skip-waiting']);
  assert.strictEqual(app.notes.length, 1);
  assert.strictEqual(app.reloads, 0, 'chỉ tải lại khi bản mới đã nhận quyền');
  app.serviceWorker.emit('controllerchange');
  app.tick();
  assert.strictEqual(app.reloads, 1);
});

test('đang thao tác hoặc đang mở hộp thì chờ', () => {
  const app = setup();
  app.target.emit('pointerdown');
  app.arrive();
  app.tick(QUIET_MS - 1);
  assert.deepStrictEqual(app.messages, []);
  app.busy = true;
  app.tick(QUIET_MS);
  assert.deepStrictEqual(app.messages, []);
  app.busy = false;
  app.tick();
  assert.deepStrictEqual(app.messages, ['skip-waiting']);

  app.target.emit('keydown'); // gõ tiếp đúng lúc bản mới nhận quyền
  app.serviceWorker.emit('controllerchange');
  assert.strictEqual(app.reloads, 0);
  app.tick(QUIET_MS);
  assert.strictEqual(app.reloads, 1);
});

test('lần cài đầu tiên không tải lại; quay lại ứng dụng thì hỏi bản mới', () => {
  const app = setup({ controller: null });
  app.serviceWorker.emit('controllerchange');
  app.tick();
  assert.strictEqual(app.reloads, 0);

  app.page.visibilityState = 'hidden';
  app.page.emit('visibilitychange');
  app.periodic();
  assert.strictEqual(app.updates, 0);
  app.page.visibilityState = 'visible';
  app.page.emit('visibilitychange');
  app.periodic();
  assert.strictEqual(app.updates, 2);
});

test('service worker đang chờ chỉ nhận quyền khi trang yêu cầu', () => {
  const handlers = {};
  let skipped = 0;
  const self = { addEventListener: (type, handler) => { handlers[type] = handler; }, skipWaiting: () => { skipped++; } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'web', 'sw.js'), 'utf8'), { self, VERSION: 'v', FILES: [] });
  handlers.message({ data: 'khác' });
  assert.strictEqual(skipped, 0);
  handlers.message({ data: 'skip-waiting' });
  assert.strictEqual(skipped, 1);
});
