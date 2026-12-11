// Hộp thoại, chọn ngày, chuyển đổi, xem nhanh.
'use strict';

/* ---------- hộp thoại ---------- */
function modal(html, onMount) {
  closeModal();
  const root = $('#modalRoot'); root.innerHTML = `<div class="back"><div class="modal">${html}</div></div>`;
  $('.back', root).addEventListener('mousedown', (e) => { if (e.target.classList.contains('back')) closeModal(); });
  onMount && onMount($('.modal', root)); const f = $('input[type=text],input:not([type])', root); if (f) f.focus();
}
let quickCreate, itemPreview, settingsPage, activeDatePicker, calaVoice, calaTraining;
const closeModal = () => {
  calaVoice?.dispose();
  calaTraining?.dispose();
  activeDatePicker?.close();
  quickCreate?.dispose(); itemPreview?.dispose(); settingsPage?.dispose();
  $('#modalRoot').innerHTML = '';
};
const previewDay = new Intl.DateTimeFormat('vi-VN', { day: 'numeric', month: 'long', weekday: 'long' });

const datePickerField = '.quick-create input[type=date], .modal input[type=date], .tl-pop input[type=date]';
const pickerDateLabel = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full' });
function openDatePicker(input, focusDay = false) {
  if (activeDatePicker?.input === input) {
    if (focusDay) activeDatePicker.focusDay();
    return;
  }
  activeDatePicker?.close();
  const owner = input.closest('.quick-create,.modal,.tl-pop');
  const today = sod(new Date());
  const todayKey = ymd(today);
  const initial = input.value ? parseYmd(input.value) : today;
  let month = new Date(initial.getFullYear(), initial.getMonth(), 1);
  const popup = document.createElement('div');
  popup.className = 'date-picker';
  popup.setAttribute('role', 'dialog');
  popup.setAttribute('aria-label', 'Chọn ngày');

  function position() {
    const anchor = input.getBoundingClientRect();
    const parent = owner.getBoundingClientRect();
    if (!anchor.width || anchor.bottom <= parent.top || anchor.top >= parent.bottom) return close();
    const gap = 6;
    const below = anchor.bottom + gap;
    const above = anchor.top - popup.offsetHeight - gap;
    const top = below + popup.offsetHeight > window.innerHeight - 8 ? above : below;
    popup.style.left = clamp(anchor.left, 8, window.innerWidth - popup.offsetWidth - 8) + 'px';
    popup.style.top = clamp(top, 8, window.innerHeight - popup.offsetHeight - 8) + 'px';
  }
  function draw() {
    const start = weekStart(month);
    let days = '<span class="date-picker-week" title="Số tuần">#</span>';
    for (let day = 0; day < 7; day++) {
      days += '<span class="date-picker-weekday">' + DOW[(S.settings.weekStart + day) % 7] + '</span>';
    }
    for (let index = 0; index < 42; index++) {
      const date = addDays(start, index), key = ymd(date);
      if (index % 7 === 0) {
        const week = isoWeek(addDays(date, (1 - date.getDay() + 7) % 7));
        days += '<span class="date-picker-week" aria-label="Tuần ' + week + '">' + week + '</span>';
      }
      const disabled = (input.min && key < input.min) || (input.max && key > input.max);
      days += `<button type="button" data-picked-date="${key}" aria-label="${pickerDateLabel.format(date)}" aria-pressed="${key === input.value}" ${key === todayKey ? 'aria-current="date"' : ''} ${date.getMonth() !== month.getMonth() ? 'data-outside-month' : ''} ${disabled ? 'disabled' : ''}>${date.getDate()}</button>`;
    }
    popup.innerHTML = `<div class="date-picker-header">
      <strong aria-live="polite">Tháng ${month.getMonth() + 1}, ${month.getFullYear()}</strong>
      <button type="button" data-month-step="-1" aria-label="Tháng trước" title="Tháng trước">‹</button>
      <button type="button" data-month-step="1" aria-label="Tháng sau" title="Tháng sau">›</button>
    </div><div class="date-picker-days">${days}</div>${input.dataset.clearable !== undefined && input.value ? '<button type="button" class="date-picker-clear" data-date-clear>Gỡ ngày</button>' : ''}`;
    position();
  }
  function focusSelectedDay() {
    const selected = $('[aria-pressed=true]:not(:disabled)', popup);
    const current = $('[aria-current=date]:not(:disabled)', popup);
    const first = $('[data-picked-date]:not([data-outside-month],:disabled)', popup);
    (selected || current || first || $('[data-month-step]', popup))?.focus({ preventScroll: true });
  }
  function close(restoreFocus = false) {
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('keydown', escape, true);
    document.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', position);
    popup.remove();
    activeDatePicker = undefined;
    if (restoreFocus && input.isConnected) input.focus({ preventScroll: true });
  }
  function outside(event) {
    if (event.target !== input && !popup.contains(event.target)) close();
  }
  function escape(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close(true);
  }
  popup.onclick = (event) => {
    const step = event.target.dataset.monthStep;
    const date = event.target.dataset.pickedDate ?? (event.target.dataset.dateClear !== undefined ? '' : undefined);
    if (step) {
      month = new Date(month.getFullYear(), month.getMonth() + +step, 1);
      draw();
      $('[data-month-step="' + step + '"]', popup)?.focus({ preventScroll: true });
    } else if (date !== undefined) {
      close(true);
      if (input.value === date) return;
      input.value = date;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  };
  popup.onkeydown = (event) => {
    if (!event.target.dataset.pickedDate) return;
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!offset) return;
    event.preventDefault();
    event.stopPropagation();
    const date = addDays(parseYmd(event.target.dataset.pickedDate), offset);
    const key = ymd(date);
    if ((input.min && key < input.min) || (input.max && key > input.max)) return;
    if (date.getMonth() !== month.getMonth()) {
      month = new Date(date.getFullYear(), date.getMonth(), 1);
      draw();
    }
    $('[data-picked-date="' + key + '"]', popup)?.focus({ preventScroll: true });
  };

  owner.append(popup);
  activeDatePicker = { input, close, focusDay: focusSelectedDay };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('keydown', escape, true);
  document.addEventListener('scroll', position, true);
  window.addEventListener('resize', position);
  draw();
  if (focusDay) focusSelectedDay();
}

document.addEventListener('click', (event) => {
  if (event.target.matches?.(datePickerField) && !event.target.disabled && !event.target.readOnly) {
    openDatePicker(event.target);
  }
});
document.addEventListener('input', (event) => {
  if (activeDatePicker?.input === event.target) activeDatePicker.close();
}, true);
document.addEventListener('keydown', (event) => {
  if (event.altKey && event.key === 'ArrowDown' && event.target.matches?.(datePickerField) && !event.target.readOnly) {
    event.preventDefault();
    openDatePicker(event.target, true);
  }
});

function openItemConversion(from, item, { unscheduled = false } = {}) {
  const toTask = from === 'event';
  const title = unscheduled ? unscheduleLabel : toTask ? 'Chuyển thành công việc' : 'Chuyển thành sự kiện';
  const messages = [];
  if (toTask && item.occ) messages.push('Thao tác chỉ chuyển lần xuất hiện đang chọn trong chuỗi.');
  if (toTask && !unscheduled && (item.allDay ? item.end > ymd(addDays(item._s, 1)) : item._e - item._s > DAY)) {
    messages.push('Công việc sẽ hiển thị cả ngày vào ngày bắt đầu của sự kiện.');
  }
  if (toTask && item.attendees?.length) messages.push('Danh sách khách mời không được chuyển sang công việc.');
  if (!toTask && (item.done || item.priority === 'high' || item.priority === 'low')) messages.push('Trạng thái hoàn thành và mức ưu tiên thuộc về công việc.');
  const needsDate = !toTask && !item.due;
  modal(`<h2>${title}</h2><p>${esc(item.title)}</p>
    ${messages.map((line) => `<p class="note">${line}</p>`).join('')}
    ${needsDate ? `<label for="convert_day">Ngày của sự kiện cả ngày</label><input id="convert_day" type="date" value="${ymd(S.date)}" required>` : ''}
    <div class="actions"><button type="button" class="btn ghost" id="convert_cancel">Huỷ</button><button type="button" class="btn" id="convert_submit">Chuyển đổi</button></div>`, (m) => {
    const submit = $('#convert_submit', m);
    const date = $('#convert_day', m);
    $('#convert_cancel', m).onclick = closeModal;
    (date || submit).focus();
    submit.onclick = async () => {
      if (date && !date.reportValidity()) return;
      submit.disabled = true;
      try {
        S.local = await ipc('item:convert', { from, id: item.id, occ: item.occ, day: date?.value, unscheduled });
        if (m.isConnected) closeModal();
        if (unscheduled) revealUnscheduledTasks();
        else { render(); toast(toTask ? 'Đã chuyển thành công việc' : 'Đã chuyển thành sự kiện'); }
      } catch (error) { toast(error.message, true); }
      finally { submit.disabled = false; }
    };
  });
}

function previewRange(start, end, allDay) {
  const last = allDay ? addDays(end, -1) : end;
  const starts = previewDay.format(start), ends = previewDay.format(last);
  if (allDay) return `${sameDay(start, last) ? starts : starts + ' – ' + ends} · Cả ngày`;
  return sameDay(start, last) ? `${starts} · ${fmtTime(start)} – ${fmtTime(last)}`
    : `${starts}, ${fmtTime(start)} – ${ends}, ${fmtTime(last)}`;
}

function openEventPreview(event, anchor) {
  const calendar = calOf(event);
  const guests = (event.attendees || []).filter(Boolean);
  const when = previewRange(event._s, event._e, event.allDay) + (event._rec ? ' · Lặp lại' : '');
  const rows = [
    ['Lịch', (calendar?.name || 'Lịch') + (event._ro ? ' · Chỉ đọc' : '')],
    ['Dự án', projectLists().find((list) => list.id === event.projectId)?.name],
    [event.creator ? 'Người tạo' : 'Người tổ chức', event.creator || event.organizer],
    ['Địa điểm', event.location], ['Khách mời', guests.join(', ')], ['Mô tả', event.description]
  ];
  const actions = [], menu = [];
  const external = (url) => ipc('open:external', url);
  if (!event._ro) {
    actions.push({ id: 'edit', label: 'Chỉnh sửa sự kiện', run: () => openEvent(event) },
      { id: 'delete', label: 'Xóa sự kiện', close: true, run: () => deleteEvent(event) });
    menu.push({ id: 'copy', label: 'Tạo bản sao', run: () => openEvent(null, {
      title: event.title, start: event._s, end: event._e, cal: calendar ? calKey(calendar) : undefined, allDay: event.allDay,
      location: event.location, description: event.description, color: event.color, busy: event.busy, visibility: event.visibility, projectId: event.projectId
    }) });
    if (canUnscheduleEvent(event)) menu.unshift({ id: 'unschedule', label: unscheduleLabel, run: () => openItemConversion('event', event, { unscheduled: true }) });
    if (event.accountId === 'local') menu.unshift({ id: 'convert', label: 'Chuyển thành công việc', run: () => openItemConversion('event', event) });
  }
  if (guests.length) actions.push({ id: 'email', label: 'Soạn email cho khách mời', run: () => ipc('event:compose-mail', { recipients: guests, subject: event.title }) });
  if (/^https:\/\//i.test(event.meetLink || '')) actions.push({ id: 'join', label: 'Tham gia cuộc họp', run: () => external(event.meetLink) });
  if (/^https:\/\//i.test(event.link || '')) menu.push({ id: 'web', label: 'Mở trên web', run: () => external(event.link) });
  openItemPreview(event, anchor, { kind: 'ev', when, rows, actions, menu });
}

function openTaskPreview(task, anchor) {
  const day = task._d || (task.due ? parseYmd(task.due) : null);
  const start = day && task.time ? taskDate(task.due, task.time) : null;
  const range = ProjectStats.parentAllDayRange(task);
  const when = range ? previewRange(parseYmd(range.first), addDays(parseYmd(range.last), 1), true) + ' · ' + range.days + ' ngày'
    : start ? previewRange(start, new Date(+start + taskDuration(task) * MINUTE), false)
    : day ? `${previewDay.format(day)} · Cả ngày` : 'Chưa đặt hạn';
  const account = S.accounts.find((a) => a.id === task.accountId);
  const rows = [
    ['Danh sách', listOf(task)?.name],
    ['Tiến độ', parentProgressLabel(task)],
    ['Lịch', allCals().find((c) => calKey(c) === task.calendarKey)?.name],
    ['Hạn chót dự án', task.project?.deadline !== task.due && projectDate(task.project?.deadline) ? previewDay.format(projectDate(task.project.deadline)) : null],
    ['Người phụ trách', task.project?.assignee],
    ['Tài khoản', account?.name || account?.email],
    ['Mức ưu tiên', { high: 'Cao', low: 'Thấp' }[task.priority]],
    ['Ghi chú', task.notes]
  ];
  const actions = [
    { id: 'edit', label: 'Chỉnh sửa công việc', run: () => openTask(task) },
    { id: 'delete', label: 'Xóa công việc', close: true, run: () => deleteTask(task) },
    { id: 'complete', label: parentProgressLabel(task) ? 'Mở danh sách việc con' : task.done ? 'Đánh dấu chưa hoàn thành' : 'Đánh dấu hoàn thành',
      close: true, run: () => parentProgressLabel(task) ? openProjectCard(task, listOf(task)) : saveTask({ ...task, done: !task.done }) }
  ];
  const menu = [{ id: 'copy', label: 'Tạo bản sao', run: () => openTask(null, { ...tkPayload(task), list: task.accountId + '|' + task.listId }) }];
  if (task.accountId === 'local') menu.unshift({ id: 'convert', label: 'Chuyển thành sự kiện', run: () => openItemConversion('task', task) });
  if (canUnscheduleTask(task)) menu.unshift({ id: 'unschedule', label: unscheduleLabel, close: true, run: () => unscheduleTask(task) });
  openItemPreview(task, anchor, { kind: 'task', when, rows, actions, menu });
}

const previewIcons = { edit: '✎', delete: '🗑︎', email: '✉', join: '▷', more: '⋮', close: '×' };
function previewIcon(id, label) {
  return `<button type="button" class="event-preview-icon" data-preview-action="${id}" aria-label="${esc(label)}" title="${esc(label)}"${id === 'more' ? ' aria-expanded="false" aria-controls="event_preview_options"' : ''}><span aria-hidden="true">${previewIcons[id]}</span></button>`;
}
function openItemPreview(item, anchor, { kind, when, rows, actions, menu }) {
  closeModal();
  const panel = document.createElement('section');
  panel.className = 'event-preview' + (kind === 'task' ? ' task-preview' : '');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'event_preview_title');
  const actionMap = new Map([...actions, ...menu].map((action) => [action.id, action]));
  const completion = actionMap.get('complete');
  panel.innerHTML = `
    <div class="event-preview-toolbar" role="group" aria-label="Thao tác">
      ${actions.filter(({ id }) => id !== 'complete').map(({ id, label }) => previewIcon(id, label)).join('')}
      ${menu.length ? `<div class="event-preview-more">
        ${previewIcon('more', 'Tùy chọn khác')}
        <div class="event-preview-menu" id="event_preview_options" hidden>${menu.map(({ id, label }) => `<button type="button" data-preview-action="${id}">${esc(label)}</button>`).join('')}</div>
      </div>` : ''}
      ${previewIcon('close', 'Đóng chi tiết')}
    </div>
    <header class="event-preview-heading">
      <span class="event-preview-color" style="background:${esc(item._c || TASK_DEFAULT)}"></span>
      <h2 id="event_preview_title">${esc(item.title)}</h2>
    </header>
    <p class="event-preview-when">${esc(when)}</p>
    <dl class="event-preview-details">${rows.filter(([, value]) => value).map(([label, value]) =>
      `<dt>${esc(label)}</dt><dd>${esc(value)}</dd>`).join('')}</dl>
    ${completion ? `<footer class="event-preview-actions"><button type="button" class="btn" data-preview-action="complete">${esc(completion.label)}</button></footer>` : ''}`;
  const origin = anchor.closest('#main');
  const dateOf = (el) => {
    const data = el.closest('.col,.m-cell')?.dataset;
    return data?.date || data?.day;
  };
  const anchorDate = dateOf(anchor);
  const firstAction = $('.event-preview-icon', panel);
  const more = $('[data-preview-action="more"]', panel);
  const options = $('.event-preview-menu', panel);

  function position() {
    if (!anchor.isConnected) {
      const candidates = $$(`[data-${kind}]`, origin || document).filter((el) => el.dataset[kind] === item._key);
      anchor = candidates.find((el) => dateOf(el) === anchorDate) || candidates[0];
      if (!anchor) return dispose();
    }
    const bounds = anchor.getBoundingClientRect();
    const clipping = anchor.closest('.tg-body,.allday,.scroll,.t-main,#sidebar')?.getBoundingClientRect();
    const top = Math.max(bounds.top, clipping?.top ?? 0);
    const bottom = Math.min(bounds.bottom, clipping?.bottom ?? window.innerHeight);
    if (top >= bottom) return dispose();
    if (anchor.matches('.schedule-block')) anchor.classList.add('preview-selected');
    const gap = 10, width = panel.offsetWidth, height = panel.offsetHeight;
    const right = bounds.right + gap, left = bounds.left - width - gap;
    const x = right + width <= window.innerWidth - gap ? right : left >= gap ? left : bounds.right - width - gap;
    panel.style.left = clamp(x, gap, Math.max(gap, window.innerWidth - width - gap)) + 'px';
    panel.style.top = clamp(top, gap, Math.max(gap, window.innerHeight - height - gap)) + 'px';
  }

  function outside(e) { if (!panel.contains(e.target)) dispose(); }
  function dispose(restoreFocus = false) {
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', position);
    panel.remove();
    anchor?.classList.remove('preview-selected');
    itemPreview = undefined;
    if (restoreFocus && anchor?.isConnected) ($('[data-task-open]', anchor) || anchor).focus({ preventScroll: true });
  }

  panel.onclick = async (e) => {
    const control = e.target.closest('[data-preview-action]');
    if (!control) return;
    const name = control.dataset.previewAction;
    if (name === 'close') return dispose(true);
    if (name === 'more') {
      options.hidden = !options.hidden;
      control.setAttribute('aria-expanded', String(!options.hidden));
      if (!options.hidden) $('button', options).focus({ preventScroll: true });
      return;
    }
    const action = actionMap.get(name);
    if (!action) return;
    if (action.close) dispose();
    if (options?.contains(control)) {
      options.hidden = true;
      more.setAttribute('aria-expanded', 'false');
      more.focus({ preventScroll: true });
    }
    try { await action.run(); } catch (error) { toast(error.message, true); }
  };
  panel.onkeydown = (e) => {
    if (e.key !== 'Escape' || !options || options.hidden) return;
    e.stopPropagation();
    options.hidden = true;
    more.setAttribute('aria-expanded', 'false');
    more.focus({ preventScroll: true });
  };

  itemPreview = { dispose, position };
  $('#modalRoot').append(panel);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('scroll', position, { capture: true, passive: true });
  window.addEventListener('resize', position);
  position();
  if (panel.isConnected) firstAction.focus({ preventScroll: true });
}
