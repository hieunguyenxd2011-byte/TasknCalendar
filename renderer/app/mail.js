// Lịch họp từ thư Outlook: Cala báo, danh sách trong Cala và phần cài đặt. Chỉ bản Windows có.
'use strict';

const mailSupported = () => typeof window.api.onMail === 'function';
const MAIL_KINDS = { meeting: '📅 Lời mời họp', invite: '📅 Thư mời họp', maybe: '❔ Có thể là lịch họp', cancelled: '✖ Huỷ họp' };
const mailWhen = (value) => {
  const date = new Date(value);
  return Number.isNaN(+date) ? '' : `${date.getDate()}/${date.getMonth() + 1} ${fmtTime(date)}`;
};

function showMailBadge(status) {
  const button = $('#btnAiDraft');
  const unread = status.items.filter((item) => !item.read).length;
  if (unread) button.dataset.mail = unread > 99 ? '99+' : String(unread);
  else delete button.dataset.mail;
}

function announceMail(status) {
  showMailBadge(status);
  if (S.settings.desktopNotifications === false || typeof Notification === 'undefined') return;
  const fresh = status.items.filter((item) => !item.read && !notified.has('mail:' + item.id));
  const expires = Date.now() + 30 * DAY;
  for (const item of fresh.slice(0, 3)) {
    notifyOnce({ key: 'mail:' + item.id, expires }, `${MAIL_KINDS[item.kind]}: ${item.subject}`,
      [item.sender, item.folder, item.start ? mailWhen(item.start) : '', item.note].filter(Boolean).join(' · '));
  }
  // Đến nhiều cùng lúc thì phần còn lại gộp thành một thông báo.
  const rest = fresh.slice(3);
  if (rest.length) {
    for (const item of rest.slice(1)) notified.set('mail:' + item.id, expires);
    notifyOnce({ key: 'mail:' + rest[0].id, expires }, `Cala: thêm ${rest.length} thư về lịch họp`, rest.slice(0, 3).map((item) => item.sender).join(', '));
  }
}

async function refreshMail() {
  try {
    const status = await ipc('mail:status');
    announceMail(status);
    // Lời mời chuẩn nằm trên lịch Outlook nên cần tải lại lịch từ xa.
    if (status.items.some((item) => item.kind === 'invite' && !item.read)) backgroundSync();
  } catch (error) { console.warn('[mail]', error.message); }
}

function mailRows(status) {
  if (!status.items.length) return '<p class="note">Chưa thấy thư nào về lịch họp.</p>';
  return status.items.map((item, index) => `<article class="mail-item${item.read ? '' : ' unread'}">
    <div class="mail-head"><span>${MAIL_KINDS[item.kind] || ''}</span><time>${esc(mailWhen(item.receivedAt))}</time></div>
    <b>${esc(item.subject)}</b>
    <div class="mail-from">${esc([item.sender, item.folder].filter(Boolean).join(' · '))}</div>
    <p>${esc(item.preview)}</p>
    ${item.start || item.note ? `<div class="mail-note">${esc([item.start ? 'Họp ' + mailWhen(item.start) : '', item.location, item.note].filter(Boolean).join(' · '))}</div>` : ''}
    <div class="mail-actions">${item.link ? `<button type="button" class="btn ghost" data-mail-open="${index}">Mở thư</button>` : ''}${item.start ? `<button type="button" class="btn ghost" data-mail-day="${index}">Xem ngày họp</button>` : ''}</div>
  </article>`).join('');
}

function openMailInbox() {
  modal(`<h2>Lịch họp từ thư</h2>
    <p class="note" id="mail_state" role="status">Đang tải…</p>
    <div class="mail-list" id="mail_list"></div>
    <div class="actions"><button type="button" class="btn ghost" id="mail_setup">Cài đặt thư</button><button type="button" class="btn ghost" id="mail_close">Đóng</button><button type="button" class="btn" id="mail_check">Kiểm tra ngay</button></div>`, (panel) => {
    const show = (status) => {
      if (!panel.isConnected) return;
      const connected = status.accounts.some((account) => account.enabled);
      $('#mail_state', panel).textContent = !connected ? 'Chưa kết nối hộp thư. Mở Cài đặt thư để kết nối Outlook.'
        : status.message || (status.lastCheck ? 'Kiểm tra lúc ' + mailWhen(status.lastCheck) : 'Chưa kiểm tra.');
      $('#mail_check', panel).disabled = !connected;
      $('#mail_list', panel).innerHTML = connected ? mailRows(status) : '';
      for (const button of $$('[data-mail-open]', panel)) button.onclick = () => ipc('open:external', status.items[button.dataset.mailOpen].link);
      for (const button of $$('[data-mail-day]', panel)) {
        button.onclick = () => {
          const start = new Date(status.items[button.dataset.mailDay].start);
          closeModal();
          goto(start, 'day');
        };
      }
    };
    const load = async (channel) => {
      try {
        show(await ipc(channel));
        showMailBadge(await ipc('mail:read'));
      } catch (error) { if (panel.isConnected) $('#mail_state', panel).textContent = error.message; }
    };
    $('#mail_close', panel).onclick = closeModal;
    $('#mail_setup', panel).onclick = () => openSettings('accounts');
    $('#mail_check', panel).onclick = async (event) => {
      event.target.disabled = true;
      $('#mail_state', panel).textContent = 'Đang kiểm tra thư…';
      await load('mail:check');
    };
    void load('mail:status');
  });
}

function mountMailSettings(root) {
  const box = $('#s_mail', root);
  if (!box) return;
  if (!mailSupported()) { box.innerHTML = '<p class="note">Đọc thư chỉ có trên bản Windows.</p>'; return; }
  const show = (status) => {
    if (!box.isConnected) return;
    box.innerHTML = `<p class="note">Cala tìm lịch họp trong thư (chỉ đọc, phân tích ngay trên máy này) và chỉ báo thư về lịch họp. Thư có đúng một ngày và một giờ rõ ràng được tạo lịch trong "Từ email".</p>
      ${status.accounts.map((account) => `<div class="cal-item"><span class="n">${esc(account.email)} · ${account.enabled ? 'đang đọc thư' : 'chưa đọc thư'}${account.desktop ? ' qua Outlook trên máy' : ''}</span>${account.enabled ? `<button type="button" class="btn ghost" data-mail-off="${esc(account.id)}">Tắt đọc thư</button>` : ''}</div>
      ${account.desktop ? `<div class="mail-folders"><p class="note">Đang đọc: Inbox${account.folders.length ? ', ' + esc(account.folders.join(', ')) + ' (gồm thư mục con)' : ''}</p><div class="mail-actions"><button type="button" class="btn ghost" data-mail-folders="${esc(account.id)}">Chọn thư mục đọc thêm</button></div></div>` : ''}`).join('')}
      <div class="mail-actions"><button type="button" class="btn" id="s_mail_desktop">Đọc qua Outlook trên máy này</button><button type="button" class="btn ghost" id="s_mail_connect">Đăng nhập Outlook (cần Client ID)</button></div>
      <p class="note">Cách đọc qua máy không cần Client ID: mở Outlook bản cổ điển đã đăng nhập hộp thư rồi bấm nút đầu.</p>
      <div class="mail-actions" id="s_mail_pick"></div>
      <p class="note">Thư về lịch họp xem trong cửa sổ Cala, nút "Thư Outlook".</p>
      <label><input type="checkbox" id="s_mail_auto" ${status.options.autoCreate ? 'checked' : ''}> Tự tạo lịch từ lời mời họp viết trong thư</label>
      ${status.accounts.some((a) => a.desktop) ? `<label><input type="checkbox" id="s_mail_start" ${status.options.autoStart ? 'checked' : ''}> Khi mở ứng dụng, tự chạy ẩn Outlook cổ điển</label>
      <div class="mail-actions"><button type="button" class="btn ghost" id="s_mail_show">Hiện cửa sổ Outlook cổ điển</button></div>` : ''}
      <p class="note" role="status" id="s_mail_state">${esc(status.message)}</p>`;
    const run = async (button, text, action) => {
      button.disabled = true;
      $('#s_mail_state', box).textContent = text;
      try { const next = await action(); show(next); showMailBadge(next); }
      catch (error) { if (box.isConnected) { button.disabled = false; $('#s_mail_state', box).textContent = error.message; } }
    };
    const useDesktop = (button, email) => run(button, 'Đang đọc thư từ Outlook…', () => ipc('mail:desktop-connect', email));
    $('#s_mail_desktop', box).onclick = async (event) => {
      const button = event.target, note = $('#s_mail_state', box), pick = $('#s_mail_pick', box);
      button.disabled = true;
      note.textContent = 'Đang tìm hộp thư trong Outlook…';
      pick.textContent = '';
      try {
        const emails = await ipc('mail:desktop-accounts');
        if (!box.isConnected) return;
        // Luôn để người dùng chọn: Outlook có thể chứa cả hộp thư không muốn cho đọc.
        note.textContent = emails.length ? 'Chọn hộp thư cho Cala đọc:' : 'Outlook chưa có hộp thư nào. Hãy thêm tài khoản trong Outlook trước.';
        pick.innerHTML = emails.map((email, index) => `<button type="button" class="btn ghost" data-mail-pick="${index}">${esc(email)}</button>`).join('');
        for (const choice of $$('[data-mail-pick]', pick)) choice.onclick = () => useDesktop(choice, emails[choice.dataset.mailPick]);
      } catch (error) { if (box.isConnected) note.textContent = error.message; }
      finally { button.disabled = false; }
    };
    $('#s_mail_connect', box).onclick = (event) => run(event.target, 'Hãy đăng nhập trong trình duyệt vừa mở…', async () => {
      // Client ID vừa dán ở trên được lưu trước khi đăng nhập.
      S.settings = await ipc('settings:save', { microsoft: { clientId: $('#s_mid', root).value.trim() } });
      const next = await ipc('mail:connect');
      S.accounts = (await ipc('state:get')).accounts;
      syncAll();
      return next;
    });
    for (const button of $$('[data-mail-off]', box)) button.onclick = () => run(button, 'Đang tắt…', () => ipc('mail:disable', button.dataset.mailOff));
    $('#s_mail_auto', box).onchange = (event) => run(event.target, '', () => ipc('mail:options', { autoCreate: event.target.checked }));
    const startBox = $('#s_mail_start', box);
    if (startBox) {
      startBox.onchange = () => run(startBox, '', () => ipc('mail:options', { autoStart: startBox.checked }));
      $('#s_mail_show', box).onclick = (event) => run(event.target, 'Đang mở Outlook…', () => ipc('mail:show-outlook'));
    }
    for (const button of $$('[data-mail-folders]', box)) {
      button.onclick = async () => {
        const account = status.accounts.find((a) => a.id === button.dataset.mailFolders);
        const area = button.closest('.mail-folders'), note = $('#s_mail_state', box);
        button.disabled = true;
        note.textContent = 'Đang lấy danh sách thư mục…';
        try {
          const names = await ipc('mail:folders', account.id);
          if (!box.isConnected) return;
          note.textContent = names.length ? 'Tick thư mục chứa thư công việc rồi bấm Lưu.' : 'Inbox không có thư mục con.';
          if (!names.length) return;
          area.innerHTML = `${names.map((name, index) => `<label><input type="checkbox" data-mail-folder="${index}" ${account.folders.includes(name) ? 'checked' : ''}> ${esc(name)}</label>`).join('')}
            <div class="mail-actions"><button type="button" class="btn">Lưu thư mục</button></div>`;
          const save = $('button', area);
          save.onclick = () => run(save, 'Đang đọc thư…', () => ipc('mail:set-folders', account.id,
            $$('[data-mail-folder]', area).filter((input) => input.checked).map((input) => names[input.dataset.mailFolder])));
        } catch (error) { if (box.isConnected) { button.disabled = false; note.textContent = error.message; } }
      };
    }
  };
  ipc('mail:status').then(show, (error) => { if (box.isConnected) box.textContent = error.message; });
}

if (mailSupported()) window.api.onMail(() => void refreshMail());
