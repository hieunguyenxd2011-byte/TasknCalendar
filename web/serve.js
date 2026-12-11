// Chạy thử bản web trên máy này: node web/serve.js → http://localhost:4173
// Chỉ nghe trên máy này (127.0.0.1); không dùng làm máy chủ thật.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { build } = require('./build');

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const root = build();
const port = Number(process.env.PORT) || 4173;

module.exports = http.createServer((request, response) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
  catch { response.writeHead(400).end(); return; }
  const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
  if (!file.startsWith(root + path.sep)) { response.writeHead(403).end(); return; }
  fs.readFile(file, (error, body) => {
    if (error) { response.writeHead(404).end('Không tìm thấy'); return; }
    response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    response.end(body);
  });
}).listen(port, '127.0.0.1', () => console.log(`Bản web: http://localhost:${port}  (Ctrl+C để dừng)`));
