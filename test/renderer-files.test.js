const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const renderer = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
const app = scripts.filter((name) => name.startsWith('app/'));

test('index.html nạp đủ mọi tệp trong renderer/app, start.js sau cùng', () => {
  const onDisk = fs.readdirSync(path.join(renderer, 'app')).map((name) => 'app/' + name);
  assert.deepStrictEqual([...app].sort(), onDisk.sort());
  assert.strictEqual(scripts.at(-1), 'app/start.js');
});

test('các tệp giao diện dùng chung phạm vi toàn cục mà không khai báo trùng tên', () => {
  const source = app.map((name) => fs.readFileSync(path.join(renderer, name), 'utf8')).join('\n');
  assert.doesNotThrow(() => new vm.Script(source));
});

test('lịch Ngày tách các thẻ trùng giờ và chỉ nới vào cột trống', () => {
  const source = fs.readFileSync(path.join(renderer, 'app/time-grid.js'), 'utf8');
  const layout = vm.runInNewContext(source + '\nlayoutColumns', {
    MINUTE: 60000, ResizeObserver: class {}, setInterval() {},
    window: { api: { platform: 'desktop' }, addEventListener() {} }, document: { addEventListener() {} }
  });
  const minute = 60000, minDuration = 25 * minute;
  const segment = (name, s, e) => ({ name, s: s * minute, e: e * minute });
  const cards = layout([
    segment('long', 0, 540), segment('early', 0, 150),
    segment('mid', 270, 420), segment('shorter', 270, 360),
    segment('same end', 450, 540), segment('tiny', 540, 545),
    segment('next', 545, 610), segment('separate', 660, 720)
  ], minDuration);
  for (const [i, a] of cards.entries()) {
    for (const b of cards.slice(i + 1)) {
      if (b.s >= Math.max(a.e, a.s + minDuration)) continue;
      assert.ok(a.col + a.span <= b.col || b.col + b.span <= a.col, a.name + ' / ' + b.name);
    }
  }
  const byName = Object.fromEntries(cards.map((card) => [card.name, card]));
  assert.equal(byName.long.cols, 3);
  assert.equal(byName.early.span, 2);
  assert.equal(byName['same end'].span, 2);
  assert.equal(byName.separate.cols, 1);
  const week = layout([
    segment('long', 0, 540), segment('mid', 270, 420),
    segment('shorter', 270, 360), segment('same end', 450, 540)
  ], 0, minDuration);
  const weekByName = Object.fromEntries(week.map((card) => [card.name, card]));
  assert.equal(weekByName['same end'].cols, 3);
  assert.equal(weekByName['same end'].span, 2);
  assert.equal(weekByName.mid.span, 1);
  const shortOverlap = layout([
    segment('long', 0, 540), segment('early', 0, 100),
    segment('tiny', 96, 99), segment('next', 101, 150)
  ], 0, minDuration).find((card) => card.name === 'next');
  assert.equal(shortOverlap.span, 1);
  const shortSubtask = { ...segment('short child', 90, 105), minDuration: 60 * minute };
  const visualOverlap = layout([shortSubtask, segment('starts before child card ends', 120, 145)]);
  assert.deepEqual(Array.from(visualOverlap, (card) => card.col), [0, 1]);
  const sameEnd = layout([segment('long', 0, 540), segment('same end', 450, 540)]);
  assert.deepEqual(Array.from(sameEnd, ({ col, span }) => [col, span]), [[0, 1], [1, 1]]);
});
