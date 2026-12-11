// Đóng gói bản web vào web-dist/: giao diện trong renderer/ cộng backend.js gộp từ logic dùng chung.
// Chạy: node web/build.js
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { signedWindowsRelease } = require('../src/desktop-release');

const root = path.resolve(__dirname, '..');
const ENTRY = 'web/entry.js';
// Mô-đun được thay bằng bản dành cho web.
const REPLACE = {
  'src/store.js': 'web/store.js',
  'src/providers.js': 'web/providers.js',
  'crypto': 'web/crypto.js',
  'node:crypto': 'web/crypto.js',
};

function resolve(from, request) {
  if (REPLACE[request]) return REPLACE[request];
  if (!request.startsWith('.')) throw new Error(`${from}: bản web không có mô-đun "${request}"`);
  let id = path.posix.join(path.posix.dirname(from), request);
  if (!/\.(js|json)$/.test(id)) id += '.js';
  return REPLACE[id] || id;
}

function bundle() {
  const modules = new Map();
  const visit = (id) => {
    if (modules.has(id)) return;
    let source = fs.readFileSync(path.join(root, id), 'utf8').replace(/^﻿/, '');
    if (id === 'package.json') source = `module.exports = ${JSON.stringify({ version: JSON.parse(source).version })};`;
    const requires = {};
    modules.set(id, { source, requires });
    for (const [, request] of source.matchAll(/\brequire\('([^']+)'\)/g)) {
      requires[request] = resolve(id, request);
      visit(requires[request]);
    }
  };
  visit(ENTRY);
  const factories = [...modules].map(([id, { source, requires }]) =>
    `${JSON.stringify(id)}: [${JSON.stringify(requires)}, function (module, exports, require) {\n${source}\n}]`);
  const code = `// Tệp được tạo bởi web/build.js; không sửa trực tiếp.
(() => {
const modules = {
${factories.join(',\n')}
};
const cache = {};
function load(id) {
  if (cache[id]) return cache[id].exports;
  const module = cache[id] = { exports: {} };
  const [requires, factory] = modules[id];
  factory(module, module.exports, (request) => load(requires[request]));
  return module.exports;
}
load(${JSON.stringify(ENTRY)});
})();
`;
  return { code, ids: [...modules.keys()] };
}

// Thẻ để iPhone và Android cài trang lên Màn hình chính.
const HEAD = `<link rel="stylesheet" href="web.css">
<link rel="stylesheet" href="mobile.css">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/icon-180.png">
<meta name="theme-color" content="#0A2127">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Lịch">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
`;
const COPIED = ['web.css', 'mobile.css', 'manifest.webmanifest', 'icons'];

function page(html) {
  const replace = (text, find, added) => {
    if (!text.includes(find)) throw new Error('index.html thiếu: ' + find);
    return text.replace(find, () => added);
  };
  html = replace(html, 'content="width=device-width, initial-scale=1"', 'content="width=device-width, initial-scale=1, viewport-fit=cover"');
  html = replace(html, '</head>', HEAD + '</head>');
  return replace(html, '<script src="recur.js"></script>', '<script src="backend.js"></script>\n<script src="recur.js"></script>');
}

const listFiles = (dir, base = '') => fs.readdirSync(path.join(dir, base), { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? listFiles(dir, base + entry.name + '/') : [base + entry.name]));

// Danh sách tệp cần lưu và mã phiên bản được chèn vào đầu sw.js.
function serviceWorker(out) {
  const files = listFiles(out).filter((file) => file !== 'release-info.json').sort();
  const hash = createHash('sha256');
  for (const file of files) hash.update(file).update(fs.readFileSync(path.join(out, file)));
  const source = fs.readFileSync(path.join(root, 'web', 'sw.js'), 'utf8');
  hash.update(source);
  const list = ['./', ...files.filter((file) => file !== 'index.html')];
  return `const VERSION = '${hash.digest('hex').slice(0, 16)}';\nconst FILES = ${JSON.stringify(list)};\n${source}`;
}

function build(out = path.join(root, 'web-dist')) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'renderer'), out, { recursive: true });
  fs.writeFileSync(path.join(out, 'index.html'), page(fs.readFileSync(path.join(out, 'index.html'), 'utf8')));
  for (const name of COPIED) fs.cpSync(path.join(root, 'web', name), path.join(out, name), { recursive: true });
  fs.writeFileSync(path.join(out, 'backend.js'), bundle().code);
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  let windows;
  try { windows = signedWindowsRelease(path.join(root, 'updates'), fs.readFileSync(path.join(root, 'update-pubkey.pem'))); }
  catch { /* Bản web vẫn dựng được khi không có thư mục cập nhật Windows. */ }
  fs.writeFileSync(path.join(out, 'release-info.json'), JSON.stringify({ app: 'taskncalendar', web: version, ipad: version, windows }, null, 2) + '\n');
  fs.writeFileSync(path.join(out, 'sw.js'), serviceWorker(out));
  return out;
}

module.exports = { bundle, build };
if (require.main === module) console.log('Đã tạo bản web:', build());
