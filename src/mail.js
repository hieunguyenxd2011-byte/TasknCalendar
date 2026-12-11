// Đọc thư Outlook (tài khoản đã đăng nhập, hoặc Outlook cổ điển trên máy), chỉ giữ thư liên quan lịch họp và tự tạo lịch.
// Chỉ có trên bản Windows. Nội dung thư không được đồng bộ sang thiết bị khác.
const crypto = require('node:crypto');
const { detect } = require('./mail-detect');

const CALENDAR = { id: 'cala-mail', name: 'Từ email', color: '#9575cd' };
const INTERVAL = 3 * 60000;
const LOOKBACK = 3 * 86400000;
const KEEP_ITEMS = 60, KEEP_SEEN = 800;
const hash = (text) => crypto.createHash('sha256').update(text).digest('hex').slice(0, 24);
const isoSeconds = (value) => new Date(value).toISOString().replace(/\.\d{3}Z$/, 'Z');
const automated = (address) => /^(?:no-?reply|do-?not-?reply|newsletter|marketing|notifications?)[@+._-]/i.test(address);

function createMail({ store, provider, desktop, onChange = () => {}, onEvents = () => {}, now = () => new Date() }) {
  let timer, retry, running, opening, message = '', lastCheck = null;

  function state() {
    const data = store.load();
    data.mail ??= {};
    data.mail.accounts ??= {};
    data.mail.items ??= [];
    data.mail.options ??= { autoCreate: true };
    // Thư thường lưu từ bản trước không còn hiển thị.
    if (data.mail.items.some((item) => item.kind === 'mail')) data.mail.items = data.mail.items.filter((item) => item.kind !== 'mail');
    return data.mail;
  }
  const local = () => (desktop ? state().desktop ?? [] : []);
  const enabled = () => [
    ...store.load().accounts.filter((a) => a.provider === 'microsoft' && a.mail).map((a) => ({ id: a.id, email: a.email, source: a.id, reader: provider })),
    ...local().map((a) => ({ id: a.id, email: a.email, source: a.email, reader: desktop, folders: a.folders ?? [] })),
  ];

  function status() {
    const mail = state();
    const ids = new Set(enabled().map((a) => a.id));
    return {
      accounts: [
        ...store.load().accounts.filter((a) => a.provider === 'microsoft').map((a) => ({ id: a.id, email: a.email, enabled: !!a.mail })),
        ...local().map((a) => ({ id: a.id, email: a.email, enabled: true, desktop: true, folders: a.folders ?? [] })),
      ],
      items: mail.items.filter((item) => ids.has(item.accountId)),
      options: mail.options, lastCheck, message,
    };
  }

  function createEvent(found, mail) {
    const data = store.load();
    const id = 'mail-' + hash(`${mail.conversation || mail.key}|${found.start}`);
    const local = data.local;
    const duplicate = local.events.some((e) => e.id === id ||
      (e.calId === CALENDAR.id && e.title === found.title && Date.parse(e.start) === Date.parse(found.start)));
    if (duplicate) return { created: false };
    if (!local.calendars.some((c) => c.id === CALENDAR.id)) local.calendars.push({ ...CALENDAR });
    local.events.push({
      accountId: 'local', calId: CALENDAR.id, id, title: found.title, start: found.start, end: found.end, allDay: !!found.allDay,
      location: found.location,
      description: `Tạo tự động từ thư của ${mail.sender}${mail.address && mail.address !== mail.sender ? ' <' + mail.address + '>' : ''}${mail.folder ? ', thư mục ' + mail.folder : ''}.\n${mail.preview}`,
    });
    return { created: true, eventId: id };
  }

  // Lời mời đọc từ Outlook trên máy: lịch của hộp thư đó không có trong ứng dụng nên cần chép sang.
  function invitation(item, event, mail, options) {
    // Với lịch lặp, Outlook trả về giờ của lần đầu nên "đã qua" chưa chắc là cả chuỗi đã hết.
    if (Date.parse(event.end) < +now()) return { item: { ...item, kind: 'invite', start: event.start, note: event.recurring ? 'Lịch lặp đã bắt đầu, chưa chép: xem trong Outlook' : 'Cuộc họp đã qua' } };
    const next = new Date(event.endDay + 'T00:00:00Z');
    if (event.endDay <= event.startDay) next.setUTCDate(next.getUTCDate() + 1);
    const found = {
      title: event.title || mail.subject, location: event.location || '', allDay: !!event.allDay,
      start: event.allDay ? event.startDay : new Date(event.start).toISOString(),
      end: event.allDay ? next.toISOString().slice(0, 10) : new Date(event.end).toISOString(),
    };
    return {
      item: { ...item, kind: 'invite', start: new Date(event.start).toISOString(), location: found.location, note: event.recurring ? 'Lịch lặp: chỉ chép lần đầu' : '' },
      create: options.autoCreate ? () => createEvent(found, mail) : null,
    };
  }

  async function inspect(account, mail, options) {
    const accountId = account.id;
    const item = {
      id: hash(accountId + '|' + mail.key), accountId, subject: mail.subject, sender: mail.sender,
      preview: mail.preview, receivedAt: mail.receivedAt, link: mail.link, folder: mail.folder || '', kind: 'mail', read: false,
    };
    if (mail.meetingType) {
      const meeting = await account.reader.mailMeeting(account.source, mail.id);
      if (meeting.type === 'meetingCancelled') return { item: { ...item, kind: 'cancelled', note: 'Cuộc họp đã bị huỷ' } };
      if (meeting.type && meeting.type !== 'meetingRequest') return { item: { ...item, note: 'Phản hồi lời mời họp' } };
      if (meeting.event && account.reader === desktop) return invitation(item, meeting.event, mail, options);
      // Outlook đã tự đặt lời mời lên lịch của tài khoản; chép thêm sẽ thành hai lịch trùng.
      if (meeting.event) return { item: { ...item, kind: 'invite', start: meeting.event.start, location: meeting.event.location, note: 'Đã có trên lịch Outlook, chờ bạn phản hồi' } };
    }
    const found = detect({ subject: mail.subject, body: mail.body, receivedAt: mail.receivedAt, bulk: mail.other || automated(mail.address) }, now());
    if (!found) return { item };
    if (found.kind === 'maybe') return { item: { ...item, kind: 'maybe', note: found.reason + ', chưa tạo lịch' } };
    const meeting = { ...item, kind: 'meeting', start: found.start, location: found.location };
    return { item: meeting, create: options.autoCreate ? () => createEvent(found, mail) : null };
  }

  async function checkAccount(account) {
    const mail = state();
    const mark = mail.accounts[account.id] ?? { since: isoSeconds(+now() - LOOKBACK), seen: [] };
    const seen = new Set(mark.seen);
    const received = await (account.reader === desktop
      ? desktop.mail(account.source, mark.since, account.folders)
      : account.reader.mail(account.source, mark.since));
    const results = [];
    for (const message of received) {
      if (seen.has(message.key)) continue;
      results.push({ message, ...await inspect(account, message, mail.options) });
    }
    // Trong lúc chờ mạng người dùng có thể đã tắt đọc thư hoặc gỡ tài khoản.
    if (!enabled().some((a) => a.id === account.id)) return;
    const current = state();
    let created = false;
    // Thư thường chỉ được đánh dấu đã đọc qua: việc đọc và báo thư để Outlook làm.
    const added = results.map(({ message, item, create }) => {
      seen.add(message.key);
      if (!create) return item;
      const result = create();
      created ||= result.created;
      return { ...item, eventId: result.eventId, note: result.created ? 'Đã tạo lịch trong "Từ email"' : 'Lịch này đã có' };
    }).filter((item) => item.kind !== 'mail');
    const since = received.reduce((latest, m) => (Date.parse(m.receivedAt) > Date.parse(latest) ? isoSeconds(m.receivedAt) : latest), mark.since);
    current.accounts[account.id] = { since, seen: [...seen].slice(-KEEP_SEEN) };
    if (!added.length) {
      if (results.length || !mark.saved) { current.accounts[account.id].saved = true; store.save(); }
      return;
    }
    current.accounts[account.id].saved = true;
    const known = new Set(added.map((item) => item.id));
    current.items = [...added.reverse(), ...current.items.filter((item) => !known.has(item.id))]
      .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)).slice(0, KEEP_ITEMS);
    store.save();
    if (created) onEvents();
    onChange();
  }

  function check() {
    if (!running) {
      running = (async () => {
        const errors = [];
        for (const account of enabled()) {
          try { await checkAccount(account); }
          catch (error) {
            errors.push(`${account.email}: ${error.status === 403 ? 'chưa được cấp quyền đọc thư, hãy kết nối lại' : error.message}`);
          }
        }
        if (enabled().length) lastCheck = now().toISOString();
        message = errors.join('; ');
        return status();
      })().finally(() => { running = undefined; });
    }
    return running;
  }

  function disable(accountId) {
    const data = store.load();
    const account = data.accounts.find((a) => a.id === accountId);
    if (account) delete account.mail;
    const mail = state();
    if (mail.desktop) mail.desktop = mail.desktop.filter((a) => a.id !== accountId);
    delete mail.accounts[accountId];
    mail.items = mail.items.filter((item) => item.accountId !== accountId);
    store.save();
    onChange();
    return status();
  }
  function setOptions(input) {
    const mail = state();
    for (const key of ['autoCreate', 'autoStart']) if (typeof input?.[key] === 'boolean') mail.options[key] = input[key];
    store.save();
    if (input?.autoStart === true) void openThenCheck();
    return status();
  }
  // Mở Outlook một lần (khi app khởi động hoặc vừa bật tùy chọn); người dùng đóng Outlook thì không mở lại.
  function openThenCheck() {
    opening ??= (async () => {
      let opened = false, failure = '';
      if (desktop && state().options.autoStart && local().length) {
        try { opened = (await desktop.start()).started; }
        catch (error) { failure = error.message; }
      }
      await check();
      // Outlook vừa mở có thể chưa sẵn sàng; thử thêm một lần thay vì chờ hết chu kỳ.
      if (opened && message) retry = setTimeout(() => void check(), 30000);
      if (failure) message = failure;
    })().finally(() => { opening = undefined; });
    return opening;
  }
  function markRead() {
    const mail = state();
    if (mail.items.some((item) => !item.read)) {
      mail.items = mail.items.map((item) => ({ ...item, read: true }));
      store.save();
    }
    return status();
  }

  const desktopAccounts = () => desktop.accounts();
  const showOutlook = async () => { await desktop.show(); return status(); };
  async function connectDesktop(email) {
    const known = (await desktop.accounts()).find((value) => value.toLowerCase() === String(email).toLowerCase());
    if (!known) throw new Error('Outlook cổ điển trên máy không có hộp thư này.');
    const mail = state();
    const id = 'outlook-' + hash(known.toLowerCase());
    if (!local().some((a) => a.id === id)) {
      mail.desktop = [...local(), { id, email: known }];
      store.save();
    }
    // Lượt đang chạy dở không thấy hộp thư vừa thêm.
    await running;
    return check();
  }

  function desktopAccount(accountId) {
    const account = local().find((a) => a.id === accountId);
    if (!account) throw new Error('Hộp thư này không còn được đọc qua Outlook.');
    return account;
  }
  const folders = (accountId) => desktop.folders(desktopAccount(accountId).email);
  async function setFolders(accountId, names) {
    const available = await folders(accountId);
    // Lượt đang chạy dở dùng danh sách cũ và sẽ ghi lại mốc đã đọc.
    await running;
    const account = desktopAccount(accountId);
    account.folders = available.filter((name) => Array.isArray(names) && names.includes(name));
    // Đọc lại 3 ngày để thấy thư có sẵn trong thư mục vừa chọn; thư đã đọc vẫn được bỏ qua.
    const mark = state().accounts[accountId];
    if (mark) mark.since = isoSeconds(+now() - LOOKBACK);
    store.save();
    return check();
  }

  return {
    status, check, disable, setOptions, markRead, desktopAccounts, connectDesktop, folders, setFolders, showOutlook,
    start() { timer = setInterval(() => void check(), INTERVAL); return openThenCheck(); },
    stop() { clearInterval(timer); clearTimeout(retry); },
  };
}

module.exports = { createMail, CALENDAR };
