// Trang Cài đặt và tài khoản.
'use strict';

function settingsAction(id, label, icon, { primary = false, submit = false } = {}) {
  return `<button type="${submit ? 'submit' : 'button'}" class="settings-icon${primary ? ' primary' : ''}" id="${id}" aria-label="${esc(label)}" title="${esc(label)}"><span aria-hidden="true">${icon}</span></button>`;
}
async function prepareWallpaper(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Hãy chọn ảnh JPG, PNG hoặc WebP.');
  }
  if (file.size > 20 * 1024 * 1024) throw new Error('Hãy chọn ảnh nhỏ hơn 20 MB.');
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.fillStyle = '#182332';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.67, 0.48, 0.3]) {
      const image = canvas.toDataURL('image/jpeg', quality);
      if (validWallpaperImage(image)) return image;
    }
    throw new Error('Ảnh này quá chi tiết. Hãy chọn ảnh có kích thước nhỏ hơn.');
  } finally {
    bitmap.close();
  }
}

function mountWallpaperSettings(root, settings) {
  const mode = $('#s_wallpaper', root);
  const theme = $('#s_theme', root);
  const file = $('#s_wallpaper_file', root);
  const status = $('#s_wallpaper_status', root);
  const preview = $('#s_wallpaper_preview', root);
  const shade = $('#s_wallpaper_shade', root);
  const shadeOutput = $('#s_wallpaper_shade_value', root);
  let savedShade = wallpaperShade(settings.wallpaperShade);
  shade.value = savedShade ?? (theme.value === 'light' ? 69 : 60);
  let image = validWallpaperImage(settings.wallpaperImage) ? settings.wallpaperImage : '';
  let pending;
  mode.value = validWallpaperMode(settings.wallpaperMode);

  function refresh() {
    file.closest('.wallpaper-upload').hidden = mode.value !== 'image';
    preview.classList.toggle('wallpaper-light', theme.value === 'light');
    shade.closest('.wallpaper-opacity').hidden = mode.value === 'default';
    shade.value = savedShade ?? (theme.value === 'light' ? 69 : 60);
    shadeOutput.value = shade.value + '%';
    applyWallpaper(preview, mode.value, image, savedShade);
  }
  theme.addEventListener('change', refresh);
  shade.oninput = () => {
    savedShade = shade.valueAsNumber;
    refresh();
  };
  mode.onchange = () => {
    status.textContent = mode.value === 'image' && image ? 'Đang dùng ảnh đã chọn.' : '';
    refresh();
  };
  file.onchange = () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    status.textContent = 'Đang chuẩn bị ảnh…';
    file.disabled = mode.disabled = true;
    pending = (async () => {
      try {
        image = await prepareWallpaper(selected);
        status.textContent = 'Đã chọn ảnh. Bấm Lưu cài đặt để áp dụng.';
        refresh();
      } catch (error) {
        status.textContent = error instanceof DOMException ? 'Không đọc được ảnh. Hãy chọn tệp khác.' : error.message;
      } finally {
        pending = undefined;
        file.disabled = mode.disabled = false;
      }
    })();
  };
  refresh();
  return async () => {
    await pending;
    if (mode.value === 'image' && !image) {
      throw new Error('Hãy chọn ảnh trước khi lưu hình nền.');
    }
    return { wallpaperMode: mode.value, wallpaperImage: mode.value === 'image' ? image : '', wallpaperShade: savedShade };
  };
}

function openSettings(group = 'region') {
  closeModal();
  const st = S.settings;
  const groups = [
    ['region', 'Ngôn ngữ và khu vực'], ['timezone', 'Múi giờ'], ['event', 'Sự kiện'],
    ['notifications', 'Thông báo'], ['view', 'Tùy chọn xem'], ['wallpaper', 'Hình nền'], ['keys', 'Phím tắt']
  ];
  const navButton = (key, title) => `<button type="button" data-settings-group="${key}">${title}</button>`;
  const root = $('#modalRoot');
  root.innerHTML = `<div class="settings-page" role="dialog" aria-modal="true" aria-labelledby="settings-title">
  <header class="settings-header">
    ${settingsAction('s_cancel', 'Quay lại lịch', '←')}
    <h2 id="settings-title">Cài đặt</h2>
    ${settingsAction('s_save', 'Lưu cài đặt', '💾︎', { primary: true })}
  </header>
  <div class="settings-layout">
  <nav class="settings-nav" aria-label="Nhóm cài đặt">
    <details open><summary>Chung</summary><div class="settings-links">${groups.map(([key, title]) => navButton(key, title)).join('')}</div></details>
    <details><summary>Thêm lịch</summary><div class="settings-links">
      <button type="button" data-settings-group="create" data-calendar-action="create">Tạo lịch mới</button>
      <button type="button" data-settings-group="subscribe" data-calendar-action="subscribe">Đăng ký lịch Google</button>
      ${navButton('accounts', 'Kết nối tài khoản')}
    </div></details>
    ${navButton('data', 'Nhập và xuất')}
    ${navButton('cloud', 'Đồng bộ thiết bị')}
    ${navButton('sync', 'Đồng bộ qua thư mục')}
    ${navButton('updates', 'Cập nhật ứng dụng')}
    <div class="settings-calendar-links"><h3>Cài đặt lịch của tôi</h3><div id="s_calendars"></div></div>
  </nav>
  <div class="settings-scroll">
  <div class="settings-content">
  <section data-settings-panel="region">
  <h3>Ngôn ngữ và khu vực</h3>
  <p class="note">Ngôn ngữ giao diện · Tiếng Việt</p>
  <div class="settings-field"><label for="s_h24">Định dạng giờ</label><select id="s_h24"><option value="1">24 giờ</option><option value="0">12 giờ (SA/CH)</option></select></div>
  </section>
  <section data-settings-panel="timezone">
  <h3>Múi giờ</h3>
  <p class="note">Múi giờ chính theo ${window.api.platform === 'web' ? 'thiết bị' : 'Windows'} · <b>${esc(Intl.DateTimeFormat().resolvedOptions().timeZone)}</b></p>
  <div class="settings-field"><label for="o_tz2">Múi giờ thứ hai</label><select id="o_tz2"></select></div>
  </section>
  <section data-settings-panel="event">
  <h3>Cài đặt sự kiện</h3>
  <div class="settings-field"><label for="o_dur">Thời lượng sự kiện mới (phút)</label><input type="number" id="o_dur" min="5" max="1440" step="5"></div>
  </section>
  <section data-settings-panel="notifications">
  <h3>Cài đặt thông báo</h3>
  <div class="settings-field"><label for="s_rem">Nhắc trước sự kiện (phút, 0 = tắt mặc định)</label><input type="number" id="s_rem" min="0" max="1440" value="${+st.reminder}"></div>
  <label><input type="checkbox" id="s_notify"> Bật thông báo sự kiện và công việc trên máy tính</label>
  <p class="note">Công việc có giờ được nhắc đúng giờ. Sự kiện cả ngày dùng nhắc mặc định được báo lúc 08:00.</p>
  <label><input type="checkbox" id="o_tray"> Chạy nền ở khay hệ thống khi đóng cửa sổ</label>
  <p class="note">Ứng dụng tiếp tục đồng bộ và nhắc việc. Bấm chuột phải vào biểu tượng ở khay và chọn Thoát để đóng hẳn.</p>
  </section>
  <section data-settings-panel="view">
  <h3>Tùy chọn xem</h3>
  <div class="row2"><div><label for="s_theme">Giao diện</label><select id="s_theme"><option value="dark">Tối</option><option value="light">Sáng</option></select></div>
  <div><label for="s_ws">Tuần bắt đầu từ</label><select id="s_ws">${DOWN.map((name, i) => `<option value="${i}">${name}</option>`).join('')}</select></div>
  <div><label for="s_view">Chế độ xem khi mở lịch</label><select id="s_view">${Object.entries(viewLabels).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></div>
  <div><label for="s_custom">Số ngày trong chế độ tùy chỉnh</label><select id="s_custom">${customDayOptions.map((n) => `<option value="${n}">${n} ngày</option>`).join('')}</select></div></div>
  <div class="opts">
    <label><input type="checkbox" id="o_we"> Hiển thị cuối tuần</label>
    <label><input type="checkbox" id="o_wn"> Hiển thị số tuần</label>
    <label><input type="checkbox" id="o_lunar"> Hiển thị ngày âm lịch</label>
    <label><input type="checkbox" id="o_dec"> Hiển thị sự kiện đã từ chối</label>
    <label><input type="checkbox" id="o_done"> Hiển thị công việc đã hoàn thành trên lịch</label>
    <label><input type="checkbox" id="o_dim"> Làm mờ sự kiện đã kết thúc</label>
    <label><input type="checkbox" id="o_s30"> Sự kiện ngắn (&lt; 30 phút) hiển thị cao tối thiểu 30 phút</label>
    <label><input type="checkbox" id="o_side"> Chế độ Ngày: xem các lịch song song</label>
  </div>
  </section>
  <section data-settings-panel="wallpaper">
  <h3>Hình nền</h3>
  <div class="settings-field"><label for="s_wallpaper">Kiểu hình nền</label>
    <select id="s_wallpaper">${Object.entries(wallpaperOptions).map(([key, label]) => '<option value="' + key + '">' + label + '</option>').join('')}</select>
  </div>
  <div class="settings-field wallpaper-upload" hidden>
    <label for="s_wallpaper_file">Chọn ảnh từ thiết bị</label>
    <input type="file" id="s_wallpaper_file" accept="image/jpeg,image/png,image/webp" aria-describedby="s_wallpaper_status">
    <p class="note" id="s_wallpaper_status" role="status"></p>
  </div>
  <div class="settings-field wallpaper-opacity" hidden>
    <label for="s_wallpaper_shade">Độ đậm lớp phủ hình nền <output id="s_wallpaper_shade_value" for="s_wallpaper_shade"></output></label>
    <input id="s_wallpaper_shade" type="range" min="20" max="90" step="1">
  </div>
  <div class="wallpaper-preview" id="s_wallpaper_preview" role="img" aria-label="Xem trước hình nền"><span aria-hidden="true"></span></div>
  </section>
  <section data-settings-panel="keys">
  <h3>Phím tắt</h3>
  <label><input type="checkbox" id="s_keys"> Bật phím tắt điều hướng</label>
  <p class="note">Nhấn <kbd>?</kbd> trên lịch để xem các phím tắt.</p>
  </section>
  <section data-settings-panel="calendar" hidden>
  <div class="settings-calendar-editor" id="s_calendar_editor"></div>
  </section>
  <section data-settings-panel="accounts">
  <h3>Kết nối tài khoản</h3>
  <div class="settings-actions">${settingsAction('s_addg', 'Kết nối Google (Gmail)', 'G')}${settingsAction('s_addm', 'Kết nối Outlook', 'O')}</div>
  <div class="note"><b>Google (Gmail / Google Calendar / Google Tasks)</b><br>1. Vào <code>console.cloud.google.com</code> → tạo Project → bật <b>Google Calendar API</b> và <b>Google Tasks API</b>.<br>2. OAuth consent screen: chọn External, thêm email của bạn vào <i>Test users</i>.<br>3. Credentials → Create OAuth client ID → loại <b>Desktop app</b> → dán Client ID và Client secret bên dưới.</div>
  <label>Google Client ID</label><input type="text" id="s_gid" value="${esc(st.google.clientId)}" placeholder="xxxx.apps.googleusercontent.com">
  <label>Google Client secret</label><input type="text" id="s_gsec" value="${esc(st.google.clientSecret)}">
  <div class="note"><b>Microsoft (Outlook / Hotmail / Microsoft 365)</b><br>1. Vào <code>portal.azure.com</code> → Microsoft Entra ID → App registrations → New registration.<br>2. Supported account types: <b>Any organizational directory and personal Microsoft accounts</b>.<br>3. Redirect URI: nền tảng <b>Mobile and desktop applications</b>, giá trị <code>http://localhost</code>. Authentication → bật <b>Allow public client flows</b>.<br>4. API permissions (Delegated): <code>Calendars.ReadWrite</code>, <code>Tasks.ReadWrite</code>, <code>User.Read</code>, <code>offline_access</code>, và <code>Mail.Read</code> nếu muốn Cala đọc thư.<br>5. Dán <b>Application (client) ID</b> bên dưới (không cần secret).</div>
  <label>Microsoft Application (client) ID</label><input type="text" id="s_mid" value="${esc(st.microsoft.clientId)}">
  <label>Tài khoản đã kết nối</label>${S.accounts.length ? S.accounts.map((a) => `<div class="cal-item"><span class="dot" style="background:${esc(a.color)}"></span><span class="n">${esc(a.email)} (${a.provider === 'google' ? 'Google' : 'Outlook'})</span></div>`).join('') : '<div class="note">Chưa có tài khoản nào.</div>'}
  <h3>Cala đọc thư Outlook</h3>
  <div id="s_mail"></div>
  </section>
  <section data-settings-panel="data">
  <h3>Nhập và xuất</h3>
  <p class="note">Sao lưu và khôi phục dữ liệu cục bộ.</p>
  <div class="settings-actions">${settingsAction('s_imp', 'Nhập dữ liệu từ tệp', '↥')}${settingsAction('s_exp', 'Xuất dữ liệu ra tệp', '↧')}</div>
  </section>
  <section data-settings-panel="cloud">
  <h3>Đồng bộ thiết bị</h3>
  <p class="note">Đồng bộ lịch cục bộ, sự kiện, công việc và dự án giữa máy tính và điện thoại qua máy chủ riêng của bạn.</p>
  <div id="s_cloud"></div>
  </section>
  <section data-settings-panel="sync">
  <h3>Đồng bộ qua thư mục</h3>
  <p class="note">Trên mỗi máy, chọn cùng một thư mục riêng trong OneDrive. TasknCalendar tự đồng bộ lịch cục bộ, sự kiện và công việc qua thư mục đó.</p>
  <p class="note" id="s_sync_status" role="status"></p>
  <div class="settings-actions">
    ${settingsAction('s_sync_pick', 'Chọn thư mục đồng bộ', '📁︎', { primary: true })}
    ${settingsAction('s_sync_run', 'Đồng bộ ngay', '⟳')}
    ${settingsAction('s_sync_disconnect', 'Ngắt đồng bộ trên máy này', '×')}
  </div>
  </section>
  <section data-settings-panel="updates">
  <h3>Cập nhật tự động</h3>
  <div class="note" id="u_info">Đang đọc thông tin phiên bản…</div>
  <label>Thư mục chứa bản cập nhật (nơi chạy <code>phat-hanh-cap-nhat.bat</code> xuất ra)</label>
  <div class="settings-actions settings-path"><input type="text" id="s_upd" value="${esc(st.updateFolder || '')}" placeholder="Ví dụ: Y:\\OneDrive\\...\\Calendar\\updates" aria-label="Thư mục chứa bản cập nhật">${settingsAction('s_updpick', 'Chọn thư mục cập nhật', '📁︎')}${settingsAction('s_updchk', 'Kiểm tra cập nhật ngay', '⟳')}</div>
  </section>
  </div></div></div></div>`;
  const m = $('.settings-page', root);
  const nav = $('.settings-nav', m), scroll = $('.settings-scroll', m);
  const calendarNav = $('#s_calendars', m), editor = $('#s_calendar_editor', m);
  const panels = $$('[data-settings-panel]', m);
  const calendarSection = editor.closest('section');
  const background = [$('#topbar'), $('#layout')];
  const returnFocus = $('#btnSettings');
  background.forEach((element) => { element.inert = true; });
  let current = 'region';
  let calendarLinks = '';

  function markCurrent(key) {
    current = key;
    for (const button of $$('[data-settings-group]', nav)) {
      if (button.dataset.settingsGroup === key) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    }
  }
  function refreshCalendars() {
    const html = allCals().map((c) => `<button type="button" data-settings-group="${esc(calKey(c))}"><span class="dot" style="background:${esc(c.color)}"></span><span>${esc(c.name)}</span></button>`).join('');
    if (calendarLinks !== html) {
      const focused = calendarNav.contains(document.activeElement) ? document.activeElement.dataset.settingsGroup : null;
      calendarLinks = html;
      calendarNav.innerHTML = html;
      markCurrent(current);
      if (focused) $$('button', calendarNav).find((b) => b.dataset.settingsGroup === focused)?.focus({ preventScroll: true });
    }
  }
  function navigate(key, focusHeading = true) {
    const section = panels.find((panel) => panel.dataset.settingsPanel === key);
    const button = $$('[data-settings-group]', nav).find((b) => b.dataset.settingsGroup === key);
    if (button?.closest('details')) button.closest('details').open = true;
    markCurrent(key);
    if (focusHeading) $('h3', section)?.focus({ preventScroll: true });
    scroll.scrollTop += section.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
  }
  function showCalendar(mode, key) {
    calendarSection.hidden = false;
    const selection = key || mode;
    calendarSection.dataset.selection = selection;
    if (key === holidayKey) {
      editor.innerHTML = `<h3>Ngày lễ Việt Nam</h3>
        <label><input type="checkbox" id="s_holidays"> Hiển thị trên lịch</label>
        <p class="note">Ngày lễ và dịp truyền thống từ 1976 đến 2100. Dữ liệu ngày âm theo giờ Việt Nam (UTC+7).</p>
        <p class="note">Lịch nghỉ và nghỉ bù có thể thay đổi theo thông báo từng năm.</p>
        <p class="note">Dữ liệu ngày âm trích từ Nhật Nguyệt (nhatnguyet.org), CC BY 4.0.</p>`;
      const visible = $('#s_holidays', editor);
      visible.checked = !isHidden(holidayCalendar);
      visible.focus({ preventScroll: true });
      visible.onchange = async () => {
        visible.disabled = true;
        try { await setHolidayVisibility(visible.checked); }
        catch (error) { visible.checked = !isHidden(holidayCalendar); toast(error.message, true); }
        finally {
          visible.disabled = false;
          if (visible.isConnected && document.activeElement === document.body) visible.focus({ preventScroll: true });
        }
      };
    } else mountCalendarEditor(editor, mode, key, (saved) => {
      if (!m.isConnected) return;
      refreshCalendars();
      if (saved) showCalendar('settings', calKey(saved));
      else {
        calendarSection.hidden = true;
        navigate('accounts');
      }
    });
    navigate('calendar', false);
    markCurrent(selection);
  }
  nav.onclick = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const key = button.dataset.settingsGroup;
    if (button.dataset.calendarAction) showCalendar(button.dataset.calendarAction);
    else if (calendarNav.contains(button)) showCalendar('settings', key);
    else navigate(key);
  };
  scroll.onscroll = () => {
    const top = scroll.getBoundingClientRect().top + 4;
    const section = panels.findLast((panel) => !panel.hidden && panel.getBoundingClientRect().top <= top);
    if (section) markCurrent(section.dataset.selection || section.dataset.settingsPanel);
  };
  settingsPage = {
    refreshCalendars,
    dispose() {
      settingsPage = undefined;
      background.forEach((element) => { element.inert = false; });
      returnFocus.focus({ preventScroll: true });
    }
  };
  for (const heading of $$('.settings-content h3', m)) heading.tabIndex = -1;
  refreshCalendars();
  const tzs = ['Asia/Ho_Chi_Minh', 'Asia/Bangkok', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Seoul', 'Asia/Shanghai', 'Asia/Dubai', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];
  $('#o_tz2', m).innerHTML = '<option value="">Không dùng</option>' + tzs.map((z) => `<option value="${z}">${z}</option>`).join('');
  $('#o_we', m).checked = st.showWeekends !== false; $('#o_wn', m).checked = st.showWeekNumbers !== false; $('#o_dec', m).checked = st.showDeclined !== false; $('#o_done', m).checked = st.showDoneTasks !== false;
  $('#o_dim', m).checked = !!st.dimPast; $('#o_s30', m).checked = !!st.short30; $('#o_side', m).checked = !!st.sideBySide; $('#o_dur', m).value = +st.defDur || 60; $('#o_tz2', m).value = st.tz2 || '';
  $('#s_theme', m).value = st.theme; $('#s_ws', m).value = String(st.weekStart); $('#s_h24', m).value = st.hour24 === false ? '0' : '1';
  $('#s_view', m).value = validView(st.defaultView);
  $('#s_custom', m).value = String(customDayCount(st.customDays));
  $('#s_notify', m).checked = st.desktopNotifications !== false;
  $('#o_lunar', m).checked = st.showLunar !== false;
  $('#o_tray', m).checked = st.closeToTray !== false;
  $('#s_keys', m).checked = st.keyboardShortcuts !== false;
  const collectWallpaper = mountWallpaperSettings(m, st);
  const collect = async () => {
    const oldDefault = validView(S.settings.defaultView);
    const defaultView = validView($('#s_view', m).value);
    const wallpaper = await collectWallpaper();
    S.settings = await ipc('settings:save', { ...wallpaper, theme: $('#s_theme', m).value, weekStart: +$('#s_ws', m).value, reminder: clamp(+$('#s_rem', m).value || 0, 0, 1440), hour24: $('#s_h24', m).value === '1',
      defaultView, customDays: customDayCount(+$('#s_custom', m).value), desktopNotifications: $('#s_notify', m).checked, keyboardShortcuts: $('#s_keys', m).checked,
      showLunar: $('#o_lunar', m).checked, closeToTray: $('#o_tray', m).checked,
      showWeekends: $('#o_we', m).checked, showWeekNumbers: $('#o_wn', m).checked, showDeclined: $('#o_dec', m).checked, showDoneTasks: $('#o_done', m).checked, dimPast: $('#o_dim', m).checked, short30: $('#o_s30', m).checked, sideBySide: $('#o_side', m).checked, defDur: clamp(+$('#o_dur', m).value || 60, 5, 1440), tz2: $('#o_tz2', m).value,
      updateFolder: $('#s_upd', m).value.trim(), google: { clientId: $('#s_gid', m).value.trim(), clientSecret: $('#s_gsec', m).value.trim() }, microsoft: { clientId: $('#s_mid', m).value.trim() } });
    if (defaultView !== oldDefault) S.view = defaultView;
  };
  $('#s_cancel', m).onclick = closeModal;
  navigate(group);
  ipc('update:info').then((i) => {
    let status = i.enabled ? 'Tự cập nhật: <b>đã bật</b> khi có thư mục cập nhật.' : '<b>Chưa bật</b> — bản này thiếu khoá xác minh.';
    if (i.localSource) {
      status = i.localSource.active ? 'Đang tự nạp mã nguồn bên cạnh EXE.' : 'Chưa thể nạp mã nguồn. Ứng dụng đang dùng bản dự phòng.';
      $('#s_upd', m).disabled = true;
      $('#s_updpick', m).disabled = true;
    }
    $('#u_info', m).innerHTML = `Phiên bản đang chạy: <b>${esc(i.version)}</b> (bản cài đặt gốc ${esc(i.bundled)}). ${status}`;
  }).catch(() => { $('#u_info', m).textContent = 'Không đọc được thông tin phiên bản.'; });
  $('#s_updpick', m).onclick = async () => { const f = await ipc('update:pick'); if (f) $('#s_upd', m).value = f; };
  $('#s_updchk', m).onclick = async () => { await collect(); toast('Đang kiểm tra cập nhật…'); const r = await ipc('update:check'); toast(r.msg, !r.ok); };
  const saveButton = $('#s_save', m);
  const syncStatus = $('#s_sync_status', m);
  const syncPick = $('#s_sync_pick', m), syncRun = $('#s_sync_run', m), syncDisconnect = $('#s_sync_disconnect', m);
  const syncButtons = [syncPick, syncRun, syncDisconnect];
  function showSyncStatus(status) {
    syncPick.hidden = !!status.folder;
    syncRun.hidden = syncDisconnect.hidden = !status.folder;
    const last = status.lastSync ? ' · Lần đọc thư mục gần nhất ' + new Date(status.lastSync).toLocaleString('vi-VN') : '';
    syncStatus.textContent = status.folder ? status.folder + last + (status.message ? ' · ' + status.message : '') : 'Máy này chưa chọn thư mục đồng bộ.';
  }
  async function syncAction(channel) {
    syncButtons.forEach((button) => { button.disabled = true; });
    try { showSyncStatus(await ipc(channel)); }
    catch (error) { syncStatus.textContent = error.message; }
    finally { syncButtons.forEach((button) => { button.disabled = false; }); }
  }
  syncPick.onclick = () => syncAction('local-sync:connect');
  syncRun.onclick = () => syncAction('local-sync:run');
  syncDisconnect.onclick = () => syncAction('local-sync:disconnect');
  void syncAction('local-sync:status');
  mountCloudSettings($('#s_cloud', m));
  mountMailSettings(m);
  saveButton.onclick = async () => {
    saveButton.disabled = true;
    try {
      await collect();
      if (m.isConnected) closeModal();
      render(); reload(0); toast('Đã lưu cài đặt');
    } catch (e) { toast(e.message, true); }
    finally { saveButton.disabled = false; }
  };
  $('#s_addg', m).onclick = async () => { await collect(); closeModal(); addAccount('google'); };
  $('#s_addm', m).onclick = async () => { await collect(); closeModal(); addAccount('microsoft'); };
  $('#s_exp', m).onclick = async () => { try { const p = await ipc('export:save'); if (p) toast('Đã xuất: ' + p); } catch (e) { toast(e.message, true); } };
  $('#s_imp', m).onclick = async () => { try { const result = await ipc('import:open'); if (result) { await refreshLocal(); closeModal(); render(); toast(result.message); } } catch (e) { toast(e.message, true); } };
}

async function addAccount(provider) {
  toast('Đang mở trình duyệt để đăng nhập…');
  try { S.accounts = await ipc('account:add', provider); toast('Kết nối thành công'); render(); await syncAll(); }
  catch (e) { toast(e.message, true); if (/Client ID/.test(e.message)) openSettings('accounts'); }
}
function confirmRemove(id) {
  const a = S.accounts.find((x) => x.id === id); if (!a) return;
  modal(`<h2>Ngắt kết nối tài khoản?</h2><p>${esc(a.email)} sẽ bị gỡ khỏi ứng dụng. Dữ liệu trên Google/Outlook không bị xoá.</p><div class="actions"><button class="btn ghost" id="c_no">Huỷ</button><button class="btn danger" id="c_yes">Ngắt kết nối</button></div>`, (m) => {
    $('#c_no', m).onclick = closeModal;
    $('#c_yes', m).onclick = async () => {
      S.accounts = await ipc('account:remove', id);
      ++S.seq; ++taskSyncSequence; ++soonSequence; ++foundSequence;
      S.rEvents = S.rEvents.filter((e) => e.accountId !== id);
      S.soon = S.soon?.filter((e) => e.accountId !== id) ?? null;
      S.found = S.found?.filter((e) => e.accountId !== id) ?? null;
      S.rCals = S.rCals.filter((c) => c.accountId !== id);
      S.rLists = S.rLists.filter((l) => l.accountId !== id);
      S.rTasks = S.rTasks.filter((t) => t.accountId !== id);
      closeModal(); render(); reload();
    };
  });
}
