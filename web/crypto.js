// Phần của node:crypto mà logic dùng chung cần đến. randomUUID cần trang chạy qua HTTPS hoặc localhost.
module.exports = { randomUUID: () => globalThis.crypto.randomUUID() };
