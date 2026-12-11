const test = require('node:test');
const assert = require('node:assert');
const { profile, source, event } = require('./helpers');

const full = event('', {
  location: 'Phòng A', description: 'Ghi chú', color: '#d50000', reminders: [15, 60],
  attendees: ['a@example.com'], busy: 'free', visibility: 'private',
});

test('hoàn tác xoá đưa lại đúng sự kiện cục bộ với mọi thuộc tính', async (t) => {
  const p = profile(t);
  const events = source('src/eventsvc');
  const store = source('src/store');
  const saved = await events.save({ ...full, id: undefined });
  const original = structuredClone(store.load().local.events[0]);
  await events.remove(saved);
  assert.strictEqual(store.load().local.events.length, 0);
  events.restore(original);
  assert.deepStrictEqual(p.json('data.json').local.events, [original]);
});

test('hoàn tác hai lần không tạo bản trùng', (t) => {
  profile(t);
  const events = source('src/eventsvc');
  events.restore(event('a'));
  events.restore(event('a'));
  assert.strictEqual(source('src/store').load().local.events.length, 1);
});

test('từ chối dữ liệu thiếu hoặc không phải lịch cục bộ', (t) => {
  profile(t);
  const events = source('src/eventsvc');
  for (const bad of [null, { ...event('a'), accountId: 'google-1' }, { ...event('a'), start: '' }, { ...event('a'), id: undefined }]) {
    assert.throws(() => events.restore(bad), /Không khôi phục được/);
  }
});

test('khôi phục sau khi xoá được đồng bộ sang máy khác', async (t) => {
  const p = profile(t);
  const events = source('src/eventsvc');
  const store = source('src/store');
  await source('src/local-sync').createLocalSync(store, () => {}).connect(p.file('shared'));
  const original = events.restore(event('a'));
  await events.remove(original);
  events.restore(original);
  const record = store.load().localSync.records.find((row) => row.id === 'a');
  assert.deepStrictEqual(record.value, original);
});
