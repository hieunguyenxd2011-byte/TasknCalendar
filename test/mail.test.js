const test = require('node:test');
const assert = require('node:assert');
const { detect } = require('../src/mail-detect');
const { createMail } = require('../src/mail');
const { createOutlookDesktop, newText } = require('../src/outlook-desktop');

// Thứ Sáu 4/12/2026, 8 giờ sáng giờ địa phương.
const received = new Date(2026, 11, 4, 8, 0);
const read = (subject, body = '', extra = {}) => detect({ subject, body, receivedAt: received.toISOString(), ...extra }, received);
const local = (iso) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

test('lời mời họp có ngày giờ rõ ràng được nhận ra', () => {
  const found = read('RE: Mời họp giao ban', 'Kính mời anh dự họp lúc 9h30 ngày 11/12/2026.\nĐịa điểm: Phòng họp tầng 3.');
  assert.strictEqual(found.kind, 'meeting');
  assert.strictEqual(found.title, 'Mời họp giao ban');
  assert.strictEqual(local(found.start), '11/12/2026 9:30');
  assert.strictEqual(local(found.end), '11/12/2026 10:30');
  assert.strictEqual(found.location, 'Phòng họp tầng 3');
});

test('hiểu ngày tương đối, buổi và khoảng giờ', () => {
  assert.strictEqual(local(read('Họp dự án', 'Chiều mai 2h mình họp nhé').start), '5/12/2026 14:00');
  assert.strictEqual(local(read('Mời họp', 'Họp vào thứ Hai tuần sau lúc 8 giờ 15').start), '7/12/2026 8:15');
  const range = read('Cuộc họp', 'Thời gian: từ 14h đến 16h30, ngày 8 tháng 12');
  assert.deepStrictEqual([local(range.start), local(range.end)], ['8/12/2026 14:00', '8/12/2026 16:30']);
  assert.strictEqual(local(read('Meeting', 'Our meeting is on 9/12 at 3:00 pm').start), '9/12/2026 15:00');
  assert.strictEqual(local(read('Mời họp 05/01', 'lúc 10:00').start), '5/1/2027 10:00');
});

test('không chắc chắn thì chỉ báo, không tạo lịch', () => {
  const cases = [
    read('Họp dự án', 'Tuần này mình họp nhé'),
    read('Họp dự án', 'Họp ngày 8/12 hoặc 9/12 lúc 9h'),
    read('Họp dự án', 'Ngày 8/12 họp lúc 9h, ăn trưa 12h'),
    read('Hoãn họp ngày 8/12', 'lúc 9h'),
    read('Biên bản họp ngày 8/12', 'bắt đầu 9h'),
    read('Mời họp 8/12 lúc 9h', '', { bulk: true }),
    read('Họp ngày 1/12', 'lúc 9h'),
    read('Mời họp ngày 8/12', 'lúc 2h'),
    read('Họp 8/12', 'Thời lượng trong 2 giờ'),
  ];
  for (const found of cases) assert.strictEqual(found?.kind, 'maybe', JSON.stringify(found));
});

test('thư không nói tới họp thì bỏ qua; khoảng giờ không bị đọc thành ngày', () => {
  assert.strictEqual(read('Báo giá ngày 8/12', 'Gửi anh lúc 9h'), null);
  assert.strictEqual(read('Trường hợp phù hợp', 'ngày 8/12 lúc 9h'), null);
  const found = read('Họp ngày 8/12', 'Từ 9-11h. Hỗ trợ 24/7.\nGiờ làm việc: 8:00 - 17:00');
  assert.deepStrictEqual([local(found.start), local(found.end)], ['8/12/2026 9:00', '8/12/2026 11:00']);
});

function fixture(messages, meeting) {
  const data = {
    accounts: [{ id: 'a', provider: 'microsoft', email: 'a@example.com', mail: true }],
    local: { calendars: [], events: [], taskLists: [], tasks: [] },
  };
  let saves = 0, changes = 0;
  const mail = createMail({
    store: { load: () => data, save: () => { saves++; } },
    provider: { mail: async () => messages, mailMeeting: async () => meeting },
    onChange: () => { changes++; },
    now: () => received,
  });
  return { data, mail, count: () => ({ saves, changes }) };
}
const message = (over) => ({
  id: 'm1', key: 'k1', conversation: 'c1', subject: 'Mời họp ngày 8/12', sender: 'An', address: 'an@example.com',
  receivedAt: '2026-12-04T00:00:00Z', preview: 'lúc 9h', body: 'lúc 9h', link: 'https://outlook.live.com/x', other: false, meetingType: false, ...over,
});

test('lời mời viết tay tạo một lịch trong "Từ email", đọc lại không tạo trùng', async () => {
  const { data, mail, count } = fixture([message(), message({ id: 'm2', key: 'k2', subject: 'RE: Mời họp ngày 8/12', body: 'Họp ngày 8/12 lúc 9h nhé' })]);
  await mail.check();
  await mail.check();
  assert.deepStrictEqual(data.local.calendars.map((c) => c.id), ['cala-mail']);
  assert.strictEqual(data.local.events.length, 1);
  assert.strictEqual(mail.status().items.length, 2);
  assert.strictEqual(count().changes, 1);
});

test('thư mời chuẩn đã có trên lịch Outlook thì không chép thêm; tắt tự tạo thì chỉ báo', async () => {
  const invite = fixture([message({ meetingType: true })], { type: 'meetingRequest', event: { start: '2026-12-08T09:00:00', location: '' } });
  await invite.mail.check();
  assert.strictEqual(invite.data.local.events.length, 0);
  assert.strictEqual(invite.mail.status().items[0].kind, 'invite');
  const manual = fixture([message()]);
  manual.mail.setOptions({ autoCreate: false });
  await manual.mail.check();
  assert.strictEqual(manual.data.local.events.length, 0);
  assert.strictEqual(manual.mail.status().items[0].kind, 'meeting');
  manual.mail.disable('a');
  assert.deepStrictEqual(manual.mail.status().items, []);
});

function outlook(rows, accounts = [{ email: 'Toi@example.com' }]) {
  const calls = [];
  const desktop = createOutlookDesktop({ run: async (env) => { calls.push(env); return JSON.stringify(env.TNC_MODE === 'accounts' ? { accounts } : { messages: rows }); } });
  const data = { accounts: [], local: { calendars: [], events: [] } };
  const mail = createMail({ store: { load: () => data, save: () => {} }, desktop, now: () => received });
  return { data, mail, calls };
}
const row = (over) => ({
  id: 'e1', key: 'k1', conversation: 'c1', subject: 'Mời họp', sender: 'An', address: 'an@example.com',
  receivedAt: '2026-12-04T00:00:00Z', body: 'Họp ngày 8/12 lúc 9h', class: 43, ...over,
});

test('đọc qua Outlook trên máy: chọn hộp thư, tạo lịch từ thư và lời mời chuẩn', async () => {
  const invite = row({ id: 'e2', key: 'k2', conversation: 'c2', class: 53, body: '', event: { title: 'Giao ban', location: 'P.3', allDay: false, recurring: false, start: '2026-12-09T02:00:00Z', end: '2026-12-09T03:00:00Z', startDay: '2026-12-09', endDay: '2026-12-09' } });
  const allDay = row({ id: 'e3', key: 'k3', conversation: 'c3', class: 53, body: '', event: { title: 'Hội nghị', allDay: true, start: '2026-12-09T17:00:00Z', end: '2026-12-10T17:00:00Z', startDay: '2026-12-10', endDay: '2026-12-11' } });
  const cancelled = row({ id: 'e4', key: 'k4', class: 54 });
  const { data, mail, calls } = outlook([row(), invite, allDay, cancelled]);
  await assert.rejects(mail.connectDesktop('la@example.com'), /không có hộp thư/);
  const status = await mail.connectDesktop('toi@example.com');
  assert.deepStrictEqual(status.accounts.map((a) => [a.email, a.desktop]), [['Toi@example.com', true]]);
  assert.deepStrictEqual(data.local.events.map((e) => [e.title, e.allDay]).sort(), [['Giao ban', false], ['Hội nghị', true], ['Mời họp', false]]);
  assert.deepStrictEqual([data.local.events.find((e) => e.allDay).start, data.local.events.find((e) => e.allDay).end], ['2026-12-10', '2026-12-11']);
  assert.strictEqual(status.items.find((i) => i.kind === 'cancelled').note, 'Cuộc họp đã bị huỷ');
  assert.strictEqual(calls.at(-1).TNC_ACCOUNT, 'Toi@example.com');
  assert.deepStrictEqual(mail.disable(status.accounts[0].id).accounts, []);
});

test('Outlook đóng thì báo rõ; phần thư cũ trích dẫn không được đọc', async () => {
  const closed = createOutlookDesktop({ run: async () => JSON.stringify({ error: 'closed' }) });
  await assert.rejects(closed.accounts(), /mở Outlook bản cổ điển/);
  const busy = createOutlookDesktop({ run: async () => JSON.stringify({ error: 'failed', detail: 'HRESULT: 0x80080005 (CO_E_SERVER_EXEC_FAILURE)' }) });
  await assert.rejects(busy.accounts(), /Chưa kết nối được với Outlook/);
  assert.strictEqual(newText('Đồng ý nhé.\r\n\r\nFrom: An\r\nSent: Monday\r\nHọp 8/12 lúc 9h'), 'Đồng ý nhé.');
  assert.strictEqual(newText('Ok\nVào 4/12, An đã viết:\n> Họp 9h'), 'Ok');
  assert.strictEqual(newText('Thời gian từ: 9h ngày 8/12'), 'Thời gian từ: 9h ngày 8/12');
});

test('chỉ giữ thư về lịch họp; thư mục được chọn được đọc lại và ghi kèm tên', async () => {
  const { data, mail, calls } = outlook([row({ subject: 'Báo giá', body: 'Gửi anh' }), row({ id: 'e2', key: 'k2', folder: '2516_DA' })]);
  const original = createOutlookDesktop({ run: async () => JSON.stringify({ folders: 'PhapDuyenLTD' }) });
  assert.deepStrictEqual(await original.folders('a@example.com'), ['PhapDuyenLTD']);
  const first = await mail.connectDesktop('toi@example.com');
  assert.deepStrictEqual(first.items.map((i) => [i.kind, i.folder]), [['meeting', '2516_DA']]);
  assert.match(data.local.events[0].description, /thư mục 2516_DA/);
  assert.strictEqual(calls.at(-1).TNC_FOLDERS, '');
  assert.ok(data.mail.accounts[first.accounts[0].id].seen.includes('k1'));
});

test('chọn thư mục đọc thêm: chỉ nhận thư mục có thật và đọc lại 3 ngày', async () => {
  const calls = [];
  const desktop = createOutlookDesktop({ run: async (env) => {
    calls.push(env);
    return JSON.stringify({ accounts: [{ email: 'a@example.com' }], folders: ['PhapDuyenLTD', 'Lio'], messages: [row()] });
  } });
  const data = { accounts: [], local: { calendars: [], events: [] } };
  const mail = createMail({ store: { load: () => data, save: () => {} }, desktop, now: () => received });
  const { accounts: [account] } = await mail.connectDesktop('a@example.com');
  const status = await mail.setFolders(account.id, ['PhapDuyenLTD', 'khong-co']);
  assert.deepStrictEqual(status.accounts[0].folders, ['PhapDuyenLTD']);
  assert.strictEqual(calls.at(-1).TNC_FOLDERS, '["PhapDuyenLTD"]');
  assert.ok(Date.parse(calls.at(-1).TNC_SINCE) < Date.parse(row().receivedAt));
  assert.strictEqual(data.local.events.length, 1);
});

test('tự mở Outlook chỉ khi đã bật tùy chọn và có hộp thư đọc qua máy', async () => {
  const calls = [];
  const desktop = createOutlookDesktop({ run: async (env) => {
    calls.push(env.TNC_MODE);
    return JSON.stringify({ accounts: [{ email: 'a@example.com' }], messages: [], started: true, hidden: true });
  } });
  const data = { accounts: [], local: { calendars: [], events: [] } };
  const mail = createMail({ store: { load: () => data, save: () => {} }, desktop, now: () => received });
  await mail.connectDesktop('a@example.com');
  await mail.start();
  mail.stop();
  assert.ok(!calls.includes('start'));
  mail.setOptions({ autoStart: true });
  await mail.start();
  mail.stop();
  assert.strictEqual(calls.filter((m) => m === 'start').length, 1);
  assert.strictEqual(calls.at(-1), 'mail');
});

test('khoá /sidebysideonce chỉ được thêm khi máy đã chuyển sang Outlook mới', () => {
  const { SCRIPT } = require('../src/outlook-desktop');
  const uses = SCRIPT.split('\n').filter((line) => line.includes('/sidebysideonce'));
  assert.strictEqual(uses.length, 1);
  assert.match(uses[0], /UseNewOutlook -eq 1/);
  assert.strictEqual(SCRIPT.match(/Start-Process @open/g).length, 2);
});

test('lỗi đọc thư được báo lại và không mất mốc đã đọc', async () => {
  const data = { accounts: [{ id: 'a', provider: 'microsoft', email: 'a@example.com', mail: true }], local: { calendars: [], events: [] } };
  const mail = createMail({ store: { load: () => data, save: () => {} }, provider: { mail: async () => { throw Object.assign(new Error('x'), { status: 403 }); } } });
  const status = await mail.check();
  assert.match(status.message, /quyền đọc thư/);
  assert.deepStrictEqual(data.mail.accounts, {});
});
