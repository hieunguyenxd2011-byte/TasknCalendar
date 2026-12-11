const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer, createDevice } = require('./sync-helpers');

const request = { text: 'Ngày mai 9h họp C3, nhắc 15 phút', date: '2026-12-03', time: '16:00' };
const draft = { kind: 'event', title: 'Họp', date: '2026-12-04', time: '09:00',
  allDay: false, durationMinutes: 60, reminderMinutes: 15, project: 'C3', location: null, notes: null, question: null };
const providerResponse = (value) => Response.json({
  status: 'completed', output: [{ content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
});

test('chỉ thiết bị đã ghép gọi được AI và máy chủ cần khóa riêng', async () => {
  const server = await createServer();
  assert.equal((await server.api('/api/ai/draft', { method: 'POST', body: request })).status, 401);
  const { token } = await server.pair();
  assert.equal((await server.api('/api/ai/draft', { method: 'POST', body: request, token })).status, 503);
});

test('bản web nhận bản nháp từ máy chủ mà không ghi vào lịch, chỉ gửi nội dung đã nhập', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const upstream = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    assert.equal(init.headers.Authorization, 'Bearer test-only');
    const payload = JSON.parse(init.body);
    assert.deepEqual(JSON.parse(payload.input), request);
    assert.equal(payload.store, false);
    assert.equal(payload.text.format.strict, true);
    return providerResponse(draft);
  });
  const device = createDevice(server);
  await device.join();
  const before = await server.records();
  const result = await device.call('ai:draft', { ...request, calendars: ['Lịch riêng'] });
  assert.equal(result.kind, 'event');
  assert.equal(result.project, 'C3');
  assert.equal(result.reminderMinutes, 15);
  assert.equal(upstream.mock.callCount(), 1);
  assert.deepEqual(await server.records(), before);
  assert.equal((await device.local()).events.length, 0);
});

test('yêu cầu sai bị chặn, giờ mơ hồ cần hỏi lại, lượt gọi có hạn mức', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const { token } = await server.pair();
  const api = (body) => server.api('/api/ai/draft', { method: 'POST', body, token });
  const upstream = t.mock.method(globalThis, 'fetch', async () => providerResponse({ ...draft, time: null }));
  assert.equal((await api({ ...request, date: '2026-02-31' })).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal((await api(request)).body.kind, 'question');
  await server.env.DB.prepare('UPDATE ai_usage SET requests = 60').run();
  assert.equal((await api(request)).status, 429);
  assert.equal(upstream.mock.callCount(), 1);
});

test('Cala trao đổi tín hiệu thoại cho thiết bị đã ghép và giới hạn số phiên', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const offer = { sdp: 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\n', date: '2026-12-03', time: '17:00' };
  const sdp = 'v=0\r\ns=voice-answer\r\n';
  const upstream = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/realtime/calls');
    assert.equal(init.headers.Authorization, 'Bearer test-only');
    assert.equal(init.body.get('sdp'), offer.sdp);
    const session = JSON.parse(init.body.get('session'));
    assert.equal(session.model, 'gpt-realtime-mini');
    assert.deepEqual(session.output_modalities, ['audio']);
    assert.equal(session.tools[0].name, 'prepare_calendar_draft');
    return new Response(sdp);
  });
  assert.equal((await server.api('/api/ai/voice', { method: 'POST', body: offer })).status, 401);
  const device = createDevice(server);
  await device.join();
  const before = await server.records();
  const answer = await device.call('ai:voice', offer);
  assert.deepEqual(answer, { sdp });
  assert.deepEqual(await server.records(), before);
  const { token } = await server.pair();
  assert.equal((await server.api('/api/ai/voice', { method: 'POST', body: { ...offer, sdp: 'invalid' }, token })).status, 400);
  await server.env.DB.prepare('UPDATE ai_voice_usage SET requests = 12').run();
  assert.equal((await server.api('/api/ai/voice', { method: 'POST', body: offer, token })).status, 429);
  assert.equal(upstream.mock.callCount(), 1);
});

test('Cala phân biệt lỗi OpenAI và không đưa chi tiết gốc chứa khóa tới giao diện', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const { token } = await server.pair();
  const api = () => server.api('/api/ai/draft', { method: 'POST', body: request, token });
  let status, code, message;
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { code, message } }, { status }));
  for (const [http, errorCode, detail, expected] of [
    [401, 'invalid_api_key', 'Incorrect API key provided: example-sensitive-value', /không hợp lệ hoặc đã bị thu hồi/],
    [401, null, 'Missing scopes: api.responses.write', /thiếu quyền gọi Responses API/],
    [403, 'unsupported_country_region_territory', '', /khu vực của kết nối Cloudflare/],
    [429, 'credit_balance_exhausted', '', /hết hạn mức chi tiêu hoặc số dư/],
  ]) {
    [status, code, message] = [http, errorCode, detail];
    const result = await api();
    assert.equal(result.status, 503);
    assert.match(result.body.error, expected);
    assert.doesNotMatch(result.body.error, /example-sensitive-value|api.responses.write/);
  }
});

test('Cala trả lời câu hỏi từ tóm tắt lịch, chỉ giữ mã mục có thật và không nhận trường ngoài ý định', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const ask = {
    question: 'Tuần này còn việc gì quá hạn?', date: '2026-12-10', time: '09:00', from: '2026-12-07', to: '2027-01-09',
    items: [
      { id: 't1', kind: 'task', title: 'Nộp hồ sơ C3', date: '2026-12-08', overdue: true, done: false, project: 'C3', notes: 'BÍ MẬT', description: 'BÍ MẬT' },
      { id: 'e1', kind: 'event', title: 'Họp công trường', date: '2026-12-11', time: '09:00', until: '10:00' },
    ],
    projects: [{ name: 'C3', open: 3, overdue: 1, done: 5, next: '2026-12-12', deadline: null }],
  };
  const upstream = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const payload = JSON.parse(init.body);
    assert.equal(payload.store, false);
    assert.equal(payload.text.format.strict, true);
    const sent = JSON.parse(payload.input);
    assert.equal(sent.question, ask.question);
    assert.doesNotMatch(payload.input, /BÍ MẬT/);
    return providerResponse({ answer: 'Bạn còn 1 việc quá hạn: Nộp hồ sơ C3.', refs: ['t1', 'khong-co', 't1'] });
  });
  const device = createDevice(server);
  await device.join();
  const before = await server.records();
  const reply = await device.call('ai:ask', ask);
  assert.deepEqual(reply, { answer: 'Bạn còn 1 việc quá hạn: Nộp hồ sơ C3.', refs: ['t1'] });
  assert.deepEqual(await server.records(), before);
  assert.equal(upstream.mock.callCount(), 1);
});

test('câu hỏi Cala sai bị chặn, cần thiết bị đã ghép và có hạn mức riêng', async (t) => {
  const server = await createServer({ OPENAI_API_KEY: 'test-only' });
  const base = { question: 'Hôm nay có gì?', date: '2026-12-10', time: '09:00', from: '2026-12-07', to: '2027-01-09', items: [], projects: [] };
  assert.equal((await server.api('/api/ai/ask', { method: 'POST', body: base })).status, 401);
  const { token } = await server.pair();
  const api = (body) => server.api('/api/ai/ask', { method: 'POST', body, token });
  const upstream = t.mock.method(globalThis, 'fetch', async () => providerResponse({ answer: 'Không có gì.', refs: [] }));
  assert.equal((await api({ ...base, question: '' })).status, 400);
  assert.equal((await api({ ...base, question: 'x'.repeat(501) })).status, 400);
  assert.equal((await api({ ...base, date: '2026-02-31' })).status, 400);
  assert.equal((await api({ ...base, items: new Array(501).fill({ id: 'x', title: 'a' }) })).status, 400);
  assert.equal(upstream.mock.callCount(), 0);
  assert.equal((await api(base)).body.answer, 'Không có gì.');
  await server.env.DB.prepare('UPDATE ai_ask_usage SET requests = 80').run();
  assert.equal((await api(base)).status, 429);
});
