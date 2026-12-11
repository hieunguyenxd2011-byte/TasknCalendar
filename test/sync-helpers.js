// Máy chủ đồng bộ chạy ngay trong tiến trình kiểm thử, và thiết bị dùng bản web nạp trong vm.
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { webcrypto } = require('node:crypto');
const { bundle } = require('../web/build');

const { code } = bundle();
const load = (file) => import(pathToFileURL(path.join(__dirname, '..', 'server', file)).href);
const plain = (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value)));
const SERVER = 'https://lich.test';
const KEY = 'khoa-thiet-lap-chi-dung-khi-kiem-thu';

async function createServer(env = {}) {
  const [{ default: worker }, { createDatabase }] = await Promise.all([load('worker.mjs'), load('d1-sqlite.mjs')]);
  const server = {
    env: { DB: createDatabase(), ASSETS: { fetch: async () => new Response('tệp tĩnh') }, SETUP_KEY: KEY, ...env },
    requests: [],
    fetch: async (url, init) => {
      server.requests.push({ url, init });
      return worker.fetch(new Request(url, init), server.env);
    },
    async api(pathname, { method = 'GET', body, token, headers } = {}) {
      const response = await server.fetch(SERVER + pathname, {
        method,
        headers: headers || { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: typeof body === 'string' ? body : body && JSON.stringify(body),
      });
      return { status: response.status, body: await response.json() };
    },
    pair: async (name = 'Máy') => (await server.api('/api/pair', { method: 'POST', body: { key: KEY, name } })).body,
    records: async () => (await server.env.DB.prepare('SELECT collection, id, value, clock, author FROM records ORDER BY collection, id').all()).results,
    newDatabase() { server.env.DB = createDatabase(); },
  };
  return server;
}

function memory() {
  const values = new Map();
  return {
    values,
    get: async (key) => values.get(key) ?? null,
    write: async (entries) => { for (const [key, value] of Object.entries(entries)) if (value === null) values.delete(key); else values.set(key, value); },
  };
}

// Một thiết bị: bản web đầy đủ với kho riêng; offline = true thì mọi yêu cầu mạng thất bại.
function createDevice(server, storage = memory()) {
  const context = vm.createContext({ crypto: webcrypto, structuredClone, URL });
  vm.runInContext(code, context);
  const device = { storage, offline: false, changes: 0 };
  device.backend = context.TncWeb.createBackend({
    storage, platform: {}, version: '0.0.0',
    send: async (url, init) => { if (device.offline) throw new Error('mất mạng'); return server.fetch(url, init); },
  });
  device.backend.onLocalSync(() => { device.changes++; });
  device.call = async (channel, ...args) => plain(await device.backend.invoke(channel, ...args));
  device.local = async () => (await device.call('state:get')).local;
  device.sync = () => device.call('cloud:run');
  device.join = (extra = { key: KEY }) => device.call('cloud:connect', { server: SERVER, name: 'Máy thử', ...extra });
  return device;
}

// Dữ liệu không phụ thuộc thứ tự, để so giữa các thiết bị.
const sorted = (local) => Object.fromEntries(['calendars', 'events', 'taskLists', 'tasks']
  .map((key) => [key, [...local[key]].sort((a, b) => a.id.localeCompare(b.id))]));

module.exports = { createServer, createDevice, memory, sorted, plain, SERVER, KEY };
