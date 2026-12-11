// Khung tạo nhanh sự kiện, công việc.
'use strict';

function openQuickCreate(init, anchorX) {
  closeModal();
  const availableCalendars = taskCalendars();
  const calendars = availableCalendars.filter((c) => !c.readOnly);
  const lists = taskLists().filter((list) => !list.project?.archived);
  const cal = defaultCalendar(init.cal, calendars);
  const taskCal = defaultCalendar(init.cal, availableCalendars);
  const form = document.createElement('form');
  form.className = 'quick-create';
  form.setAttribute('role', 'dialog');
  form.setAttribute('aria-label', 'Tạo trên lịch');
  form.noValidate = true;
  const initialDay = sod(init.start);
  const initialAllDayEnd = new Date(Math.max(+initialDay, +sod(new Date(+init.end - 1))));
  form.innerHTML = `
    <div class="quick-header">
      <input name="title" type="text" placeholder="Thêm tiêu đề" aria-label="Tiêu đề" autocomplete="off">
      <button type="button" class="icon-btn sm quick-close" aria-label="Đóng" title="Đóng">×</button>
    </div>
      <fieldset class="quick-kinds" aria-label="Loại mục">
        <label><input type="radio" name="kind" value="event" checked><span>Sự kiện</span></label>
        <label><input type="radio" name="kind" value="task"><span>Công việc</span></label>
        <label><input type="radio" name="kind" value="appointment"><span>Cuộc hẹn</span></label>
      </fieldset>
    <details class="quick-row quick-schedule">
      <summary><span class="quick-symbol" aria-hidden="true">◷</span><span class="quick-time-summary"></span></summary>
      <div class="quick-row-body quick-times">
        <label class="quick-day">Ngày<input name="startDay" type="date" value="${ymd(init.start)}"></label>
        <label class="quick-time">Bắt đầu<input name="startTime" type="time" value="${hhmm(init.start)}"></label>
        <label class="quick-day quick-end">Ngày kết thúc<input name="endDay" type="date" value="${ymd(init.end)}"></label>
        <label class="quick-time quick-end">Kết thúc<input name="endTime" type="time" value="${hhmm(init.end)}"></label>
        <label class="quick-day quick-event-end" hidden>Ngày kết thúc<input name="allDayEnd" type="date" value="${ymd(initialAllDayEnd)}"></label>
      </div>
    </details>
    <label class="quick-all-day"><input name="allDay" type="checkbox" ${init.allDay ? 'checked' : ''}> Cả ngày</label>
    <details class="quick-row quick-guests quick-event-details">
      <summary><span class="quick-symbol" aria-hidden="true">♙</span><span class="quick-guest-summary">Thêm khách mời</span></summary>
      <div class="quick-row-body"><input name="guests" type="text" aria-label="Email khách mời" placeholder="Email, cách nhau bằng dấu phẩy"></div>
    </details>
    <label class="quick-row quick-meet" hidden><span class="quick-symbol" aria-hidden="true">▣</span><span class="quick-meet-label"></span><input name="meet" type="checkbox"></label>
    <details class="quick-row quick-event-details">
      <summary><span class="quick-symbol" aria-hidden="true">⌖</span><span class="quick-location-summary">Thêm địa điểm</span></summary>
      <div class="quick-row-body"><input name="location" type="text" aria-label="Địa điểm" placeholder="Địa điểm"></div>
    </details>
    <details class="quick-row">
      <summary><span class="quick-symbol" aria-hidden="true">☰</span><span class="quick-note-summary">Thêm mô tả</span></summary>
      <div class="quick-row-body"><textarea name="notes" rows="2" aria-label="Mô tả hoặc ghi chú" placeholder="Mô tả hoặc liên kết tài liệu"></textarea></div>
    </details>
    <label class="quick-row quick-select quick-calendar"><span class="quick-symbol" aria-hidden="true">▦</span><span>Lịch</span><select name="calendar">${calendarOptions(calendars, cal && calKey(cal))}</select></label>
    <label class="quick-row quick-select quick-project" hidden><span class="quick-symbol" aria-hidden="true">◫</span><span>Dự án</span><select name="project"><option value="">Không gắn dự án</option>${lists.filter((l) => l.project).map((l) => `<option value="${esc(l.id)}">${esc(l.name)}</option>`).join('')}</select></label>
    <label class="quick-row quick-select quick-task-calendar" hidden><span class="quick-symbol" aria-hidden="true">▦</span><span>Lịch</span><select name="taskCalendar"><option value="">Không gán lịch</option>${calendarOptions(availableCalendars, taskCal && calKey(taskCal))}</select></label>
    <label class="quick-row quick-select quick-list" hidden><span class="quick-symbol" aria-hidden="true">☷</span><span>Danh sách / Dự án</span><select name="list">${lists.map((l) => `<option value="${esc(listKey(l))}">${esc(l.name)}</option>`).join('')}</select></label>
    <p class="quick-error" role="alert" hidden></p>
    <div class="quick-actions">
      <button type="button" class="btn ghost quick-more">Tùy chọn khác</button>
      <button type="submit" class="btn quick-save">Lưu</button>
    </div>`;
  const f = form.elements;
  const error = $('.quick-error', form);
  const saveButton = $('.quick-save', form);
  const moreButton = $('.quick-more', form);
  const draft = document.createElement('div');
  draft.className = 'ev ghost schedule-block quick-draft';
  const draftTitle = document.createElement('span');
  const draftTime = document.createElement('span');
  draft.append(draftTitle, draftTime);
  const draftRow = document.createElement('div');
  draftRow.className = 'tg-head quick-draft-row';
  draftRow.innerHTML = '<div class="gutter"></div><div class="tg-days"></div>';
  const draftTrack = $('.tg-days', draftRow);
  let previousStart = init.start, previousDay = initialDay;
  let saving = false;
  const isTask = () => f.kind.value === 'task';
  const isAllDay = () => f.kind.value !== 'appointment' && f.allDay.checked;
  const calendarStart = () => parseYmd(f.startDay.value);
  const calendarEnd = () => addDays(isTask() ? calendarStart() : parseYmd(f.allDayEnd.value), 1);
  const startDate = () => taskDate(f.startDay.value, f.startTime.value || '00:00');
  const endDate = () => taskDate(f.endDay.value, f.endTime.value || '00:00');
  const provider = () => S.accounts.find((a) => a.id === f.calendar.value.split('|')[0])?.provider;
  // Chỉ sự kiện trên lịch cục bộ gắn được với dự án.
  const eventProject = {
    allowed: () => f.project.options.length > 1 && f.calendar.value.split('|')[0] === 'local',
    value: () => (eventProject.allowed() ? f.project.value : ''),
  };

  function syncFields() {
    const task = isTask(), pv = provider();
    const allDay = isAllDay();
    $$('.quick-calendar,.quick-event-details', form).forEach((el) => { el.hidden = task; });
    $('.quick-time:not(.quick-end)', form).hidden = allDay;
    $$('.quick-end', form).forEach((el) => { el.hidden = allDay || (task && !f.startTime.value); });
    $('.quick-all-day', form).hidden = f.kind.value === 'appointment';
    $('.quick-event-end', form).hidden = task || !allDay;
    $('.quick-list', form).hidden = !task;
    $('.quick-task-calendar', form).hidden = !task;
    $('.quick-project', form).hidden = task || !eventProject.allowed();
    $('.quick-meet', form).hidden = task || !pv;
    $('.quick-meet-label', form).textContent = pv === 'google' ? 'Thêm Google Meet' : 'Thêm Microsoft Teams';
    const start = allDay ? calendarStart() : startDate(), end = allDay ? calendarEnd() : endDate();
    $('.quick-time-summary', form).textContent = Number.isFinite(+start)
      ? allDay && end > start ? previewRange(start, end, true)
        : allDay || (task && !f.startTime.value) ? `${previewDay.format(start)} · Cả ngày`
          : Number.isFinite(+end) ? previewRange(start, end, false) : previewDay.format(start)
      : 'Chọn ngày và giờ';
    const guests = guestEmails(f.guests.value).length;
    $('.quick-guest-summary', form).textContent = guests ? `${guests} khách mời` : 'Thêm khách mời';
    $('.quick-location-summary', form).textContent = f.location.value.trim() || 'Thêm địa điểm';
    $('.quick-note-summary', form).textContent = f.notes.value.trim() ? 'Mô tả đã nhập' : 'Thêm mô tả';
    f.title.placeholder = f.kind.value === 'appointment' ? 'Tên cuộc hẹn' : 'Thêm tiêu đề';
    saveButton.textContent = !task && pv && guests ? 'Lưu và gửi lời mời' : 'Lưu';
  }

  function position() {
    const body = $('#tgBody');
    if (!body) return;
    const bounds = body.getBoundingClientRect();
    const anchor = draft.isConnected ? draft.getBoundingClientRect() : { left: anchorX, right: anchorX, top: bounds.top, bottom: bounds.top };
    const gap = 12, width = form.offsetWidth, height = form.offsetHeight;
    const beside = anchor.right + gap + width <= window.innerWidth || anchor.left - gap - width >= 0;
    const left = anchor.right + gap + width <= window.innerWidth ? anchor.right + gap : beside ? anchor.left - gap - width : anchorX - width / 2;
    let top = anchor.top;
    if (!beside) top = anchor.bottom + gap + height <= window.innerHeight ? anchor.bottom + gap : anchor.top - gap - height;
    form.style.left = clamp(left, gap, Math.max(gap, window.innerWidth - width - gap)) + 'px';
    form.style.top = clamp(top, Math.max(gap, Math.min(bounds.top, window.innerHeight - height - gap)), Math.max(gap, window.innerHeight - height - gap)) + 'px';
  }

  function draw() {
    const day = f.startDay.value, start = startDate(), task = isTask(), allDay = isAllDay();
    const selectedCalendar = task ? f.taskCalendar.value : f.calendar.value;
    const columns = $$('#tgBody .col[data-i]');
    const sameDate = columns.filter((col) => col.dataset.date === day);
    const col = sameDate.find((el) => el.dataset.calendar === selectedCalendar) || sameDate[0];
    const projectColor = task ? safeColor(lists.find((list) => listKey(list) === f.list.value)?.project?.color)
      : projectItemColor(f.calendar.value.split('|')[0], eventProject.value());
    const color = projectColor || availableCalendars.find((c) => calKey(c) === selectedCalendar)?.color || TASK_DEFAULT;
    draft.style.setProperty('--block-color', color);
    draftTitle.textContent = f.title.value.trim() || '(Chưa có tiêu đề)';
    draft.classList.toggle('task', task);
    const lastDay = f.allDayEnd.value;
    const allDayCols = !allDay ? [] : task ? (selectedCalendar && col ? [col] : sameDate)
      : columns.filter((el) => el.dataset.date >= day && el.dataset.date <= lastDay &&
        (!el.dataset.calendar || el === col));
    if (!Number.isFinite(+start) || (allDay ? !allDayCols.length : !col || (task && !f.startTime.value))) {
      draft.remove();
      draftRow.remove();
    } else if (allDay) {
      const index = Number(allDayCols[0].dataset.i), span = allDayCols.length;
      draft.style.left = `calc(${index / columns.length * 100}% + 2px)`;
      draft.style.width = `calc(${span / columns.length * 100}% - 4px)`;
      draft.style.top = '2px';
      draft.style.height = '20px';
      draftTime.textContent = '';
      if (draft.parentElement !== draftTrack) draftTrack.append(draft);
      const body = $('#tgBody');
      if (draftRow.nextElementSibling !== body) body.before(draftRow);
    } else {
      draftRow.remove();
      draft.style.removeProperty('left');
      draft.style.removeProperty('width');
      const hourPx = timeGridHourHeight(col.closest('.tg-body'));
      const midnight = +parseYmd(day);
      const end = +endDate();
      const top = clamp((start - midnight) / MINUTE, 0, DAY_MINUTES) / 60 * hourPx;
      const length = (end - +start) / 3600000 * hourPx;
      draft.style.top = top + 'px';
      draft.style.height = clamp(Number.isFinite(length) ? length : 0, 19, Math.max(19, 24 * hourPx - top)) + 'px';
      draftTime.textContent = fmtTime(start);
      if (draft.parentElement !== col) col.append(draft);
    }
    position();
  }

  function readFields(requireTitle) {
    const task = isTask(), allDay = isAllDay(), title = f.title.value.trim();
    const start = allDay ? calendarStart() : startDate(), end = allDay ? calendarEnd() : endDate();
    const time = allDay ? null : f.startTime.value || null;
    const durationMinutes = time ? (end - start) / MINUTE : null;
    const destination = task ? f.list.value : f.calendar.value;
    const attendees = guestEmails(f.guests.value);
    let message = '', invalidRow;
    if (requireTitle && !title) message = 'Hãy nhập tiêu đề.';
    else if (!f.startDay.value || !Number.isFinite(+start)) { message = 'Hãy chọn ngày bắt đầu.'; invalidRow = '.quick-schedule'; }
    else if (!task && allDay && !(end > start)) { message = 'Ngày kết thúc phải bằng hoặc sau ngày bắt đầu.'; invalidRow = '.quick-schedule'; }
    else if (!task && !allDay && !time) { message = 'Hãy chọn giờ bắt đầu.'; invalidRow = '.quick-schedule'; }
    else if (time && (!f.endTime.value || !(end > start))) { message = 'Thời gian kết thúc phải sau thời gian bắt đầu.'; invalidRow = '.quick-schedule'; }
    else if (task && time && !validTaskDuration(durationMinutes)) { message = 'Thời lượng công việc phải từ 1 phút đến 24 giờ.'; invalidRow = '.quick-schedule'; }
    else if (!destination) message = task ? 'Hãy chọn danh sách công việc.' : 'Hãy chọn lịch.';
    else if (requireTitle && !task && invalidGuest(attendees)) { message = 'Kiểm tra lại email khách mời.'; invalidRow = '.quick-guests'; }
    error.hidden = !message;
    error.textContent = message;
    if (message) {
      if (invalidRow) $(invalidRow, form).open = true;
      position();
      return null;
    }
    return {
      task, allDay, title, start, end, destination, calendarKey: f.taskCalendar.value || null, day: f.startDay.value, time, durationMinutes,
      notes: f.notes.value, location: f.location.value, attendees, guests: f.guests.value,
      meet: Boolean(provider() && f.meet.checked), appointment: f.kind.value === 'appointment'
    };
  }

  function outside(event) {
    if (!form.contains(event.target)) dispose();
  }

  function dispose() {
    if (form.contains(activeDatePicker?.input)) activeDatePicker.close();
    document.removeEventListener('pointerdown', outside, true);
    document.removeEventListener('scroll', position, true);
    window.removeEventListener('resize', position);
    draft.remove();
    draftRow.remove();
    form.remove();
    quickCreate = undefined;
  }

  form.oninput = (event) => {
    if (event.target === f.startDay && f.startDay.value) {
      const day = calendarStart();
      const span = Math.max(0, Math.round((parseYmd(f.allDayEnd.value) - previousDay) / DAY) || 0);
      f.allDayEnd.value = ymd(addDays(day, span));
      previousDay = day;
    }
    if (event.target === f.startDay || event.target === f.startTime) {
      const start = startDate(), end = endDate();
      if (f.startTime.value && Number.isFinite(+start)) {
        const duration = end > previousStart ? end - previousStart : +init.end - +init.start;
        const adjusted = new Date(+start + duration);
        f.endDay.value = ymd(adjusted);
        f.endTime.value = hhmm(adjusted);
        previousStart = start;
      }
    }
    if (event.target.name === 'kind' && f.kind.value === 'appointment') $('.quick-guests', form).open = true;
    error.hidden = true;
    syncFields();
    draw();
  };
  for (const row of $$('details', form)) row.addEventListener('toggle', position);
  $('.quick-close', form).onclick = dispose;
  moreButton.onclick = () => {
    const data = readFields(false);
    if (!data) return;
    if (data.task) openTask(null, { title: data.title, list: data.destination, calendarKey: data.calendarKey, due: data.day, time: data.time, durationMinutes: data.durationMinutes, notes: data.notes });
    else openEvent(null, {
      title: data.title, cal: data.destination, start: data.start, end: data.end, allDay: data.allDay, location: data.location,
      description: data.notes, guests: data.guests, meet: data.meet, appointment: data.appointment, projectId: eventProject.value()
    });
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (saving) return;
    const data = readFields(true);
    if (!data) return;
    saving = saveButton.disabled = moreButton.disabled = true;
    const [accountId, targetId] = data.destination.split('|');
    try {
      const saved = data.task
        ? await saveTask({ accountId, listId: targetId, title: data.title, calendarKey: data.calendarKey, due: data.day, time: data.time, durationMinutes: data.durationMinutes, notes: data.notes })
        : await saveEvent({
          accountId, calId: targetId, title: data.title,
          start: data.allDay ? ymd(data.start) : data.start.toISOString(),
          end: data.allDay ? ymd(data.end) : data.end.toISOString(),
          allDay: data.allDay, projectId: eventProject.value() || undefined, location: data.location, description: data.notes, busy: 'busy', meet: data.meet,
          attendees: data.attendees.length ? data.attendees : undefined
        });
      if (saved && quickCreate?.dispose === dispose) dispose();
    } finally {
      saving = saveButton.disabled = moreButton.disabled = false;
    }
  };

  quickCreate = { draw, dispose };
  $('#modalRoot').append(form);
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('scroll', position, { capture: true, passive: true });
  window.addEventListener('resize', position);
  syncFields();
  draw();
  f.title.focus({ preventScroll: true });
}
