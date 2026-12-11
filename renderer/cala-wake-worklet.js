// Gửi các khối 40 ms ở 8 kHz, chỉ vào renderer của thiết bị.
class CalaWakeInput extends AudioWorkletProcessor {
  sum = 0;
  count = 0;
  phase = 0;
  frame = new Float32Array(320);
  offset = 0;

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;
    for (const value of channel) {
      this.sum += value;
      this.count++;
      this.phase += 8000;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      this.frame[this.offset++] = this.sum / this.count;
      this.sum = this.count = 0;
      if (this.offset === this.frame.length) {
        this.port.postMessage(this.frame, [this.frame.buffer]);
        this.frame = new Float32Array(320);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('cala-wake-input', CalaWakeInput);
