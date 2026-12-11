'use strict';

const CalaWakeMatch = (() => {
  const frameSize = 256;
  const stride = 160;
  const frequencies = [
    [137, 205], [255, 330], [380, 465], [525, 620],
    [675, 775], [830, 940], [1000, 1115], [1195, 1320],
    [1415, 1555], [1650, 1820], [1950, 2130], [2270, 2470],
    [2630, 2860], [3080, 3390],
  ].map((band) => band.map((hz) => 2 * Math.cos(2 * Math.PI * hz / 8000)));
  const windowing = Float32Array.from({ length: frameSize }, (_, i) =>
    .5 - .5 * Math.cos(2 * Math.PI * i / (frameSize - 1)));

  function signature(chunks) {
    const accumulated = new Float32Array(chunks.length * 320);
    chunks.forEach((chunk, index) => accumulated.set(chunk, index * 320));
    const window = new Float32Array(frameSize), output = [];
    for (let offset = 0; offset + frameSize <= accumulated.length; offset += stride) {
      for (let i = 0; i < frameSize; i++) {
        const j = offset + i;
        window[i] = (accumulated[j] - .94 * (accumulated[j - 1] || 0)) * windowing[i];
      }
      const bands = frequencies.map((band) => {
        let power = 0;
        for (const factor of band) {
          let previous = 0, before = 0;
          for (const value of window) {
            const current = value + factor * previous - before;
            before = previous;
            previous = current;
          }
          power += Math.max(0, previous ** 2 + before ** 2 - factor * previous * before);
        }
        return Math.log1p(power * 128);
      });
      const mean = bands.reduce((sum, value) => sum + value, 0) / bands.length;
      const norm = Math.hypot(...bands.map((value) => value - mean)) || 1;
      output.push(bands.map((value) => Math.round((value - mean) / norm * 100) / 100));
    }
    return output;
  }

  function distance(a, b) {
    if (Math.min(a.length, b.length) / Math.max(a.length, b.length) < .62) return Infinity;
    const band = Math.max(8, Math.abs(a.length - b.length) + 5);
    let previous = new Float32Array(b.length + 1).fill(Infinity);
    previous[0] = 0;
    for (let i = 1; i <= a.length; i++) {
      const current = new Float32Array(previous.length).fill(Infinity);
      for (let j = Math.max(1, i - band); j <= Math.min(b.length, i + band); j++) {
        let similarity = 0;
        for (let k = 0; k < frequencies.length; k++) similarity += a[i - 1][k] * b[j - 1][k];
        current[j] = Math.max(0, 1 - similarity) + Math.min(previous[j], current[j - 1], previous[j - 1]);
      }
      previous = current;
    }
    return previous[b.length] / Math.max(a.length, b.length);
  }

  function matches(attempt, samples) {
    const distances = samples.map((sample) => distance(attempt, sample)).sort((a, b) => a - b);
    const baseline = samples.flatMap((a, i) => samples.slice(i + 1).map((b) => distance(a, b))).sort((a, b) => a - b);
    const limit = Math.max(.13, Math.min(.32, baseline[1] * 1.35 + .035));
    return distances[0] < limit && distances[1] < limit * 1.15;
  }

  const validSample = (sample) => Array.isArray(sample) && sample.length >= 20 && sample.length <= 130 &&
    sample.every((frame) => Array.isArray(frame) && frame.length === frequencies.length &&
      frame.every((value) => Number.isFinite(value) && Math.abs(value) <= 1));
  return { signature, distance, matches, validSample };
})();

if (typeof module === 'object' && module.exports) module.exports = CalaWakeMatch;
