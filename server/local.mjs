// Chạy máy chủ đồng bộ ngay trên máy này để thử (không cần Cloudflare): npm run server
// Dùng SQLite có sẵn trong Node thay cho D1. Chỉ nghe trên 127.0.0.1.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import worker from './worker.mjs';
import { createDatabase } from './d1-sqlite.mjs';

const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// Phục vụ tệp tĩnh như ASSETS của Workers.
function assets(root) {
  return {
    async fetch(request) {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const file = path.join(root, pathname === '/' ? 'index.html' : pathname);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Không tìm thấy', { status: 404 });
      return new Response(fs.readFileSync(file), { headers: { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' } });
    },
  };
}

export function listen({ port, env }) {
  const server = http.createServer(async (incoming, outgoing) => {
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of incoming) {
        size += chunk.length;
        if (size > 2000000) { outgoing.writeHead(413).end(); return; }
        chunks.push(chunk);
      }
      const request = new Request('http://localhost' + incoming.url, {
        method: incoming.method, headers: incoming.headers,
        body: ['GET', 'HEAD'].includes(incoming.method) ? undefined : Buffer.concat(chunks),
      });
      const response = await worker.fetch(request, env);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
    } catch (error) {
      console.error(error);
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end();
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

export { assets, createDatabase };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const { build } = createRequire(import.meta.url)('../web/build.js');
  const key = process.env.SETUP_KEY || randomBytes(24).toString('base64url');
  const port = Number(process.env.PORT) || 4180;
  const database = createDatabase(path.join(here, 'local.sqlite'));
  await listen({ port, env: { DB: database, ASSETS: assets(build()), SETUP_KEY: key } });
  console.log(`Máy chủ thử: http://localhost:${port}  (Ctrl+C để dừng)`);
  if (!process.env.SETUP_KEY) console.log(`Khoá thiết lập cho lần chạy này: ${key}`);
}
