// Bản web chưa kết nối Google và Outlook; thay cho src/providers.js.
const unavailable = () => { throw new Error('Bản web chưa kết nối tài khoản Google và Outlook.'); };
const provider = new Proxy({}, { get: () => unavailable });

module.exports = { google: provider, microsoft: provider };
