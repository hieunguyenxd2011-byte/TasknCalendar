// Thêm, sửa, đăng ký và xoá lịch.
'use strict';

function mountCalendarEditor(panel, mode, calendarKey, onClose) {
  const subscribe = mode === 'subscribe', editing = mode === 'settings';
  const calendars = taskCalendars();
  const accounts = subscribe ? S.accounts.filter((a) => a.provider === 'google') : S.accounts;
  const accountOptions = (subscribe ? '' : '<option value="local">Lịch cục bộ</option>') +
    accounts.map((a) => `<option value="${esc(a.id)}">${esc(a.email)} (${a.provider === 'google' ? 'Google' : 'Outlook'})</option>`).join('');
  const title = subscribe ? 'Đăng ký lịch Google' : editing ? 'Cài đặt lịch' : 'Tạo lịch mới';
  const available = subscribe ? accounts.length > 0 : !editing || calendars.length > 0;
  panel.hidden = false;
  panel.innerHTML = `<form><h3>${title}</h3>
    ${available ? `
      <label for="c_target" ${calendarKey ? 'hidden' : ''}>${editing ? 'Chọn lịch' : 'Tài khoản'}</label><select id="c_target" ${calendarKey ? 'hidden' : ''}>${editing ? calendarOptions(calendars, calendarKey) : accountOptions}</select>
      <label for="c_name">${subscribe ? 'Email, ID hoặc liên kết Lịch Google' : 'Tên lịch'}</label>
      <input type="text" id="c_name" maxlength="${subscribe ? 2048 : 100}" required>
      ${subscribe ? '<p class="note">Dùng lịch Google đã chia sẻ với tài khoản này hoặc lịch công khai.</p>' : '<label>Màu hiển thị</label><div class="swatches" id="c_colors"></div>'}
      ${editing ? `<label><input type="checkbox" id="c_visible"> Hiển thị trên lịch</label>
      <label for="c_reminder">Nhắc sự kiện mặc định trong TasknCalendar</label>
      <select id="c_reminder"><option value="">Theo cài đặt chung</option><option value="0">Tắt nhắc mặc định</option>${REM_OPTS.filter(([n]) => n > 0 && n <= 1440).map(([n, label]) => `<option value="${n}">Trước ${label}</option>`).join('')}</select>` : ''}
    ` : `<p class="note">${subscribe ? 'Kết nối tài khoản Google để đăng ký lịch.' : 'Chưa có lịch để chỉnh sửa.'}</p>`}
    <div class="settings-actions">${settingsAction('c_cancel', 'Đóng trình chỉnh sửa lịch', '×')}${available ? settingsAction('c_save', subscribe ? 'Đăng ký' : editing ? 'Lưu cài đặt lịch' : 'Tạo lịch', editing ? '💾︎' : '+', { primary: true, submit: true }) : ''}${editing && available ? settingsAction('c_delete', 'Xoá lịch', '🗑︎') : ''}</div>
    </form>`;
  const form = $('form', panel);
  const close = (saved) => {
    if (form.parentElement !== panel) return;
    panel.replaceChildren();
    onClose(saved);
  };
  $('#c_cancel', form).onclick = () => close();
  if (!available) { $('#c_cancel', form).focus({ preventScroll: true }); return; }
  const target = $('#c_target', form), input = $('#c_name', form), button = $('#c_save', form);
  const colorField = $('#c_colors', form);
  const selected = () => calendars.find((c) => calKey(c) === target.value);
  let picker;
  function fill() {
    const calendar = selected();
    if (editing) {
      input.value = calendar.name;
      input.disabled = !!calendar.readOnly || calendar.canRename === false;
      $('#c_visible', form).checked = !isHidden(calendar);
      $('#c_reminder', form).value = S.settings.calendarReminders?.[target.value] ?? '';
    }
    if (colorField) picker = colorPicker(colorField, calendar?.color || null, () => calendar?.color || '#4f8cff');
    // Chỉ xoá được lịch cục bộ do người dùng tạo.
    const remove = $('#c_delete', form);
    if (remove) remove.hidden = !(calendar?.accountId === 'local' && calendar.id !== 'local');
  }
  function showRemoval() {
    const calendar = selected();
    panel.innerHTML = `<form><h3 tabindex="-1">Xoá lịch “${esc(calendar.name)}”?</h3>
      ${removalFields({
        count: S.local.events.filter((event) => event.calId === calendar.id).length, noun: 'sự kiện', hint: ' (chuỗi lặp tính là một)',
        targets: S.local.calendars.filter((c) => c.id !== calendar.id).map((c) => [c.id, c.name]),
      })}
      <p class="note">Dữ liệu được sao lưu trước khi xoá.</p>
      <div class="settings-actions"><button type="button" class="btn ghost" id="rm_cancel">Huỷ</button><button type="button" class="btn danger" id="rm_ok">Xoá lịch</button></div></form>`;
    const confirm = $('form', panel), ok = $('#rm_ok', confirm);
    confirm.onsubmit = (event) => event.preventDefault();
    $('#rm_cancel', confirm).onclick = () => mountCalendarEditor(panel, mode, calKey(calendar), onClose);
    $('#rm_cancel', confirm).focus({ preventScroll: true });
    ok.onclick = async () => {
      ok.disabled = true;
      try {
        const result = await ipc('cal:delete', { id: calendar.id, moveTo: removalChoice(confirm) });
        S.local = result.local;
        S.settings = result.settings;
        toast(backupNote(result.backup));
        if (confirm.parentElement === panel) { panel.replaceChildren(); onClose(); }
        render(); refreshRemoteLater();
      } catch (error) { toast(error.message, true); ok.disabled = false; }
    };
  }
  fill();
  if ($('#c_delete', form)) $('#c_delete', form).onclick = showRemoval;
  if (editing) target.onchange = fill;
  (input.disabled ? $('#c_visible', form) : input).focus({ preventScroll: true });
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const name = input.value.trim();
    if (!name) { toast(subscribe ? 'Hãy nhập email, ID hoặc liên kết lịch' : 'Hãy nhập tên lịch', true); return; }
    const calendar = selected();
    const color = picker?.get() || calendar?.color || '#4f8cff';
    button.disabled = target.disabled = true;
    setLoading(1);
    try {
      const reminder = $('#c_reminder', form)?.value;
      const saved = editing
        ? await ipc('cal:update', {
          accountId: calendar.accountId, id: calendar.id, name: !input.disabled && name !== calendar.name ? name : undefined,
          color, visible: $('#c_visible', form).checked, reminder: reminder === '' ? null : +reminder
        })
        : subscribe ? await ipc('cal:subscribe', { accountId: target.value, input: name })
          : await ipc('cal:add', { accountId: target.value, name, color });
      if (editing || saved.accountId === 'local') await refreshLocal();
      if (saved.accountId !== 'local') {
        const i = S.rCals.findIndex((c) => calKey(c) === calKey(saved));
        if (i < 0) S.rCals.push(saved); else S.rCals[i] = { ...S.rCals[i], ...saved };
        reload(0);
      }
      close(saved);
      toast(editing ? 'Đã lưu cài đặt lịch' : subscribe ? `Đã thêm lịch “${saved.name}”` : `Đã tạo lịch “${saved.name}”`);
    } catch (error) {
      toast(error.message, true);
    } finally {
      button.disabled = target.disabled = false;
      setLoading(-1); render();
    }
  };
}
