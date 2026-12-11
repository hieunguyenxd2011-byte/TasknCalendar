const test = require('node:test');
const assert = require('node:assert/strict');
const { signature, distance, matches, validSample } = require('../renderer/cala-wake-match');

function sample(order, variation = 0, pace = 1) {
  const tones = [[330, 940, 1820], [255, 620, 2470], [205, 775, 1555]];
  const section = Math.round(8 * pace) * 320;
  return signature(Array.from({ length: 3 * section / 320 }, (_, block) =>
    Float32Array.from({ length: 320 }, (_, i) => {
      const at = block * 320 + i, letter = Math.floor(at / section), t = at / 8000;
      const envelope = Math.sin(Math.PI * (at % section) / section);
      return envelope * tones[order[letter]].reduce((sum, hz, j) => sum + .045 *
        Math.sin(2 * Math.PI * (hz + variation * (j + 1)) * t), 0);
    })));
}

test('câu gọi cục bộ nhận được mẫu tương tự dù khác nhịp và cao độ nhẹ', () => {
  const models = [sample([0, 1, 2]), sample([0, 1, 2], 2), sample([0, 1, 2], -2, 1.2)];
  assert(models.every(validSample));
  assert(matches(sample([0, 1, 2], 3, 1.12), models));
  assert(!matches(sample([2, 1, 0], 0), models));
  assert(!matches(signature(Array.from({ length: 24 }, () => new Float32Array(320))), models));
  assert.equal(distance(models[0].slice(0, 10), models[0]), Infinity);
});
