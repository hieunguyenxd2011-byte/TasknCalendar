// Chế độ Tháng, Năm, Lịch biểu, kết quả tìm kiếm.
'use strict';

/* --- Tháng --- */
function itemsByDay(start, count) {
  const end = addDays(start, count);
  const days = Array.from({ length: count }, (_, i) => ({ date: addDays(start, i), events: [], tasks: [], subtasks: [] }));
  const byDate = new Map(days.map((day, i) => [ymd(day.date), i]));
  for (const event of events(start, end)) {
    const first = event._s < start ? 0 : byDate.get(ymd(event._s));
    for (let i = first; i < days.length && days[i].date < event._e; i++) days[i].events.push(event);
  }
  for (const task of tasks(start, end)) {
    const range = ProjectStats.parentAllDayRange(task);
    if (!range) { days[byDate.get(ymd(task._d))]?.tasks.push(task); continue; }
    const first = range.first < ymd(start) ? 0 : byDate.get(range.first);
    for (let i = first; i < days.length && ymd(days[i].date) <= range.last; i++) days[i].tasks.push(task);
  }
  for (const item of calendarSubtasks(start, end)) {
    const from = item.start < +start ? 0 : byDate.get(ymd(new Date(item.start)));
    for (let i = from; i < days.length && +days[i].date < item.end; i++) days[i].subtasks.push(item);
  }
  for (const day of days) day.events.sort((a, b) => (b.allDay - a.allDay) || a._s - b._s);
  return days;
}
// Bản web bọc giờ trong thẻ riêng để ẩn được trên màn hình hẹp.
const chipTime = (text) => (window.api.platform === 'web' ? `<span class="chip-time">${esc(text)} </span>` : esc(text) + ' ');
function monthTaskTiming(task, endOfDay) {
  if (!task.time || task.done) return '';
  const start = +taskDate(task.due, task.time);
  return scheduleTiming(start, Math.min(start + taskDuration(task) * MINUTE, +endOfDay));
}

function renderMonth(m) {
  const first = new Date(S.date.getFullYear(), S.date.getMonth(), 1), gs = weekStart(first), today = new Date();
  const nw = S.settings.showWeekends === false, ncol = nw ? 5 : 7, colSt = `style="grid-template-columns:repeat(${ncol},1fr)"`;
  let h = `<div class="month"><div class="m-head" ${colSt}>` + Array.from({ length: 7 }, (_, i) => (S.settings.weekStart + i) % 7).filter((w) => !nw || w % 6 !== 0).map((w) => `<div>${['CHỦ NHẬT', 'THỨ 2', 'THỨ 3', 'THỨ 4', 'THỨ 5', 'THỨ 6', 'THỨ 7'][w]}</div>`).join('') + `</div><div class="m-grid" ${colSt}>`;
  for (const { date: d, events: items, tasks: tl, subtasks } of itemsByDay(gs, 42)) {
    if (nw && d.getDay() % 6 === 0) continue;
    const total = items.length + tl.length + subtasks.length, max = 3;
    const endOfDay = addDays(d, 1);
    const chips = [...items.slice(0, max).map((e) => `<div class="chip schedule-block${pastClass(e)}" style="--block-color:${esc(e._c)}" ${eventData(e)} ${scheduleTiming(Math.max(+e._s, +d), Math.min(+e._e, +endOfDay))} title="${esc(calTitle(e))}">${e._rec ? '↻ ' : ''}${e.allDay ? '' : chipTime(fmtTime(e._s))}${calName(e)}</div>`),
      ...tl.slice(0, Math.max(0, max - items.length)).map((t) => `<div class="chip schedule-block task calendar-task ${t.done ? 'done' : ''}" style="--block-color:${esc(t._c)}" ${taskData(t, true)} ${monthTaskTiming(t, endOfDay)}>${calendarTaskCheck(t)}${calendarTaskLabel(calName(t), '', t.time ? chipTime(fmtTime(taskDate(t.due, t.time))) : '')}</div>`),
      ...subtasks.slice(0, Math.max(0, max - items.length - tl.length)).map((item) => `<div class="chip schedule-block task calendar-task calendar-subtask${item.done ? ' done' : ''}" style="--block-color:${esc(item._c)}" ${calendarSubtaskAttrs(item)}>${calendarSubtaskContent(item)}</div>`)];
    h += `<div class="m-cell ${d.getMonth() !== first.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''}" data-day="${ymd(d)}"><div class="n">${d.getDate()}</div>${lunarTag(d, sameDay(d, gs))}${chips.join('')}${total > max ? `<div class="more">+${total - max} nữa</div>` : ''}</div>`;
  }
  m.innerHTML = h + '</div></div>';
  updateScheduleHighlights(+today, m);
  bindMonth($('.m-grid', m));
}

// Kéo sự kiện, công việc sang ngày khác ở chế độ Tháng; giữ Ctrl để sao chép.
function bindMonth(grid) {
  grid.onpointerdown = startPendingCalendarDrag = (start, pending) => {
    if (start.button !== 0 || !start.isPrimary || cancelGridDrag || start.target.closest('[data-chk],[data-sub-check]')) return;
    const chip = pending?.source || start.target.closest('.chip'), origin = chip?.closest('.m-cell');
    if (!pending && !origin) return;
    const event = chip.dataset.ev && findEvent(chip.dataset.ev);
    const task = pending?.task || (chip.dataset.task && findTask(chip.dataset.task));
    const subtask = chip.dataset.subParent && calendarSubtaskDrag(chip);
    if (!subtask && !task && !(event && !event._ro)) return;
    const pendingZone = pending ? null : pendingDropZone(event || task, Boolean(event));
    const label = document.createElement('div');
    label.className = 'drag-time';
    let dragging = false, target;
    const hold = holdToDrag(start, chip, () => cleanup());

    const cellAt = (point) => {
      const cell = document.elementFromPoint(point.clientX, point.clientY)?.closest('.m-cell');
      return cell && grid.contains(cell) ? cell : null;
    };
    function move(point) {
      if (point.pointerId !== start.pointerId || !hold.ready(point)) return;
      if (!dragging) {
        if (Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) < 4) return;
        dragging = true;
        suppressGridClick = true;
        chip.classList.add('drag-origin');
        if (pending) {
          grid.setPointerCapture(start.pointerId);
          beginPendingCalendarDrag();
        }
        document.body.append(label);
      }
      target?.classList.remove('drop-target');
      target = pendingZone?.at(point) ? null : cellAt(point);
      target?.classList.add('drop-target');
      label.hidden = !target;
      if (!target) return;
      const day = parseYmd(target.dataset.day);
      const title = subtask ? chip.querySelector('.t').textContent : calTitle(event || task);
      label.textContent = `${!pending && point.ctrlKey ? 'Sao chép · ' : ''}${title} → ${day.getDate()}/${day.getMonth() + 1}`;
      label.style.left = clamp(point.clientX + 14, 8, Math.max(8, window.innerWidth - label.offsetWidth - 8)) + 'px';
      label.style.top = clamp(point.clientY + 16, 8, Math.max(8, window.innerHeight - label.offsetHeight - 8)) + 'px';
    }
    function cleanup() {
      hold.end();
      pendingZone?.clear();
      if (pending && grid.hasPointerCapture(start.pointerId)) grid.releasePointerCapture(start.pointerId);
      cancelGridDrag = undefined;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', finish);
      document.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      chip.classList.remove('drag-origin');
      target?.classList.remove('drop-target');
      label.remove();
    }
    function finish(point) {
      if (point.pointerId !== start.pointerId) return;
      const unschedule = dragging && pendingZone?.at(point);
      const drop = dragging && !unschedule ? cellAt(point) : null;
      cleanup();
      if (unschedule) return pendingZone.save();
      if (!drop) return;
      if (pending) return schedulePendingTask(task, { day: parseYmd(drop.dataset.day), allDay: true });
      const from = parseYmd(origin.dataset.day), to = parseYmd(drop.dataset.day);
      const days = ProjectStats.daysBetween(origin.dataset.day, drop.dataset.day);
      if (!days) return;
      if (subtask) return shiftCalendarSubtask(subtask, from, to, {}, point.ctrlKey);
      if (task && ProjectStats.parentAllDayRange(task)) return shiftCalendarParent(task, from, to, point.ctrlKey);
      if (task) {
        saveTask({ ...task, id: point.ctrlKey ? undefined : task.id, due: ymd(addDays(parseYmd(task.due), days)) });
        return;
      }
      const dates = event.allDay
        ? { start: ymd(addDays(parseYmd(event.start), days)), end: ymd(addDays(parseYmd(event.end), days)) }
        : { start: addDays(event._s, days).toISOString(), end: addDays(event._e, days).toISOString() };
      if (point.ctrlKey) copyEvent(event, dates);
      else updateEvent(event, dates);
    }

    if (!pending) start.preventDefault();
    cancelGridDrag = cleanup;
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  };
}

/* --- Năm --- */
function renderYear(m) {
  const y = S.date.getFullYear(), today = new Date(), y0 = new Date(y, 0, 1), y1 = new Date(y + 1, 0, 1), has = new Set();
  const evs = events(y0, y1), tks = tasks(y0, y1);
  evs.forEach((e) => { for (let d = sod(e._s < y0 ? y0 : e._s); d < e._e && d < y1; d = addDays(d, 1)) has.add(ymd(d)); });
  for (const t of tks) {
    const range = ProjectStats.parentAllDayRange(t);
    if (!range) { has.add(ymd(t._d)); continue; }
    for (let d = new Date(Math.max(+parseYmd(range.first), +y0)); d < y1 && ymd(d) <= range.last; d = addDays(d, 1)) has.add(ymd(d));
  }
  for (const item of calendarSubtasks(y0, y1)) {
    for (let d = sod(new Date(Math.max(item.start, +y0))); +d < item.end && d < y1; d = addDays(d, 1)) has.add(ymd(d));
  }
  const heads = Array.from({ length: 7 }, (_, i) => DOW[(S.settings.weekStart + i) % 7]);
  let h = '<div class="scroll"><div class="year">';
  for (let mo = 0; mo < 12; mo++) {
    const first = new Date(y, mo, 1), lead = (first.getDay() - S.settings.weekStart + 7) % 7, dim = new Date(y, mo + 1, 0).getDate();
    h += `<div class="y-mo"><div class="y-t" data-day="${ymd(first)}" data-ym="1">Tháng ${mo + 1}</div><div class="y-g">` + heads.map((x) => `<i>${x}</i>`).join('') + '<span></span>'.repeat(lead);
    for (let d = 1; d <= dim; d++) { const dt = new Date(y, mo, d); h += `<b class="y-d ${sameDay(dt, today) ? 'today' : ''} ${has.has(ymd(dt)) ? 'has' : ''}" data-day="${ymd(dt)}">${d}</b>`; }
    h += '</div></div>';
  }
  m.innerHTML = h + '</div></div>';
}

/* --- Lịch biểu --- */
const agendaEvent = (e) => `<div class="ag-row${pastClass(e)}" ${eventData(e)}><span class="dot" style="background:${esc(e._c)}"></span><span class="tm">${e.allDay ? 'Cả ngày' : fmtTime(e._s) + ' – ' + fmtTime(e._e)}</span><span>${e._rec ? '↻ ' : ''}${esc(calTitle(e))}</span>${e.location ? `<span class="tag">${esc(e.location)}</span>` : ''}</div>`;
const agendaTask = (t) => `<div class="ag-row" ${taskData(t, true)}>${calendarTaskCheck(t)}<span class="tm">${t.time ? fmtTime(taskDate(t.due, t.time)) : 'Công việc'}</span><span class="t-title ${t.done ? 'done' : ''}" data-task-open ${taskTrigger}>${esc(calTitle(t))}</span></div>`;
const agendaSubtask = (item) => `<div class="ag-row calendar-subtask${item.done ? ' done' : ''}" ${calendarSubtaskAttrs(item)}><span class="dot" style="background:${esc(item._c)}"></span><span class="tm">${item.time ? esc(fmtTime(new Date(item.start))) : 'Cả ngày'}</span>${calendarSubtaskContent(item)}</div>`;
function renderAgenda(m) {
  const today = new Date(); let h = '<div class="scroll">', any = false;
  for (const { date: d, events: items, tasks: tl, subtasks } of itemsByDay(sod(S.date), 60)) {
    if (!items.length && !tl.length && !subtasks.length) continue; any = true;
    h += `<div class="ag-day"><div class="ag-date ${sameDay(d, today) ? 'today' : ''}"><b>${d.getDate()}</b>Thg ${d.getMonth() + 1}, ${DOW[d.getDay()]}${showLunar() ? '<br>' : ''}${lunarTag(d, true)}</div><div>` +
      items.map(agendaEvent).join('') + tl.map(agendaTask).join('') + subtasks.map(agendaSubtask).join('') + '</div></div>';
  }
  m.innerHTML = h + (any ? '' : '<div class="empty">Không có sự kiện nào trong 60 ngày tới.<br>Nhấn “＋ Tạo” để thêm sự kiện.</div>') + '</div>';
  updateCalendarAging(+today, m);
}

/* --- Kết quả tìm kiếm --- */
const SEARCH_LIMIT = 400;
function searchRange() { const today = sod(new Date()); return { from: addDays(today, -365), to: addDays(today, 731) }; }
function renderSearch(m) {
  const today = sod(new Date()), { from, to } = searchRange();
  const inRange = events(from, to, { remote: S.found || S.rEvents });
  // Sự kiện cục bộ không lặp được tìm ở mọi thời điểm.
  const shown = new Set(inRange.map((e) => e._key));
  const single = events(new Date(1900, 0, 1), new Date(2200, 0, 1), { local: S.local.events.filter((e) => !e.recurrence), remote: [], holidays: false });
  const found = SearchResults.limitSeries([...inRange, ...single.filter((e) => !shown.has(e._key))], today);
  const taskRows = tasks();
  const all = [...found.map((e) => ({ day: sod(e._s), time: +e._s, event: e })),
    ...taskRows.filter((t) => t._d).map((t) => ({ day: t._d, time: t.time ? +taskDate(t.due, t.time) : +t._d, task: t }))];
  const { rows, hidden: omitted } = SearchResults.nearest(all, today, SEARCH_LIMIT);
  const undated = taskRows.filter((t) => !t._d);
  const date = (d) => `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
  const days = new Map();
  for (const row of rows) {
    const key = ymd(row.day);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(row);
  }
  const previous = $('.search-results', m);
  const keep = previous?.dataset.query === S.q && previous.dataset.loaded === String(!!S.found) ? previous.scrollTop : null;
  let h = `<div class="scroll search-results" data-query="${esc(S.q)}" data-loaded="${!!S.found}"><p class="note search-note">Sự kiện lặp, ngày lễ và lịch Google/Outlook được tìm từ ${date(from)} đến ${date(addDays(to, -1))}.${S.accounts.length && !S.found ? ' Đang tìm trong tài khoản…' : ''}${omitted ? ` Còn ${omitted} kết quả xa hơn, hãy nhập thêm chữ để thu hẹp.` : ''}</p>`;
  for (const [key, items] of days) {
    const d = parseYmd(key);
    h += `<div class="ag-day" ${d >= today ? 'data-upcoming' : ''}><div class="ag-date ${sameDay(d, today) ? 'today' : ''}"><b>${d.getDate()}</b>Thg ${d.getMonth() + 1}, ${d.getFullYear()}<br>${DOW[d.getDay()]}</div><div>` +
      items.map((row) => (row.event ? agendaEvent(row.event) : agendaTask(row.task))).join('') + '</div></div>';
  }
  if (undated.length) h += `<div class="ag-day"><div class="ag-date">Chưa đặt ngày</div><div>${undated.map(agendaTask).join('')}</div></div>`;
  m.innerHTML = h + (rows.length || undated.length ? '' : '<div class="empty">Không tìm thấy kết quả.</div>') + '</div>';
  updateCalendarAging(Date.now(), m);
  const scroller = $('.search-results', m), upcoming = $('[data-upcoming]', scroller);
  // Mở danh sách ngay tại kết quả từ hôm nay trở đi.
  const margin = parseFloat(getComputedStyle(scroller).paddingTop) || 0;
  scroller.scrollTop = keep ?? (upcoming ? upcoming.getBoundingClientRect().top - scroller.getBoundingClientRect().top - margin : scroller.scrollHeight);
}
