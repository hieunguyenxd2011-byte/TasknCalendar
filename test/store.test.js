const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { profile, restart, source, event } = require('./helpers');

// Lưu hai lần để có cả data.json và bản dự phòng chứa sự kiện "a".
function seed() {
  const store = source('src/store');
  store.load().local.events.push(event('a'));
  store.save();
  store.save();
  restart();
}
const ids = (data) => data.local.events.map((item) => item.id);

test('lần chạy đầu tiên dùng dữ liệu mặc định, không báo khôi phục', (t) => {
  profile(t);
  const store = source('src/store');
  assert.deepStrictEqual(ids(store.load()), []);
  assert.strictEqual(store.recovery(), null);
});

test('mỗi lần lưu giữ lại bản trước đó', (t) => {
  const p = profile(t);
  const store = source('src/store');
  store.load().local.events.push(event('a'));
  store.save();
  store.load().local.events.push(event('b'));
  store.save();
  assert.deepStrictEqual(ids(p.json('data.json')), ['a', 'b']);
  assert.deepStrictEqual(ids(p.json('data.json.bak')), ['a']);
});

for (const [label, damaged] of [['cắt cụt', '{"local":{"events":[{"id":"x"'], ['rỗng', ''], ['sai cấu trúc', '{"local":{"events":{}}}'], ['null', 'null']]) {
  test(`data.json ${label}: khôi phục từ bản dự phòng và giữ tệp hỏng`, (t) => {
    const p = profile(t);
    seed();
    fs.writeFileSync(p.file('data.json'), damaged);
    const store = source('src/store');
    assert.deepStrictEqual(ids(store.load()), ['a']);
    assert.deepStrictEqual(ids(p.json('data.json')), ['a']);
    const info = store.recovery();
    assert.strictEqual(info.restored, true);
    assert.strictEqual(info.damaged.length, 1);
    assert.strictEqual(fs.readFileSync(info.damaged[0], 'utf8'), damaged);
  });
}

test('data.json hỏng và không có bản dự phòng: tệp cũ vẫn còn sau khi lưu', (t) => {
  const p = profile(t);
  fs.writeFileSync(p.file('data.json'), 'du-lieu-quan-trong');
  const store = source('src/store');
  store.load();
  store.save();
  store.save();
  const info = store.recovery();
  assert.strictEqual(info.restored, false);
  assert.strictEqual(fs.readFileSync(info.damaged[0], 'utf8'), 'du-lieu-quan-trong');
});

test('cả hai tệp đều hỏng: giữ cả hai', (t) => {
  const p = profile(t);
  fs.writeFileSync(p.file('data.json'), 'hong-1');
  fs.writeFileSync(p.file('data.json.bak'), 'hong-2');
  const store = source('src/store');
  store.load();
  assert.deepStrictEqual(store.recovery().damaged.map((file) => fs.readFileSync(file, 'utf8')), ['hong-1', 'hong-2']);
});

test('mất data.json: khôi phục từ bản dự phòng', (t) => {
  const p = profile(t);
  seed();
  fs.rmSync(p.file('data.json'));
  const store = source('src/store');
  assert.deepStrictEqual(ids(store.load()), ['a']);
  assert.strictEqual(store.recovery().restored, true);
});

test('không đọc được tệp: báo lỗi và không ghi đè gì', (t) => {
  const p = profile(t);
  fs.mkdirSync(p.file('data.json')); // đọc thư mục gây lỗi khác ENOENT, như tệp đang bị khoá
  const store = source('src/store');
  assert.throws(() => store.load());
  assert.throws(() => store.load());
  assert.deepStrictEqual(p.files(), ['data.json']);
});

test('tệp có BOM vẫn đọc được', (t) => {
  const p = profile(t);
  fs.writeFileSync(p.file('data.json'), '﻿' + JSON.stringify({ local: { events: [event('a')] } }));
  const store = source('src/store');
  assert.deepStrictEqual(ids(store.load()), ['a']);
  assert.strictEqual(store.recovery(), null);
});

test('khôi phục khi đang đồng bộ: lấy lại cả thay đổi đã gửi lên thư mục đồng bộ', async (t) => {
  const p = profile(t);
  const shared = p.file('shared');
  let store = source('src/store');
  let sync = source('src/local-sync').createLocalSync(store, () => {});
  await sync.connect(shared);
  store.load().local.events.push(event('a'));
  store.save();
  store.load().local.events.push(event('b'));
  store.save();
  await sync.run();
  const oldDevice = store.load().localSync.device;
  restart();
  fs.writeFileSync(p.file('data.json'), 'hong');
  store = source('src/store');
  sync = source('src/local-sync').createLocalSync(store, () => {});
  assert.deepStrictEqual(ids(store.load()), ['a']);
  assert.notStrictEqual(store.load().localSync.device, oldDevice);
  await sync.run();
  assert.deepStrictEqual(ids(store.load()).sort(), ['a', 'b']);
});
