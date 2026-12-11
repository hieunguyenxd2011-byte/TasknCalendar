// Đồng bộ qua máy chủ riêng (server/worker.mjs), dùng chung cho bản Windows và bản web.
// Trạng thái nằm ở data.cloudSync: { server, device, name, clock, records, dirty, since, epoch }.
// Mã truy cập của thiết bị được giữ riêng qua store.getToken/setToken.
const { keyOf, index, snapshot, capture, merge, toLocal } = require('./records');
const { complete } = require('./backup');
const { buildSchedule, reminderPrefs, applyPrefs } = require('./push-schedule');

const TOKEN = 'cloud';
const BATCH_ROWS = 100;
const BATCH_BYTES = 350000; // tính theo ký tự; chữ tiếng Việt chiếm tới 3 byte
const MAX_VALUE = 256000; // cùng giới hạn với máy chủ
const POLL_MS = 30000;
const SAVE_DELAY_MS = 800;

// Gọi mỗi lần lưu dữ liệu: ghi nhận mục thay đổi và đánh dấu chờ gửi.
function track(cloud, local) {
  const next = capture(cloud, local);
  if (next === cloud) return cloud;
  const before = index(cloud.records);
  const dirty = new Set(cloud.dirty);
  for (const row of next.records) if (before.get(keyOf(row)) !== row) dirty.add(keyOf(row));
  return { ...next, dirty: [...dirty] };
}

function serverAddress(input) {
  let url;
  try { url = new URL(String(input || '').trim()); }
  catch { throw new Error('Địa chỉ máy chủ không hợp lệ.'); }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw new Error('Địa chỉ máy chủ phải bắt đầu bằng https://');
  return url.origin;
}

const tooLarge = (row) => (row.value === null ? 0 : JSON.stringify(row.value).length) + row.id.length > MAX_VALUE;

// Các mục gửi trong một lượt; mục quá lớn được trả riêng để bỏ khỏi hàng chờ.
function nextBatch(cloud) {
  const records = index(cloud.records);
  const batch = [], oversize = [];
  let size = 0;
  for (const key of cloud.dirty) {
    const row = records.get(key);
    if (!row) continue;
    if (tooLarge(row)) { oversize.push(row); continue; }
    size += JSON.stringify(row).length;
    if (batch.length && (batch.length >= BATCH_ROWS || size > BATCH_BYTES)) break;
    batch.push(row);
  }
  return { batch, oversize };
}

function createCloudSync({ store, notify, send = (...args) => fetch(...args) }) {
  let running = null;
  let again = false;
  let started = false;
  let poll;
  let soon;
  let lastSync = null;
  let message = '';
  let uploaded = ''; // lịch nhắc đã gửi gần nhất, để không gửi lại khi không đổi
  const state = () => store.load().cloudSync;
  const settle = async () => { await store.flush?.(); }; // bản web ghi bất đồng bộ

  async function request(server, path, { method = 'GET', body, token } = {}) {
    let response;
    try {
      response = await send(server + path, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: globalThis.AbortSignal?.timeout?.(20000),
      });
    } catch { throw new Error('Không kết nối được máy chủ.'); }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) {
      const error = new Error(data?.error || `Máy chủ trả lỗi ${response.status}.`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  const call = (path, options) => {
    const cloud = state(), token = store.getToken(TOKEN);
    if (!cloud || !token) throw new Error('Thiết bị này chưa ghép với máy chủ.');
    return request(cloud.server, path, { ...options, token });
  };

  // Áp dụng câu trả lời của máy chủ. Chạy liền một mạch để không chen vào giữa các lần lưu.
  function apply(device, sent, answer, mine, shape) {
    const data = store.load(), cloud = data.cloudSync;
    if (!cloud || cloud.device !== device) return;
    if (answer.reset) {
      // Cơ sở dữ liệu trên máy chủ được tạo lại: gửi toàn bộ từ đầu.
      store.commitCloud(data.local, { ...cloud, since: 0, epoch: answer.epoch, dirty: cloud.records.map(keyOf) });
      return;
    }
    const now = index(cloud.records);
    const delivered = new Set(sent.filter((row) => {
      const current = now.get(keyOf(row));
      return current.clock === row.clock && current.author === row.author; // sửa tiếp trong lúc gửi thì gửi lại
    }).map(keyOf));
    const waiting = { ...cloud, dirty: cloud.dirty.filter((key) => !delivered.has(key)) };
    const merged = merge(waiting, answer.records);
    const winners = index(merged.records);
    const replaced = new Set(answer.records.filter((row) => winners.get(keyOf(row)) === row).map(keyOf));
    const next = { ...merged, appProfilesSync: true, knowledgeFoldersSync: true, since: answer.cursor, epoch: answer.epoch, dirty: merged.dirty.filter((key) => !replaced.has(key)) };
    let local = data.local, state = next;
    if (merged !== waiting) {
      // Hai thiết bị sửa lúc mất mạng có thể để lại mục trong lịch, danh sách, cột đã bị xoá: dựng lại nơi chứa.
      local = complete({ ...data.local, ...toLocal(merged.records) }, data.local);
      state = track(next, local);
    }
    const changed = JSON.stringify(local) !== JSON.stringify(data.local);
    // Cài đặt nhắc việc dùng chung: nhận bản trên máy chủ, trừ khi vừa được sửa trên máy này.
    let adopted = false;
    if (typeof answer.prefs === 'string') {
      if (answer.prefs !== mine && reminderPrefs(data.settings) === mine) {
        applyPrefs(data.settings, answer.prefs);
        adopted = true;
      }
      state = { ...state, prefs: answer.prefs };
    } else if (answer.prefs === null) state = { ...state, prefs: '' }; // máy chủ chưa có: lượt sau gửi lên
    // Hình linh vật cũng dùng chung theo cùng quy tắc. null: chưa máy nào chọn; không có trường: máy chủ bản cũ.
    if (typeof answer.mascot === 'string') {
      if (answer.mascot !== shape && data.settings.mascotShape === shape) {
        data.settings.mascotShape = answer.mascot;
        adopted = true;
      }
      state = { ...state, mascot: answer.mascot };
    } else if (answer.mascot === null) state = { ...state, mascot: null };
    store.commitCloud(changed ? local : data.local, state);
    if (changed || adopted) notify();
  }

  // Khi có thiết bị nhận thông báo đẩy, thiết bị đã đồng bộ đủ gửi danh sách lời nhắc mới.
  async function publishSchedule() {
    const data = store.load(), cloud = data.cloudSync;
    if (!cloud || cloud.dirty.length) return;
    const items = buildSchedule(data.local, data.settings);
    const next = JSON.stringify([cloud.device, cloud.epoch, items]);
    if (next === uploaded) return;
    const answer = await call('/api/push/schedule', { method: 'POST', body: { cursor: cloud.since, epoch: cloud.epoch, items } });
    if (answer.stored) uploaded = next;
  }

  async function exchange() {
    const first = state();
    if (!first) return;
    let rejected = 0, wantsSchedule = false;
    for (let round = 0; round < 1000; round++) {
      const cloud = state();
      if (!cloud || cloud.device !== first.device) return;
      const { batch, oversize } = nextBatch(cloud);
      const mine = reminderPrefs(store.load().settings);
      const prefs = cloud.prefs !== undefined && cloud.prefs !== mine ? JSON.parse(mine) : undefined;
      // Chỉ gửi sau khi đã biết máy chủ đang giữ gì, để máy mới ghép nhận hình đang dùng thay vì ghi đè.
      const shape = store.load().settings.mascotShape;
      const mascot = typeof shape === 'string' && cloud.mascot !== undefined && cloud.mascot !== shape ? shape : undefined;
      const answer = await call('/api/sync', { method: 'POST', body: { since: cloud.appProfilesSync && cloud.knowledgeFoldersSync ? cloud.since : 0,
        epoch: cloud.epoch, changes: batch, prefs, mascot, appProfiles: true, knowledgeFolders: true } });
      wantsSchedule = !!answer.push;
      // Mục quá lớn được bỏ khỏi hàng chờ để không chặn các mục khác; dữ liệu vẫn còn trên thiết bị.
      rejected += oversize.length + (answer.rejected?.length || 0);
      apply(first.device, [...batch, ...oversize], answer, mine, shape);
      await settle();
      if (!answer.reset && !answer.more && !state()?.dirty.length) break;
    }
    lastSync = new Date().toISOString();
    message = rejected ? `${rejected} mục quá lớn nên chỉ lưu trên thiết bị này.` : '';
    if (wantsSchedule) {
      try { await publishSchedule(); }
      catch (error) { message = [message, 'Chưa cập nhật được lịch nhắc: ' + error.message].filter(Boolean).join(' '); }
    } else uploaded = '';
  }

  function status() {
    const cloud = state();
    return {
      connected: !!cloud, server: cloud?.server || '', name: cloud?.name || '', device: cloud?.device || '',
      pending: cloud?.dirty.length || 0, lastSync, message,
    };
  }

  function run() {
    if (running) { again = true; return running; }
    running = (async () => {
      do {
        again = false;
        try { await exchange(); }
        catch (error) {
          message = error.status === 401 ? 'Thiết bị này đã bị gỡ khỏi máy chủ. Hãy ngắt rồi ghép lại.' : 'Chưa đồng bộ được: ' + error.message;
          break;
        }
      } while (again);
      return status();
    })().finally(() => { running = null; });
    return running;
  }

  async function connect({ server, code, key, name } = {}) {
    if (state()) throw new Error('Thiết bị này đã ghép với máy chủ.');
    if (store.load().localSync) throw new Error('Hãy ngắt đồng bộ qua thư mục trên máy này trước khi dùng máy chủ.');
    const address = serverAddress(server);
    if (!code && !key) throw new Error('Hãy nhập mã ghép hoặc khoá thiết lập.');
    const label = String(name || '').trim().slice(0, 60) || 'Thiết bị';
    const paired = await request(address, '/api/pair', { method: 'POST', body: { name: label, code: code || undefined, key: key || undefined } });
    // Tải hết dữ liệu trên máy chủ trước, để thiết bị mới nhận bản đang có thay vì ghi đè.
    const remote = [];
    let since = 0, epoch, more;
    do {
      const answer = await request(address, '/api/sync', { method: 'POST', token: paired.token, body: { since, changes: [], appProfiles: true, knowledgeFolders: true } });
      remote.push(...answer.records);
      ({ cursor: since, epoch, more } = answer);
    } while (more);
    const data = store.load();
    if (data.cloudSync) throw new Error('Thiết bị này đã ghép với máy chủ.');
    store.backupLocal('sync');
    const known = index(remote);
    const additions = [...snapshot(data.local).values()].filter((entry) => !known.has(keyOf(entry)))
      .map((entry) => ({ ...entry, value: structuredClone(entry.value), author: null, clock: 0 }));
    const records = [...remote, ...additions];
    store.setToken(TOKEN, paired.token);
    store.commitCloud({ ...data.local, ...toLocal(records) }, {
      server: address, device: paired.device, name: label,
      clock: records.reduce((max, row) => Math.max(max, row.clock), 0),
      records, dirty: additions.map(keyOf), since, epoch, appProfilesSync: true, knowledgeFoldersSync: true,
    });
    await settle();
    lastSync = null; message = '';
    notify();
    return run();
  }

  // Ngắt trên thiết bị này; dữ liệu đang có được giữ nguyên.
  async function disconnect() {
    if (running) await running;
    if (state()) {
      await call('/api/devices/self', { method: 'DELETE' }).catch(() => {});
      store.commitCloud(store.load().local, undefined);
    }
    store.delToken(TOKEN);
    await settle();
    lastSync = null; message = '';
    return status();
  }

  return {
    status, run, connect, disconnect,
    draftWithAi: (input) => call('/api/ai/draft', { method: 'POST', body: input }),
    voiceWithCala: (input) => call('/api/ai/voice', { method: 'POST', body: input }),
    askCala: (input) => call('/api/ai/ask', { method: 'POST', body: input }),
    createCode: () => call('/api/codes', { method: 'POST', body: {} }),
    pushKey: async () => (await call('/api/push/key')).key,
    pushSubscribe: async (subscription) => {
      await call('/api/push/subscription', { method: 'POST', body: subscription });
      uploaded = '';
      return run();
    },
    pushUnsubscribe: () => call('/api/push/subscription', { method: 'DELETE' }),
    pushTest: () => call('/api/push/test', { method: 'POST', body: {} }),
    devices: async () => (await call('/api/devices')).devices,
    revoke: async (id) => {
      if (id === state()?.device) throw new Error('Dùng nút Ngắt để gỡ thiết bị đang dùng.');
      return (await call('/api/devices/' + encodeURIComponent(id), { method: 'DELETE' })).devices;
    },
    schedule() {
      if (!started) return;
      clearTimeout(soon);
      soon = setTimeout(() => void run(), SAVE_DELAY_MS);
    },
    start(active = () => true) {
      started = true;
      poll = setInterval(() => { if (active()) void run(); }, POLL_MS);
      void run();
    },
    stop() { started = false; clearInterval(poll); clearTimeout(soon); },
  };
}

module.exports = { createCloudSync, track, serverAddress };
