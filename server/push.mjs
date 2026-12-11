// Thông báo đẩy (Web Push) cho iPhone, iPad: khi ứng dụng đã đóng, máy chủ vẫn nhắc đúng giờ.
// Thiết bị đã đồng bộ tính sẵn danh sách lời nhắc và gửi lên; mỗi phút máy chủ gửi những lời nhắc đã đến giờ.
// Nội dung được mã hoá theo RFC 8291 (aes128gcm), máy chủ tự xưng danh theo RFC 8292 (VAPID).

export const PUSH_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS push_keys (id INTEGER PRIMARY KEY CHECK (id = 1), public TEXT NOT NULL, private TEXT NOT NULL, subject TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_subscriptions (device TEXT PRIMARY KEY, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_schedule (id INTEGER PRIMARY KEY CHECK (id = 1), epoch TEXT NOT NULL, cursor INTEGER NOT NULL, items TEXT NOT NULL, updated INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_sent (key TEXT PRIMARY KEY, expires INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS push_prefs (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL)',
];

export const LATE_MS = 15 * 60 * 1000; // máy chủ chạy trễ trong khoảng này thì vẫn gửi
export const MAX_ITEMS = 300;
// Gói miễn phí giới hạn số yêu cầu và truy vấn mỗi lần chạy; phần còn lại gửi ở phút sau.
const ITEMS_PER_RUN = 8;
const DEVICES_PER_RUN = 4;
const SERVICES = /^(?:[\w-]+\.)*(?:push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;

const encoder = new TextEncoder();
export const toBase64Url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromBase64Url = (text) => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
function join(...parts) {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

// Chỉ nhận địa chỉ của các dịch vụ thông báo, để máy chủ không bị dùng để gọi địa chỉ bất kỳ.
export function validSubscription(input) {
  try {
    const url = new URL(input.endpoint);
    return url.protocol === 'https:' && !url.port && SERVICES.test(url.hostname) && input.endpoint.length <= 1000 &&
      fromBase64Url(input.keys.p256dh).length === 65 && fromBase64Url(input.keys.auth).length === 16;
  } catch { return false; }
}

export const validItems = (items) => Array.isArray(items) && items.length <= MAX_ITEMS && items.every((item) => item &&
  typeof item.key === 'string' && item.key.length > 0 && item.key.length <= 300 && Number.isSafeInteger(item.at) &&
  typeof item.title === 'string' && item.title.length <= 200 && typeof item.body === 'string' && item.body.length <= 300);

export const validPrefs = (prefs) => !!prefs && typeof prefs === 'object' && Number.isInteger(prefs.reminder) &&
  prefs.reminder >= 0 && prefs.reminder <= 40320 && !!prefs.calendarReminders && typeof prefs.calendarReminders === 'object' &&
  !Array.isArray(prefs.calendarReminders) && Object.values(prefs.calendarReminders).every((v) => Number.isInteger(v) && v >= 0 && v <= 40320) &&
  JSON.stringify(prefs).length <= 8000;

// Khoá của máy chủ được tạo một lần ở lần đầu cần đến và giữ trong cơ sở dữ liệu.
export async function serverKeys(db, subject) {
  const read = () => db.prepare('SELECT public, private, subject FROM push_keys WHERE id = 1').first();
  const found = await read();
  if (found) return found;
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = toBase64Url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateKey = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
  await db.prepare('INSERT OR IGNORE INTO push_keys (id, public, private, subject) VALUES (1, ?, ?, ?)').bind(publicKey, privateKey, subject).run();
  return read();
}

async function authorization(keys, endpoint, now, cache) {
  const audience = new URL(endpoint).origin;
  if (!cache.has(audience)) {
    const part = (value) => toBase64Url(encoder.encode(JSON.stringify(value)));
    const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: audience, exp: Math.floor(now / 1000) + 12 * 3600, sub: keys.subject });
    const key = await crypto.subtle.importKey('jwk', JSON.parse(keys.private), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, encoder.encode(unsigned));
    cache.set(audience, `vapid t=${unsigned}.${toBase64Url(signature)}, k=${keys.public}`);
  }
  return cache.get(audience);
}

async function derive(secret, salt, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

export async function encrypt(subscription, text) {
  const receiver = fromBase64Url(subscription.p256dh), auth = fromBase64Url(subscription.auth);
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const sender = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const receiverKey = await crypto.subtle.importKey('raw', receiver, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: receiverKey }, pair.privateKey, 256));
  const material = await derive(shared, auth, join(encoder.encode('WebPush: info\0'), receiver, sender), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const contentKey = await derive(material, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await derive(material, salt, encoder.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', contentKey, 'AES-GCM', false, ['encrypt']);
  // Byte 2 đánh dấu đây là đoạn cuối cùng.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, join(encoder.encode(text), Uint8Array.of(2))));
  return join(salt, Uint8Array.of(0, 0, 16, 0, sender.length), sender, sealed); // cỡ đoạn 4096
}

// 'sent' = dịch vụ đã nhận; 'gone' = đăng ký không còn dùng được; còn lại là lỗi tạm thời.
async function deliver(env, keys, subscription, message, cache) {
  const send = env.PUSH_FETCH || fetch;
  try {
    const response = await send(subscription.endpoint, {
      method: 'POST',
      headers: {
        Authorization: await authorization(keys, subscription.endpoint, Date.now(), cache),
        'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
        TTL: String(LATE_MS / 1000), Urgency: 'high',
      },
      body: await encrypt(subscription, JSON.stringify(message)),
    });
    if (response.ok) return 'sent';
    if (response.status === 404 || response.status === 410) {
      await env.DB.prepare('DELETE FROM push_subscriptions WHERE device = ?').bind(subscription.device).run();
      return 'gone';
    }
    const detail = (await response.text().catch(() => '')).slice(0, 200);
    console.warn('[push]', response.status, detail);
    return `Dịch vụ thông báo trả lỗi ${response.status}. ${detail}`.trim();
  } catch (error) {
    console.warn('[push]', error.message);
    return 'Không gửi được tới dịch vụ thông báo: ' + error.message;
  }
}

export async function sendTest(env, device, subject) {
  const subscription = await env.DB.prepare('SELECT * FROM push_subscriptions WHERE device = ?').bind(device).first();
  if (!subscription) return 'Thiết bị này chưa bật thông báo.';
  const keys = await serverKeys(env.DB, subject);
  const result = await deliver(env, keys, subscription, { title: 'Thông báo thử', body: 'Thiết bị này đã nhận được nhắc việc.', tag: 'test' }, new Map());
  return result === 'sent' ? '' : result === 'gone' ? 'Đăng ký thông báo đã hết hiệu lực. Hãy bật lại.' : result;
}

export async function sendDue(env, now = Date.now()) {
  const db = env.DB;
  const schedule = await db.prepare('SELECT items FROM push_schedule WHERE id = 1').first();
  if (!schedule) return 0;
  const due = JSON.parse(schedule.items).filter((item) => item.at <= now && now < item.at + LATE_MS);
  if (!due.length) return 0;
  const { results: subscriptions } = await db.prepare('SELECT * FROM push_subscriptions LIMIT ?').bind(DEVICES_PER_RUN).all();
  const keys = subscriptions.length && await db.prepare('SELECT public, private, subject FROM push_keys WHERE id = 1').first();
  if (!keys) return 0;
  const { results: done } = await db.prepare('SELECT key FROM push_sent WHERE key IN (SELECT value FROM json_each(?))')
    .bind(JSON.stringify(due.map((item) => item.key))).all();
  const handled = new Set(done.map((row) => row.key));
  const cache = new Map();
  let sent = 0;
  for (const item of due.filter((entry) => !handled.has(entry.key)).slice(0, ITEMS_PER_RUN)) {
    // Ghi nhận trước khi gửi để hai lần chạy chồng nhau không gửi đôi.
    const claimed = await db.prepare('INSERT OR IGNORE INTO push_sent (key, expires) VALUES (?, ?) RETURNING key').bind(item.key, item.at + LATE_MS).first();
    if (!claimed) continue;
    const message = { title: item.title, body: item.body, tag: item.key };
    const outcomes = await Promise.all(subscriptions.map((subscription) => deliver(env, keys, subscription, message, cache)));
    if (outcomes.includes('sent')) sent++;
    else if (outcomes.some((outcome) => outcome !== 'gone')) await db.prepare('DELETE FROM push_sent WHERE key = ?').bind(item.key).run();
  }
  if (sent) await db.prepare('DELETE FROM push_sent WHERE expires < ?').bind(now).run();
  return sent;
}
