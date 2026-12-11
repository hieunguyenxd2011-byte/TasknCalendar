// Máy chủ đồng bộ chạy trên Cloudflare Workers: phục vụ bản web (ASSETS) và /api/*, lưu vào D1 (DB).
// Một người dùng, nhiều thiết bị. SETUP_KEY (bí mật của Worker) dùng để ghép thiết bị đầu tiên.
import records from '../src/records.js';
import { WINDOWS_RELEASE_SCHEMA, recordWindowsRelease, latestReleaseInfo } from './windows-release.mjs';
import { calendarDraft, validDraftInput, DraftError } from './ai-draft.mjs';
import { calaVoiceAnswer, validVoiceOffer } from './ai-voice.mjs';
import { askCala, validAskInput } from './ai-ask.mjs';
import { PUSH_SCHEMA, validSubscription, validItems, validPrefs, serverKeys, sendTest, sendDue } from './push.mjs';

const { validRecord, keyOf } = records;
const MAX_BODY = 1200000;
const MAX_CHANGES = 200;
const MAX_VALUE = 256000;
const PAGE = 200;
const CODE_MINUTES = 10;
const FAILURE_LIMIT = 10;
const FAILURE_WINDOW = 15 * 60 * 1000;
const SETUP_KEY_LENGTH = 24;
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // bỏ ký tự dễ nhầm: I L O 0 1

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), epoch TEXT NOT NULL, seq INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS records (collection TEXT NOT NULL, id TEXT NOT NULL, value TEXT, clock INTEGER NOT NULL, author TEXT, seq INTEGER NOT NULL, PRIMARY KEY (collection, id))',
  'CREATE INDEX IF NOT EXISTS records_seq ON records (seq)',
  'CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, seen INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS codes (code TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS failures (time INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ai_usage (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, requests INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ai_voice_usage (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, requests INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS ai_ask_usage (id INTEGER PRIMARY KEY CHECK (id = 1), day TEXT NOT NULL, requests INTEGER NOT NULL)',
  // Hình linh vật dùng chung, để riêng khỏi cài đặt nhắc việc cho máy bản cũ không ghi đè.
  'CREATE TABLE IF NOT EXISTS shared_mascot (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)',
  WINDOWS_RELEASE_SCHEMA,
  ...PUSH_SCHEMA,
];

// Cùng quy tắc với merge() trong src/records.js; mỗi dòng nhận một số thứ tự riêng.
const UPSERT = `INSERT INTO records (collection, id, value, clock, author, seq)
SELECT json_extract(j.value, '$.collection'), json_extract(j.value, '$.id'), json_extract(j.value, '$.value'),
       json_extract(j.value, '$.clock'), json_extract(j.value, '$.author'), (SELECT seq FROM meta) - ? + 1 + j.key
FROM json_each(?) AS j WHERE true
ON CONFLICT (collection, id) DO UPDATE SET value = excluded.value, clock = excluded.clock, author = excluded.author, seq = excluded.seq
WHERE excluded.clock > records.clock
   OR (excluded.clock = records.clock AND excluded.author > records.author)
   OR (excluded.clock = 0 AND records.clock = 0 AND COALESCE(excluded.value, 'null') > COALESCE(records.value, 'null'))`;

class Failure extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const reply = (body, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

const hex = (bytes) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (text) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const randomToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
function randomCode(length = 8) {
  let code = '';
  const limit = 256 - (256 % CODE_LETTERS.length);
  while (code.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < limit && code.length < length) code += CODE_LETTERS[byte % CODE_LETTERS.length];
    }
  }
  return code;
}

const prepared = new WeakMap();
function prepare(db) {
  if (!prepared.has(db)) {
    const task = db.batch([
      ...SCHEMA.map((sql) => db.prepare(sql)),
      db.prepare('INSERT OR IGNORE INTO meta (id, epoch, seq) VALUES (1, ?, 0)').bind(crypto.randomUUID()),
    ]);
    prepared.set(db, task);
    task.catch(() => prepared.delete(db));
  }
  return prepared.get(db);
}

async function readBody(request, limit = MAX_BODY) {
  if (!/^application\/json\b/i.test(request.headers.get('Content-Type') || '')) throw new Failure(415, 'Yêu cầu phải là JSON.');
  if (+request.headers.get('Content-Length') > limit) throw new Failure(413, 'Yêu cầu quá lớn.');
  const text = await request.text();
  if (text.length > limit) throw new Failure(413, 'Yêu cầu quá lớn.');
  try {
    const body = JSON.parse(text);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch { /* báo lỗi bên dưới */ }
  throw new Failure(400, 'Yêu cầu không hợp lệ.');
}

async function pair(request, env) {
  const body = await readBody(request);
  const db = env.DB, now = Date.now();
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM failures WHERE time > ?').bind(now - FAILURE_WINDOW).first();
  if (recent.n >= FAILURE_LIMIT) throw new Failure(429, 'Nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.');
  let accepted = false;
  if (typeof body.key === 'string' && body.key) {
    if (typeof env.SETUP_KEY !== 'string' || env.SETUP_KEY.length < SETUP_KEY_LENGTH) {
      throw new Failure(503, `Máy chủ chưa đặt khoá thiết lập SETUP_KEY (ít nhất ${SETUP_KEY_LENGTH} ký tự).`);
    }
    // So hai bản băm để thời gian so sánh không phụ thuộc nội dung khoá.
    accepted = (await sha256(body.key.trim())) === (await sha256(env.SETUP_KEY));
  } else if (typeof body.code === 'string') {
    const code = body.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    const used = await db.prepare('DELETE FROM codes WHERE code = ? AND expires > ? RETURNING code').bind(await sha256(code), now).first();
    accepted = !!used;
  }
  if (!accepted) {
    await db.batch([
      db.prepare('DELETE FROM failures WHERE time <= ?').bind(now - FAILURE_WINDOW),
      db.prepare('INSERT INTO failures (time) VALUES (?)').bind(now),
    ]);
    throw new Failure(403, 'Mã ghép hoặc khoá thiết lập không đúng, hoặc mã đã hết hạn.');
  }
  const device = crypto.randomUUID(), token = randomToken();
  const name = String(body.name || '').trim().slice(0, 60) || 'Thiết bị';
  await db.prepare('INSERT INTO devices (id, name, token, created, seen) VALUES (?, ?, ?, ?, ?)')
    .bind(device, name, await sha256(token), now, now).run();
  return reply({ device, token });
}

async function authenticate(request, db) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1];
  const device = token && await db.prepare('SELECT id, seen FROM devices WHERE token = ?').bind(await sha256(token)).first();
  if (!device) throw new Failure(401, 'Thiết bị chưa được ghép.');
  const now = Date.now();
  // Chỉ ghi giờ truy cập vài phút một lần để tiết kiệm lượt ghi.
  if (now - device.seen > 5 * 60 * 1000) await db.prepare('UPDATE devices SET seen = ? WHERE id = ?').bind(now, device.id).run();
  return device.id;
}

async function listDevices(db, current) {
  const { results } = await db.prepare('SELECT id, name, created, seen FROM devices ORDER BY created').all();
  return results.map((row) => ({ ...row, current: row.id === current }));
}

// Dòng trong cơ sở dữ liệu → JSON, ghép thẳng chuỗi value để đỡ tốn CPU.
const rowText = (row) => `{"collection":${JSON.stringify(row.collection)},"id":${JSON.stringify(row.id)},"value":${row.value ?? 'null'},"clock":${row.clock},"author":${JSON.stringify(row.author)}}`;

async function sync(request, db) {
  const body = await readBody(request);
  const { since, epoch, changes } = body;
  if (!Number.isSafeInteger(since) || since < 0 || !Array.isArray(changes) || changes.length > MAX_CHANGES) throw new Failure(400, 'Yêu cầu đồng bộ không hợp lệ.');
  const meta = await db.prepare('SELECT epoch FROM meta WHERE id = 1').first();
  if (epoch && epoch !== meta.epoch) return reply({ reset: true, epoch: meta.epoch, records: [], cursor: 0, more: false });
  const accepted = new Map(), rejected = [];
  for (const row of changes) {
    if (!validRecord(row)) throw new Failure(400, 'Có bản ghi không hợp lệ.');
    const value = row.value === null ? null : JSON.stringify(row.value);
    if ((value?.length || 0) + row.id.length > MAX_VALUE) rejected.push(keyOf(row));
    else accepted.set(keyOf(row), { collection: row.collection, id: row.id, value, clock: row.clock, author: row.author });
  }
  if (accepted.size) {
    // Một lô chạy trong cùng giao dịch: cấp số thứ tự rồi mới ghi.
    await db.batch([
      db.prepare('UPDATE meta SET seq = seq + ? WHERE id = 1').bind(accepted.size),
      db.prepare(UPSERT).bind(accepted.size, JSON.stringify([...accepted.values()])),
    ]);
  }
  if (body.prefs !== undefined) {
    if (!validPrefs(body.prefs)) throw new Failure(400, 'Cài đặt nhắc việc không hợp lệ.');
    await db.prepare('INSERT INTO push_prefs (id, value) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value')
      .bind(JSON.stringify(body.prefs)).run();
  }
  if (body.mascot !== undefined) {
    if (typeof body.mascot !== 'string' || !/^[a-z]{0,20}$/.test(body.mascot)) throw new Failure(400, 'Hình linh vật không hợp lệ.');
    await db.prepare('INSERT INTO shared_mascot (id, value) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value')
      .bind(body.mascot).run();
  }
  const push = await db.prepare('SELECT (SELECT value FROM push_prefs WHERE id = 1) AS prefs, (SELECT value FROM shared_mascot WHERE id = 1) AS mascot, EXISTS (SELECT 1 FROM push_subscriptions) AS wanted').first();
  const { results } = await db.prepare('SELECT collection, id, value, clock, author, seq FROM records WHERE seq > ? ORDER BY seq LIMIT ?').bind(since, PAGE + 1).all();
  const page = results.slice(0, PAGE);
  const cursor = page.length ? page.at(-1).seq : since;
  const visible = page.filter((row) => (row.collection !== 'appProfiles' || body.appProfiles === true) &&
    (row.collection !== 'knowledgeFolders' || body.knowledgeFolders === true));
  return reply(`{"epoch":${JSON.stringify(meta.epoch)},"cursor":${cursor},"more":${results.length > PAGE},"rejected":${JSON.stringify(rejected)},"push":${!!push.wanted},"prefs":${JSON.stringify(push.prefs ?? null)},"mascot":${JSON.stringify(push.mascot ?? null)},"records":[${visible.map(rowText).join(',')}]}`);
}

async function draftWithAi(request, env) {
  if (!env.OPENAI_API_KEY) throw new Failure(503, 'Trợ lý AI chưa được kích hoạt. Hãy đặt OPENAI_API_KEY trên máy chủ Cloudflare.');
  const input = await readBody(request, 4096);
  if (!validDraftInput(input)) throw new Failure(400, 'Hãy nhập yêu cầu hợp lệ, tối đa 1.000 ký tự.');

  await countAiRequest(env.DB, 'ai_usage', 60, 'lượt tạo nháp');
  return reply(await calendarDraft(input, env.OPENAI_API_KEY));
}

async function askWithCala(request, env) {
  if (!env.OPENAI_API_KEY) throw new Failure(503, 'Cala chưa được kích hoạt. Hãy đặt OPENAI_API_KEY trên Cloudflare.');
  const input = await readBody(request, 262144);
  if (!validAskInput(input)) throw new Failure(400, 'Câu hỏi không hợp lệ: tối đa 500 ký tự.');
  await countAiRequest(env.DB, 'ai_ask_usage', 80, 'câu hỏi');
  return reply(await askCala(input, env.OPENAI_API_KEY));
}

async function voiceWithCala(request, env) {
  if (!env.OPENAI_API_KEY) throw new Failure(503, 'Cala chưa được kích hoạt. Hãy đặt OPENAI_API_KEY trên Cloudflare.');
  const input = await readBody(request, 32768);
  if (!validVoiceOffer(input)) throw new Failure(400, 'Tín hiệu kết nối giọng nói không hợp lệ.');
  await countAiRequest(env.DB, 'ai_voice_usage', 12, 'phiên trò chuyện');
  return reply(await calaVoiceAnswer(input, env.OPENAI_API_KEY));
}

async function countAiRequest(db, table, limit, unit) {
  const day = new Date().toISOString().slice(0, 10);
  const usage = await db.prepare(`INSERT INTO ${table} (id, day, requests) VALUES (1, ?, 1)
    ON CONFLICT (id) DO UPDATE SET day = excluded.day,
      requests = CASE WHEN ${table}.day = excluded.day THEN ${table}.requests + 1 ELSE 1 END
    WHERE ${table}.day <> excluded.day OR ${table}.requests < ?
    RETURNING requests`).bind(day, limit).first();
  if (!usage) throw new Failure(429, 'Đã đạt giới hạn ' + limit + ' ' + unit + ' trong ngày. Hãy thử lại sau 07:00 giờ Việt Nam.');
}

async function pushApi(request, env, path, device) {
  const db = env.DB, { method } = request;
  const subject = new URL(request.url).origin;
  if (path === '/api/push/key' && method === 'GET') return reply({ key: (await serverKeys(db, subject)).public });
  if (path === '/api/push/subscription' && method === 'POST') {
    const body = await readBody(request, 4096);
    if (!validSubscription(body)) throw new Failure(400, 'Đăng ký thông báo không hợp lệ.');
    await serverKeys(db, subject);
    // Một trình duyệt ghép lại sẽ có mã thiết bị mới: bỏ đăng ký cũ để không nhận đôi.
    await db.batch([
      db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(body.endpoint),
      db.prepare('INSERT OR REPLACE INTO push_subscriptions (device, endpoint, p256dh, auth) VALUES (?, ?, ?, ?)')
        .bind(device, body.endpoint, body.keys.p256dh, body.keys.auth),
    ]);
    return reply({ subscribed: true });
  }
  if (path === '/api/push/subscription' && method === 'DELETE') {
    await db.prepare('DELETE FROM push_subscriptions WHERE device = ?').bind(device).run();
    return reply({ subscribed: false });
  }
  if (path === '/api/push/test' && method === 'POST') {
    const problem = await sendTest(env, device, subject);
    if (problem) throw new Failure(502, problem);
    return reply({ sent: true });
  }
  if (path === '/api/push/schedule' && method === 'POST') {
    const body = await readBody(request, 200000);
    if (!Number.isSafeInteger(body.cursor) || body.cursor < 0 || typeof body.epoch !== 'string' || !validItems(body.items)) {
      throw new Failure(400, 'Lịch nhắc không hợp lệ.');
    }
    // Thiết bị chưa nhận thay đổi mới nhất không được ghi đè lịch nhắc của thiết bị đã nhận.
    const stored = await db.prepare(`INSERT INTO push_schedule (id, epoch, cursor, items, updated) VALUES (1, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET epoch = excluded.epoch, cursor = excluded.cursor, items = excluded.items, updated = excluded.updated
      WHERE excluded.epoch <> push_schedule.epoch OR excluded.cursor >= push_schedule.cursor RETURNING id`)
      .bind(body.epoch, body.cursor, JSON.stringify(body.items), Date.now()).first();
    return reply({ stored: !!stored });
  }
  throw new Failure(404, 'Không có chức năng này.');
}

async function api(request, env, path) {
  if (!env.DB) throw new Failure(503, 'Máy chủ chưa gắn cơ sở dữ liệu D1.');
  await prepare(env.DB);
  const { method } = request;
  if (path === '/api/windows-release' && method === 'POST') {
    if (!env.WINDOWS_UPDATE_PUBLIC_KEY) throw new Failure(503, 'Chưa cấu hình khóa xác minh gói Windows.');
    const published = await recordWindowsRelease(env.DB, await readBody(request, 1024), env.WINDOWS_UPDATE_PUBLIC_KEY);
    if (!published) throw new Failure(400, 'Thông tin gói cập nhật Windows không hợp lệ hoặc sai chữ ký.');
    return reply(published);
  }
  if (path === '/api/pair' && method === 'POST') return pair(request, env);
  const device = await authenticate(request, env.DB);
  if (path === '/api/ai/draft' && method === 'POST') return draftWithAi(request, env);
  if (path === '/api/ai/voice' && method === 'POST') return voiceWithCala(request, env);
  if (path === '/api/ai/ask' && method === 'POST') return askWithCala(request, env);
  if (path === '/api/sync' && method === 'POST') return sync(request, env.DB);
  if (path.startsWith('/api/push/')) return pushApi(request, env, path, device);
  if (path === '/api/codes' && method === 'POST') {
    const code = randomCode(), expires = Date.now() + CODE_MINUTES * 60 * 1000;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM codes WHERE expires <= ?').bind(Date.now()),
      env.DB.prepare('INSERT INTO codes (code, expires) VALUES (?, ?)').bind(await sha256(code), expires),
    ]);
    return reply({ code: code.slice(0, 4) + '-' + code.slice(4), expires });
  }
  if (path === '/api/devices' && method === 'GET') return reply({ devices: await listDevices(env.DB, device) });
  const target = /^\/api\/devices\/([\w-]{1,64})$/.exec(path)?.[1];
  if (target && method === 'DELETE') {
    const removed = target === 'self' ? device : target;
    await env.DB.batch([
      env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(removed),
      env.DB.prepare('DELETE FROM push_subscriptions WHERE device = ?').bind(removed),
    ]);
    return reply({ devices: await listDevices(env.DB, device) });
  }
  throw new Failure(404, 'Không có chức năng này.');
}

export default {
  // Cron mỗi phút (server/wrangler.jsonc): gửi các lời nhắc đã đến giờ.
  async scheduled(event, env) {
    if (!env.DB) return;
    await prepare(env.DB);
    await sendDue(env);
  },
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/release-info.json') {
      const asset = await env.ASSETS.fetch(request);
      if (asset.ok && request.method === 'GET' && env.DB) {
        try {
          await prepare(env.DB);
          return reply(await latestReleaseInfo(asset.clone(), env.DB));
        } catch (error) { console.error(error); }
      }
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'no-store');
      return new Response(asset.body, { status: asset.status, headers });
    }
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try { return await api(request, env, pathname); }
    catch (error) {
      if (error instanceof Failure || error instanceof DraftError) return reply({ error: error.message }, error.status);
      console.error(error);
      return reply({ error: 'Máy chủ gặp lỗi.' }, 500);
    }
  },
};
