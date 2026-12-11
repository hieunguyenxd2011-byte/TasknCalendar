// Đọc tài liệu và tìm kiếm chạy ở luồng riêng để cửa sổ không bị đứng.
const { parentPort, workerData } = require('worker_threads');
const { createLibrary } = require('./library');

const library = createLibrary(workerData.dir, { warmup: true });

parentPort.on('message', ({ id, method, args }) => {
  Promise.resolve()
    .then(() => {
      // Quét lâu: trả lời ngay, giao diện hỏi tiến độ bằng info.
      if (method === 'scan') { void library.scan(...args).catch((error) => console.warn('[knowledge]', error.message)); return library.info(); }
      return library[method](...args);
    })
    .then((result) => parentPort.postMessage({ id, result }), (error) => parentPort.postMessage({ id, error: error.message }));
});
