// Đọc tệp ZIP tối thiểu cho docx, xlsx, pptx (không cần thư viện ngoài).
const zlib = require('zlib');

const MAX_ENTRY = 80 * 1024 * 1024; // chặn tệp nén phình bất thường

function readZip(buffer) {
  let end = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 22 - 65535); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error('Tệp không đúng định dạng hoặc bị hỏng.');
  const count = buffer.readUInt16LE(end + 10);
  let at = buffer.readUInt32LE(end + 16);
  const entries = new Map();
  for (let n = 0; n < count; n++) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('Tệp không đúng định dạng hoặc bị hỏng.');
    const method = buffer.readUInt16LE(at + 10);
    const size = buffer.readUInt32LE(at + 20);
    const nameLength = buffer.readUInt16LE(at + 28);
    const skip = buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    const local = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength);
    entries.set(name, () => {
      const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const data = buffer.subarray(start, start + size);
      if (method === 0) return data;
      if (method !== 8) throw new Error('Kiểu nén không hỗ trợ.');
      return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
    });
    at += 46 + nameLength + skip;
  }
  return entries;
}

module.exports = { readZip };
