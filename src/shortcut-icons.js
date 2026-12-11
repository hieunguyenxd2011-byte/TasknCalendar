const { createHash } = require('node:crypto');
const dns = require('node:dns');
const fs = require('node:fs/promises');
const https = require('node:https');
const { BlockList, isIP } = require('node:net');
const path = require('node:path');

const imageLimit = 160 * 1024;
const htmlLimit = 320 * 1024;
const cacheDay = 86400000;
const restricted = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3],
]) restricted.addSubnet(address, prefix, 'ipv4');
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) {
  restricted.addSubnet(address, prefix, 'ipv6');
}
const globalIPv6 = new BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');

function publicLookup(host, options, callback) {
  dns.lookup(host, { all: true }, (error, addresses) => {
    if (error) return callback(error);
    const usable = addresses.filter(({ address, family }) =>
      (family === 4 || (family === 6 && globalIPv6.check(address, 'ipv6'))) &&
      (!options.family || family === options.family) && !restricted.check(address, 'ipv' + family));
    if (!usable.length) return callback(new Error('Địa chỉ favicon không công khai.'));
    if (options.all) return callback(null, usable);
    callback(null, usable[0].address, usable[0].family);
  });
}

function publicUrl(value, base) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value, base);
    const host = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.port || url.username || url.password ||
        !host.includes('.') || host.endsWith('.local') || isIP(host)) return null;
    url.hash = '';
    return url;
  } catch { return null; }
}

function download(url, { limit, signal, partial }, redirects = 3) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, {
      agent: false, lookup: publicLookup, signal, headers: { 'Accept-Encoding': 'identity' },
    }, (response) => {
      const code = response.statusCode;
      if ([301, 302, 303, 307, 308].includes(code)) {
        response.destroy();
        const target = publicUrl(response.headers.location, url);
        if (!target || !redirects) return reject(new Error('Chuyển hướng favicon không hợp lệ.'));
        return resolve(download(target, { limit, signal, partial }, redirects - 1));
      }
      if (code !== 200) { response.destroy(); return reject(new Error('Không tìm được favicon.')); }
      let length = 0;
      const chunks = [];
      const finish = () => resolve({ url, body: Buffer.concat(chunks) });
      response.on('error', reject);
      response.on('end', finish);
      response.on('data', (chunk) => {
        if (length + chunk.length > limit) {
          if (partial) { chunks.push(chunk.subarray(0, limit - length)); finish(); }
          else reject(new Error('Ảnh favicon quá lớn.'));
          response.destroy();
          return;
        }
        chunks.push(chunk);
        length += chunk.length;
      });
    });
    request.on('error', reject);
  });
}

function iconLinks(html, pageUrl) {
  const content = html.replace(/<!--[\s\S]*?-->/g, '');
  const ordered = [[], []];
  for (const [tag] of content.matchAll(/<link\s+(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attrs = {};
    for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      const key = m[1].toLowerCase();
      if (key === 'rel' || key === 'href') attrs[key] = m[2] ?? m[3] ?? m[4];
    }
    const relation = attrs.rel?.toLowerCase().split(/\s+/) || [];
    const priority = relation.includes('icon') ? 0 : relation.some((token) => token.startsWith('apple-touch-icon')) ? 1 : -1;
    const url = priority < 0 ? null : publicUrl(attrs.href?.replace(/&amp;/gi, '&'), pageUrl);
    if (url) ordered[priority].push(url.href);
  }
  return [...new Set(ordered.flat())].slice(0, 4);
}

function iconData(body) {
  let type;
  if (body.length >= 24 && body.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' &&
      body.readUInt32BE(16) <= 512 && body.readUInt32BE(20) <= 512) type = 'png';
  else if (body.length >= 22 && body.readUInt32LE(0) === 0x00010000) type = 'x-icon';
  else if (body.length >= 13 && /^GIF8[79]a/.test(body.subarray(0, 6).toString()) &&
      body.readUInt16LE(6) <= 512 && body.readUInt16LE(8) <= 512) type = 'gif';
  else {
    const text = body.toString('utf8').trimStart().replace(/^<\?xml[^>]*>\s*/i, '');
    if (/^<svg[\s>]/i.test(text) && !/<!DOCTYPE|<script\b/i.test(text)) type = 'svg+xml';
  }
  return type ? 'data:image/' + type + ';base64,' + body.toString('base64') : null;
}

async function discover(url, request) {
  const signal = AbortSignal.timeout(6000);
  url.search = '';
  const page = await request(url, { limit: htmlLimit, signal, partial: true }).catch(() => null);
  const links = page ? iconLinks(page.body.toString('utf8'), page.url) : [];
  links.push(new URL('/favicon.ico', (page?.url || url).origin).href);
  for (const link of new Set(links)) {
    if (signal.aborted) break;
    const image = await request(new URL(link), { limit: imageLimit, signal }).catch(() => null);
    const icon = image && iconData(image.body);
    if (icon) return icon;
  }
  return null;
}

function createShortcutIconLookup(cacheDir, request = download) {
  const pending = new Map();
  const queue = [];
  let active = 0;
  function startNext() {
    while (active < 3 && queue.length) {
      active++;
      void queue.shift()().finally(() => { active--; startNext(); });
    }
  }
  async function readOrFetch(url) {
    const id = createHash('sha256').update(url.href).digest('hex');
    const file = path.join(cacheDir, id + '.json');
    try {
      const cached = JSON.parse(await fs.readFile(file, 'utf8'));
      const valid = cached.icon === null || /^data:image\/(?:png|x-icon|gif|svg\+xml);base64,[a-z0-9+/=]+$/i.test(cached.icon);
      if (valid && Date.now() - cached.saved < (cached.icon ? 30 * cacheDay : 15 * 60000)) return cached.icon;
    } catch { /* Bộ nhớ đệm có thể chưa tồn tại. */ }
    const icon = await discover(url, request);
    try {
      await fs.mkdir(cacheDir, { recursive: true });
      await fs.writeFile(file + '.tmp', JSON.stringify({ saved: Date.now(), icon }));
      await fs.rename(file + '.tmp', file);
    } catch { /* Icon vẫn dùng được trong phiên này. */ }
    return icon;
  }
  return (value) => {
    const url = publicUrl(value);
    if (!url) return Promise.resolve(null);
    url.search = '';
    const key = url.href;
    if (!pending.has(key)) {
      const run = new Promise((resolve) => {
        queue.push(async () => resolve(await readOrFetch(url).catch(() => null)));
      }).finally(() => pending.delete(key));
      pending.set(key, run);
      startNext();
    }
    return pending.get(key);
  };
}

module.exports = { createShortcutIconLookup };
