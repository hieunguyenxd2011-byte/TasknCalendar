// Lưới giờ Ngày/Tuần và kéo thả trên lưới.
'use strict';

/* --- lưới giờ (Ngày / Tuần) --- */
function layoutColumns(segs, minLaneDuration = 0, minCardDuration = minLaneDuration) {
  segs.sort((a, b) => a.s - b.s || b.e - a.e);
  const laneEnd = (sg) => Math.max(sg.e, sg.s + Math.max(minLaneDuration, sg.minDuration || 0));
  const cardEnd = (sg) => Math.max(sg.e, sg.s + Math.max(minCardDuration, sg.minDuration || 0));
  let cluster = [], end = -Infinity; const out = [];
  const flush = () => {
    const cols = [], lanes = [];
    for (const sg of cluster) {
      const free = cols.findIndex((c) => laneEnd(c) <= sg.s);
      sg.col = free < 0 ? cols.length : free;
      cols[sg.col] = sg;
      (lanes[sg.col] ??= []).push(sg);
    }
    for (const sg of cluster) {
      sg.cols = cols.length;
      sg.span = 1;
      const end = cardEnd(sg);
      // Chỉ nới sang cột trống trong suốt chiều cao hiển thị của thẻ.
      for (let col = sg.col + 1; col < lanes.length; col++) {
        if (lanes[col].some((other) => other.s < end && sg.s < cardEnd(other))) break;
        sg.span++;
      }
      out.push(sg);
    }
    cluster = [];
  };
  segs.forEach((sg) => { if (cluster.length && sg.s >= end) { flush(); end = -Infinity; } cluster.push(sg); end = Math.max(end, laneEnd(sg)); });
  if (cluster.length) flush();
  return out;
}
const SUBTASK_CARD_HEIGHT = 44;
const GRID_CARD_WIDTH_STORAGE = 'taskncalendar.gridCardWidths';
const CARD_WIDTH_HANDLES = ['left', 'right'].map((edge) =>
  `<span class="grid-width-grip" data-width-edge="${edge}" title="Kéo để đổi bề ngang · Bấm đúp để đặt lại" aria-hidden="true"></span>`).join('');

function allDaySubtaskGrip(edge, enabled) {
  if (!enabled) return '';
  const label = edge === 'left' ? 'Kéo để đổi ngày bắt đầu' : 'Kéo để đổi hạn chót';
  return `<span class="subtask-date-grip" data-sub-date-edge="${edge}" title="${label}" aria-hidden="true"></span>`;
}

let gridCardWidths;

function loadGridCardWidths() {
  if (!gridCardWidths) {
    gridCardWidths = new Map();
    try {
      for (const [key, bounds] of JSON.parse(localStorage.getItem(GRID_CARD_WIDTH_STORAGE) || '[]')) {
        if (typeof key === 'string' && Number.isFinite(bounds?.left) && Number.isFinite(bounds?.right) &&
            bounds.left >= 0 && bounds.right <= 1 && bounds.right > bounds.left) gridCardWidths.set(key, bounds);
      }
    } catch { /* Có thể chỉnh trong phiên dù trình duyệt không lưu được. */ }
  }
  return gridCardWidths;
}

function gridCardWidthKey(card) {
  const column = card.parentElement;
  const { subParent, subRef, subSchedule, ev, task } = card.dataset;
  if (subParent && subRef) {
    const ref = JSON.parse(subRef);
    const identity = ref.id || [ref.listId, ref.index, ref.signature];
    return JSON.stringify([S.view, column.dataset.date, column.dataset.calendar, 'subtask', subParent, identity, JSON.parse(subSchedule).sessionId || null]);
  }
  return JSON.stringify([S.view, column.dataset.date, column.dataset.calendar, ev || task]);
}

function saveGridCardWidth(card, bounds) {
  const widths = loadGridCardWidths(), key = gridCardWidthKey(card);
  widths.delete(key);
  if (bounds) widths.set(key, bounds);
  if (widths.size > 500) widths.delete(widths.keys().next().value);
  try { localStorage.setItem(GRID_CARD_WIDTH_STORAGE, JSON.stringify([...widths])); } catch { /* Giữ thay đổi trong phiên. */ }
}

function applyGridCardWidth(card, bounds) {
  card.style.left = bounds.left * 100 + '%';
  card.style.right = 'auto';
  card.style.width = (bounds.right - bounds.left) * 100 + '%';
  card.classList.add('grid-width-custom');
}

function resizeGridCardWidth(bounds, edge, delta, minWidth) {
  const { left, right } = bounds;
  return edge === 'left' ? { left: clamp(left + delta, 0, right - minWidth), right }
    : { left, right: clamp(right + delta, left + minWidth, 1) };
}

function beginGridCardWidthResize(start, grip) {
  const card = grip.closest('.ev'), column = card.parentElement;
  const width = column.clientWidth, origin = column.getBoundingClientRect().left + column.clientLeft;
  if (!width) return;
  const rect = card.getBoundingClientRect();
  const original = { left: clamp((rect.left - origin) / width, 0, 1), right: clamp((rect.right - origin) / width, 0, 1) };
  const minimum = Math.min(40 / width, original.right - original.left);
  const style = card.style.cssText, wasCustom = card.classList.contains('grid-width-custom');
  let next = original, moved = false;
  function move(event) {
    if (event.pointerId !== start.pointerId) return;
    const distance = event.clientX - start.clientX;
    if (!moved && Math.abs(distance) < 3) return;
    moved = true;
    suppressGridClick = true;
    next = resizeGridCardWidth(original, grip.dataset.widthEdge, distance / width, minimum);
    applyGridCardWidth(card, next);
    card.classList.add('grid-width-resizing');
  }
  function cleanup(keep = false) {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', finish);
    document.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    cancelGridDrag = undefined;
    card.classList.remove('grid-width-resizing');
    if (keep && moved) saveGridCardWidth(card, next);
    else if (moved) { card.style.cssText = style; card.classList.toggle('grid-width-custom', wasCustom); }
  }
  function cancel() { cleanup(); }
  function finish(event) { if (event.pointerId === start.pointerId) { move(event); cleanup(true); } }
  start.preventDefault();
  cancelGridDrag = cancel;
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
}

function expandCardsIntoClearSpace(grid) {
  const expanded = [];
  for (const column of grid.children) {
    const elements = $$(':scope > .ev.schedule-block', column);
    if (!elements.some((element) => Number(element.style.getPropertyValue('--stack-lane')) > 0)) continue;
    const origin = column.getBoundingClientRect().left + column.clientLeft;
    const cards = elements.map((element) => {
      const bounds = element.getBoundingClientRect();
      const contents = $$('.t,.r,.timed-description,.calendar-task-check', element);
      const textBottom = Math.min(bounds.bottom,
        Math.max(bounds.top, ...contents.map((node) => node.getBoundingClientRect().bottom)) + 3);
      return { element, bounds, textBottom, left: bounds.left };
    });
    for (const card of cards) {
      if (card.element.classList.contains('grid-width-custom')) continue;
      const { top, bottom, right } = card.bounds;
      // Giữ một dải nền ở bên trái để vẫn nhận ra thẻ dài phía sau.
      let left = origin + 12;
      if (card.left - left < 12) continue;
      // Phủ phần nền trống được phép, nhưng tránh mọi vùng đang hiển thị chữ.
      for (const other of cards) {
        if (other === card || other.bounds.top >= bottom || other.textBottom <= top ||
            other.left >= right || other.bounds.right <= left) continue;
        left = Math.max(left, other.bounds.right + 2);
        if (left >= card.left) break;
      }
      if (card.left - left < 12) continue;
      card.left = left;
      expanded.push({ element: card.element, left: left - origin, width: right - left });
    }
  }
  for (const { element, left, width } of expanded) {
    element.style.left = left + 'px';
    element.style.width = width + 'px';
    element.classList.add('ev-expanded');
  }
}

function timezoneFormatter() {
  try {
    if (S.settings.tz2) return new Intl.DateTimeFormat('en-GB', { timeZone: S.settings.tz2, hour: '2-digit', minute: '2-digit', hour12: false });
  } catch { /* Múi giờ đã lưu không hợp lệ. */ }
}
const MORNING_HOUR = 6;
const HOUR_LABEL_OFFSET = 8;
const timeGridHourHeight = (body) => Number(body?.dataset.hourHeight) || HOUR_PX;
function fitTimeGridHours(body) {
  const height = body.clientHeight - HOUR_LABEL_OFFSET;
  return Math.max(26, Math.min(HOUR_PX, Math.floor(height / (24 - MORNING_HOUR))));
}
const timeGridResize = new ResizeObserver(([entry]) => {
  const body = entry.target;
  if (!body.isConnected) return timeGridResize.unobserve(body);
  if (!cancelGridDrag && !quickCreate &&
      (fitTimeGridHours(body) !== timeGridHourHeight(body) || body.clientWidth !== Number(body.dataset.gridWidth))) {
    renderMain();
    itemPreview?.position();
  }
});

function timedCardContent(item, range, height, recurring = false) {
  const { title, tag } = calendarCardCaption(item);
  const name = `<div class="t">${recurring ? '↻ ' : ''}${title}</div>`;
  const time = `<div class="r timed-range">${esc(range)}</div>`;
  if (height < 35) return { html: time + name, titleLines: 1 };

  const project = height >= 51 ? tag : '';
  const location = height >= (project ? 68 : 55) ? item.location : '';
  const text = item.notes || item.description;
  const note = typeof text === 'string' ? text.trim() : '';
  const available = height - 20 - (project ? 14 : 0) - (location ? 14 : 0);
  const descriptionLines = note ? Math.max(0, Math.min(3, Math.floor((available - 30 - 3) / 14))) : 0;
  const titleLines = Math.max(1, Math.floor((available - (descriptionLines ? 3 + descriptionLines * 14 : 0)) / 15));
  const place = location ? `<div class="r">${esc(location)}</div>` : '';
  const description = descriptionLines ? `<div class="timed-description" style="--description-lines:${descriptionLines}">${esc(note)}</div>` : '';
  return { html: project + name + time + place + description, titleLines };
}

const ALL_DAY_BAR_GAP = 4;
const ALL_DAY_CAPTION_PADDING = 6;

// Khoảng ngày dùng mốc cuối loại trừ để phần thanh đang thấy luôn có chỗ cho nhãn.
function allDayCaptionInsets({ start, end, width }, today, windowStart, windowEnd, columnWidth) {
  const first = Math.max(start, windowStart);
  const last = Math.min(end, windowEnd);
  if (first >= last) return null;
  const leftLimit = (first - start) * columnWidth;
  const right = (end - last) * columnWidth;
  const barWidth = (end - start) * columnWidth - ALL_DAY_BAR_GAP;
  const lastFullPosition = barWidth - right - 2 * ALL_DAY_CAPTION_PADDING - width;
  const preferred = today >= first && today < last ? (today - start) * columnWidth : leftLimit;
  const left = Math.max(leftLimit, Math.min(preferred, lastFullPosition));
  return { left, right, fits: lastFullPosition >= leftLimit };
}

function renderTimeGrid(m, days) {
  const today = new Date(), nd = days.length;
  const sideCalendars = S.view === 'day' && S.settings.sideBySide ? taskCalendars().filter((c) => !isHidden(c)) : [];
  const sideBySide = sideCalendars.length > 1;
  // Tuần và Ngày: nạp thêm một trang (tuần/ngày) mỗi bên để lúc vuốt ngón tay thấy ngay nội dung kế bên.
  const pageStep = S.view === 'week' ? 7 : S.view === 'day' ? 1 : 0;
  const { buffer, days: rangeDays } = S.view === '7day' ? customPanDays(days)
    : pageStep && !sideBySide ? { buffer: nd, days: [...days.map((d) => addDays(d, -pageStep)), ...days, ...days.map((d) => addDays(d, pageStep))] }
      : { buffer: 0, days };
  const rs = rangeDays[0], re = addDays(rangeDays.at(-1), 1);
  const evs = events(rs, re), tks = tasks(addDays(rs, -1), re);
  let cdefs = rangeDays.map((d) => ({ d }));
  if (sideBySide) cdefs = sideCalendars.slice(0, 8).map((c) => ({ d: days[0], c }));
  const n = cdefs.length, spread = n !== rangeDays.length;
  const visible = (i) => i >= buffer && i < n - buffer;
  const track = buffer ? 'width:' + n / nd * 100 + '%;left:-' + buffer / nd * 100 + '%;' : '';
  const weekends = cdefs.map(({ d }) => isWeekend(d));
  const weekendClass = (i) => weekends[i] ? ' tg-weekend' : '';
  const bars = [], timed = cdefs.map(() => []);
  evs.forEach((e) => {
    if (e._e <= rs || e._s >= re) return;
    if (e.allDay || e._e - e._s >= DAY) {
      const hit = spread ? [0, n - 1] : rangeDays.map((d, i) => (e._e > +d && e._s < +d + DAY ? i : -1)).filter((i) => i >= 0);
      if (hit.length) bars.push({ si: hit[0], ei: hit[hit.length - 1], e, kind: 'ev' });
    } else cdefs.forEach((cd, i) => { if (cd.c && !(e.accountId === cd.c.accountId && e.calId === cd.c.id)) return; const ds = +cd.d, de = ds + DAY; if (e._e > ds && e._s < de) timed[i].push({ s: Math.max(+e._s, ds), e2: Math.min(+e._e, de), e }); });
  });
  tks.forEach((t) => {
    const matchesCalendar = (c) => !c || !t._calendar || calKey(c) === t.calendarKey;
    if (t.time) {
      const s = +taskDate(t.due, t.time);
      const end = s + taskDuration(t) * MINUTE;
      cdefs.forEach(({ d, c }, i) => {
        if (!matchesCalendar(c) || (c && !t._calendar && i !== 0)) return;
        const endOfDay = +d + DAY;
        if (s < endOfDay && end > +d) timed[i].push({ s: Math.max(s, +d), e2: Math.min(end, endOfDay), task: t });
      });
      return;
    }
    const range = ProjectStats.parentAllDayRange(t);
    if (range) {
      const hit = [];
      cdefs.forEach(({ d, c }, i) => {
        const day = ymd(d);
        if (matchesCalendar(c) && range.first <= day && day <= range.last) hit.push(i);
      });
      if (hit.length) bars.push({ si: hit[0], ei: hit.at(-1), t, kind: 'task', range });
      return;
    }
    const i = cdefs.findIndex(({ d, c }) => sameDay(d, t._d) && matchesCalendar(c));
    if (i >= 0) bars.push({ si: i, ei: spread && !t._calendar ? n - 1 : i, t, kind: 'task' });
  });
  for (const subtask of calendarSubtasks(rs, re)) {
    const matching = [];
    cdefs.forEach(({ d, c }, i) => {
      if (c && (subtask._calendar ? calKey(c) !== subtask.calendarKey : i !== 0)) return;
      const ds = +d, de = +addDays(d, 1);
      if (subtask.end <= ds || subtask.start >= de) return;
      if (subtask.time) timed[i].push({ s: Math.max(subtask.start, ds), e2: Math.min(subtask.end, de), subtask });
      else matching.push(i);
    });
    if (matching.length) bars.push({ si: matching[0], ei: matching.at(-1), subtask, kind: 'subtask' });
  }
  bars.sort((a, b) => a.si - b.si || (b.ei - b.si) - (a.ei - a.si));
  const lanes = [];
  for (const bar of bars) {
    let lane = lanes.findIndex((entry) => entry.end < bar.si);
    if (lane < 0) lane = lanes.push({ end: -1, height: 20 }) - 1;
    const entry = lanes[lane];
    entry.end = bar.ei;
    if (bar.subtask) entry.height = SUBTASK_CARD_HEIGHT;
    bar.lane = lane;
  }
  const laneOffsets = [2];
  for (const lane of lanes) laneOffsets.push(laneOffsets.at(-1) + lane.height + 2);
  const heightByDay = cdefs.map(() => 6);
  for (const bar of bars) {
    const bottom = laneOffsets[bar.lane + 1] + 2;
    for (let i = bar.si; i <= bar.ei; i++) heightByDay[i] = Math.max(heightByDay[i], bottom);
  }
  const allDayHeight = (dayOffset = 0) => {
    const start = buffer + Math.floor(dayOffset), end = n - buffer + Math.ceil(dayOffset);
    return Math.max(6, ...heightByDay.slice(start, end));
  };
  const trackHeight = Math.max(6, laneOffsets.at(-1) + 2);
  const adH = allDayHeight();
  const cols = `repeat(${n},1fr)`, tzo = -new Date().getTimezoneOffset() / 60;
  let h = `<div class="tg-head tg-date-head"><div class="gutter tg-zone">GMT${tzo >= 0 ? '+' : '-'}${Math.abs(tzo)}</div><div class="tg-days tg-date-window"><div class="tg-date-track" style="${track}grid-template-columns:${cols}">` +
    cdefs.map((cd, i) => cd.c ? `<div class="dayh${weekendClass(i)}" style="color:${esc(cd.c.color)}"><b style="font-size:15px">${esc(cd.c.name)}</b></div>` :
      `<div class="dayh${weekendClass(i)} ${sameDay(cd.d, today) ? 'today' : ''}" data-day="${ymd(cd.d)}"${visible(i) ? '' : ' inert'}>${nd === 1 ? ['CHỦ NHẬT', 'THỨ 2', 'THỨ 3', 'THỨ 4', 'THỨ 5', 'THỨ 6', 'THỨ 7'][cd.d.getDay()] : (cd.d.getDay() === 0 ? 'CN' : 'THỨ ' + (cd.d.getDay() + 1))}<b>${cd.d.getDate()}</b>${lunarTag(cd.d, true)}</div>`).join('') + '</div></div></div>';
  h += `<div class="tg-head tg-allday-head"><div class="gutter"></div><div class="tg-days allday" style="height:${adH}px;--caption-padding:${ALL_DAY_CAPTION_PADDING}px"><div class="tg-allday-track" style="${track}height:${trackHeight}px">` +
    weekends.map((isWeekendColumn, i) => isWeekendColumn
      ? `<span class="tg-weekend-band" aria-hidden="true" style="left:${i / n * 100}%;width:${100 / n}%"></span>`
      : '').join('') + bars.map((b) => {
      const st = `left:calc(${b.si / n * 100}% + ${ALL_DAY_BAR_GAP / 2}px);width:calc(${(b.ei - b.si + 1) / n * 100}% - ${ALL_DAY_BAR_GAP}px);top:${laneOffsets[b.lane]}px`;
      const inert = b.ei < buffer || b.si >= n - buffer ? ' inert' : '';
      const caption = (content) => `<div class="all-day-caption" data-first="${b.si}" data-end="${b.ei + 1}">${content}</div>`;
      if (b.subtask) {
        const item = b.subtask;
        const canResize = nd > 1;
        const grips = allDaySubtaskGrip('left', canResize && visible(b.si) && item.schedule.first === ymd(cdefs[b.si].d))
          + allDaySubtaskGrip('right', canResize && visible(b.ei) && item.schedule.last === ymd(cdefs[b.ei].d));
        return `<div${inert} class="bar schedule-block task calendar-task calendar-subtask${item.done ? ' done' : ''}" style="${st};height:${SUBTASK_CARD_HEIGHT}px;--block-color:${esc(item._c)}" ${calendarSubtaskAttrs(item)}>${caption(calendarSubtaskContent(item))}${grips}</div>`;
      }
      if (b.kind === 'ev') return `<div${inert} class="bar schedule-block${pastClass(b.e)}" style="${st};--block-color:${esc(b.e._c)}" ${eventData(b.e)} ${scheduleTiming(b.e._s, b.e._e)} title="${esc(calTitle(b.e))}">${caption((b.e._rec ? '↻ ' : '') + calName(b.e))}</div>`;
      const durationLabel = b.range ? `<span class="calendar-parent-days">${b.range.days} ngày</span>` : '';
      const tooltip = b.range ? calTitle(b.t) + ' · ' + previewRange(parseYmd(b.range.first), addDays(parseYmd(b.range.last), 1), true) + ' · ' + b.range.days + ' ngày' : calTitle(b.t);
      return `<div${inert} class="bar schedule-block task calendar-task ${b.t.done ? 'done' : ''}" style="${st};--block-color:${esc(b.t._c)}" ${taskData(b.t, true)} title="${esc(tooltip)}">${caption(durationLabel + calendarTaskCheck(b.t) + calendarTaskLabel(calName(b.t)))}</div>`;
    }).join('') + '</div></div></div>';
  const hl = (i) => S.settings.hour24 === false ? ((i + 11) % 12 + 1) + (i < 12 ? ' SA' : ' CH') : pad(i) + ':00';
  const formatter = timezoneFormatter();
  h += `<div class="tg-body" id="tgBody"><div class="tg-inner"><div class="hours">` + Array.from({ length: 24 }, (_, i) => `<div>${i ? `<span>${hl(i)}</span>${formatter ? `<span class="h2">${formatter.format(new Date(rs.getFullYear(), rs.getMonth(), rs.getDate(), i))}</span>` : ''}` : ''}</div>`).join('') + `</div><div class="cols"><div class="tg-column-track" style="${track}grid-template-columns:${cols}"></div></div></div></div>`;
  m.innerHTML = h;
  const body = $('#tgBody', m);
  const grid = $('.cols', body);
  const hourPx = fitTimeGridHours(body);
  body.dataset.hourHeight = hourPx;
  body.style.setProperty('--hour', hourPx + 'px');
  let gridHeight = 24 * hourPx;
  const minH = S.settings.short30 ? hourPx / 2 - 2 : 18;
  const dayLayout = S.view === 'day';
  const minCardDuration = (minH + 2) * 3600000 / hourPx;
  const minLaneDuration = dayLayout ? minCardDuration : 0;
  const minSubtaskDuration = (SUBTASK_CARD_HEIGHT + 2) * 3600000 / hourPx;
  let columns = '';
  cdefs.forEach((cd, i) => {
    const d = cd.d, ds = +d;
    const segs = layoutColumns(timed[i].map((x) => ({ s: x.s, e: x.e2, ev: x.e, task: x.task, subtask: x.subtask,
      minDuration: x.subtask ? minSubtaskDuration : 0 })), minLaneDuration, minCardDuration);
    const stackFront = segs.reduce((max, sg) => Math.max(max, sg.cols + 2), 3);
    columns += `<div class="col${weekendClass(i)}"${visible(i) ? ` data-i="${i - buffer}"` : ' inert'} data-date="${ymd(d)}" style="--stack-front:${stackFront}"${cd.c ? ` data-calendar="${esc(calKey(cd.c))}"` : ''}>` + segs.map((sg) => {
      const top = (sg.s - ds) / 3600000 * hourPx;
      const ht = Math.max(sg.subtask ? SUBTASK_CARD_HEIGHT : minH, (sg.e - sg.s) / 3600000 * hourPx - 2);
      if (sg.subtask) gridHeight = Math.max(gridHeight, Math.ceil(top + ht));
      const lane = 100 / sg.cols, offset = sg.col * lane;
      const width = Math.min(100 - offset, lane * Math.max(sg.span, dayLayout ? 1 : 1.6));
      const horizontal = `left:calc(${offset}% + 1px);width:calc(${width}% - 3px)`;
      const st = `top:${top}px;height:${ht}px;--stack-lane:${sg.col};${horizontal}`;
      const inlineRange = ht < 35;
      const timeClass = inlineRange ? ' timed-inline' : ' timed-stacked';
      if (sg.subtask) {
        const item = sg.subtask;
        const time = ht >= 57 ? fmtTime(new Date(item.start)) + ' – ' + fmtTime(new Date(item.end)) : '';
        return `<div class="ev schedule-block task calendar-task calendar-subtask${item.done ? ' done' : ''}" style="${st};--block-color:${esc(item._c)}" ${calendarSubtaskAttrs(item)} ${item.done ? '' : scheduleTiming(item.start, item.end)}>${calendarSubtaskContent(item, time)}<div class="rz" title="Kéo để đổi giờ kết thúc"></div>${CARD_WIDTH_HANDLES}</div>`;
      }
      if (sg.task) {
        const t = sg.task;
        const start = taskDate(t.due, t.time), end = new Date(+start + taskDuration(t) * MINUTE);
        const range = `${fmtTime(start)} – ${fmtTime(end)}`;
        const { html, titleLines } = timedCardContent(t, range, ht);
        const handle = sg.e === +end ? '<div class="rz" title="Kéo để đổi giờ kết thúc"></div>' : '';
        return `<div class="ev schedule-block task calendar-task${timeClass}${t.done ? ' done' : ''}" ${taskData(t, true)} ${t.done ? '' : scheduleTiming(sg.s, sg.e)} style="${st};--block-color:${esc(t._c)};--timed-title-lines:${titleLines}" title="${esc(calTitle(t))} · ${range}">${calendarTaskCheck(t)}<div class="calendar-task-label timed-card-content" data-task-open ${taskTrigger}>${html}</div>${handle}${CARD_WIDTH_HANDLES}</div>`;
      }
      const e = sg.ev;
      const range = fmtTime(e._s) + ' – ' + fmtTime(e._e);
      const { html, titleLines } = timedCardContent(e, range, ht, e._rec);
      return `<div class="ev schedule-block${timeClass} ${e._ro ? 'ro' : ''}${pastClass(e)}" ${eventData(e)} ${scheduleTiming(sg.s, sg.e)} style="${st};--block-color:${esc(e._c)};--timed-title-lines:${titleLines}" title="${esc(calTitle(e))} · ${range}"><div class="timed-card-content">${html}</div>${e._ro || sg.e < +e._e ? '' : '<div class="rz"></div>'}${CARD_WIDTH_HANDLES}</div>`;
    }).join('') + `<div class="nowline" data-date="${ymd(d)}" style="top:${(today - ds) / 3600000 * hourPx}px" ${sameDay(d, today) ? '' : 'hidden'}></div></div>`;
  });
  const columnTrack = $('.tg-column-track', grid);
  grid.style.height = gridHeight + 'px';
  columnTrack.innerHTML = columns;
  body.dataset.gridWidth = body.clientWidth;
  const cardWidths = loadGridCardWidths();
  if (cardWidths.size) {
    for (const card of $$('.ev.schedule-block', columnTrack)) {
      const bounds = cardWidths.get(gridCardWidthKey(card));
      if (bounds) applyGridCardWidth(card, bounds);
    }
  }
  if (!dayLayout) expandCardsIntoClearSpace(columnTrack);
  updateScheduleHighlights(+today, m);
  const sb = body.offsetWidth - body.clientWidth; m.style.setProperty('--sb', sb + 'px');
  body.scrollTop = S.scrollHour != null ? S.scrollHour * hourPx : MORNING_HOUR * hourPx - HOUR_LABEL_OFFSET;
  timeGridResize.disconnect();
  timeGridResize.observe(body);
  const allday = $('.allday', m);
  const todayColumn = cdefs.findIndex(({ d }) => sameDay(d, today));
  const captionColumnWidth = allday.getBoundingClientRect().width / (n - 2 * buffer);
  allday.classList.add('measuring-captions');
  const captions = $$('.all-day-caption', allday).map((element) => ({
    element, start: Number(element.dataset.first), end: Number(element.dataset.end),
    width: Math.ceil(element.getBoundingClientRect().width)
  }));
  allday.classList.remove('measuring-captions');
  const positionCaptions = (dayOffset = 0) => {
    for (const caption of captions) {
      const insets = allDayCaptionInsets(caption, todayColumn, buffer + dayOffset, n - buffer + dayOffset, captionColumnWidth);
      if (!insets) continue;
      const { element } = caption;
      element.style.setProperty('--caption-left', insets.left + 'px');
      element.style.setProperty('--caption-right', insets.right + 'px');
      element.classList.toggle('caption-fits', insets.fits);
    }
  };
  positionCaptions();
  bindGrid(body, allday, cdefs.slice(buffer, n - buffer), buffer ? allDayHeight : null, positionCaptions);
  quickCreate?.draw();
}
function updateCurrentTime() {
  const now = new Date(), day = ymd(now);
  const top = (now - sod(now)) / 3600000 * timeGridHourHeight($('#tgBody'));
  for (const line of $$('.nowline')) {
    line.hidden = line.dataset.date !== day;
    if (!line.hidden) line.style.top = top + 'px';
  }
  updateScheduleHighlights(+now);
  if (!S.settings.dimPast) return;
  for (const event of $$('[data-event-end]')) event.classList.toggle('past', Number(event.dataset.eventEnd) <= +now);
}
setInterval(() => { if (windowAwake) updateCurrentTime(); }, 1000);
window.addEventListener('focus', updateCurrentTime);
document.addEventListener('window-awake', updateCurrentTime);

/* kéo thả: tạo / di chuyển / đổi độ dài */
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
const snapGrid = (minutes) => Math.round(minutes / GRID_STEP) * GRID_STEP;
const atGridMinute = (day, minute) => new Date(+day + minute * MINUTE);

// Bản web trên màn hình cảm ứng: vuốt là cuộn, muốn kéo thả phải giữ ngón tay yên một lúc.
const HOLD_MS = 320, HOLD_SLOP = 8;
const PAN_MIN_DISTANCE = 36;
const PAN_FLING_MS = 120; // quãng đường thêm = tốc độ ngón tay × thời gian này
const TOUCH_AXIS_SLOP = 6;
let holding = false; // đang kéo bằng ngón tay thì trang không cuộn
if (window.api.platform === 'web') {
  document.addEventListener('touchmove', (event) => { if (holding) event.preventDefault(); }, { passive: false });
}
function holdToDrag(start, element, cancel, immediate = false) {
  if (start.pointerType !== 'touch' || window.api.platform !== 'web' || immediate) return { ready: () => true, armed: () => immediate, end() {} };
  let held = false;
  const timer = setTimeout(() => {
    held = holding = true;
    element.classList.add('drag-armed');
    navigator.vibrate?.(12); // rung nhẹ báo đã nhấc được thẻ (iPad không hỗ trợ thì bỏ qua)
  }, HOLD_MS);
  return {
    armed: () => held,
    // Di chuyển khi chưa giữ đủ lâu nghĩa là người dùng muốn cuộn: bỏ thao tác kéo.
    ready(next) {
      if (!held && Math.hypot(next.clientX - start.clientX, next.clientY - start.clientY) > HOLD_SLOP) cancel();
      return held;
    },
    end() { clearTimeout(timer); holding = false; element.classList.remove('drag-armed'); },
  };
}

function bindGrid(body, allday, cdefs, allDayHeight, positionCaptions) {
  const cols = $$('.col[data-i]', body);
  const grid = $('.cols', body);
  const surface = body.parentElement;
  const panTracks = $$('.tg-date-track,.tg-allday-track,.tg-column-track', surface);
  const hourPx = timeGridHourHeight(body);
  const touchPanView = window.api.platform === 'web' && Boolean(allDayHeight);
  const pagedView = Boolean(allDayHeight) && S.view !== '7day';
  body.classList.toggle('tg-touch-pan', touchPanView);
  startPendingCalendarDrag = startDrag;
  body.onpointerdown = startDrag;
  allday.onpointerdown = startDrag;
  body.onclick = (event) => { if (event.target.closest('.grid-width-grip')) event.stopPropagation(); };
  body.ondblclick = (event) => {
    const grip = event.target.closest('.grid-width-grip');
    if (!grip) return;
    event.stopPropagation();
    saveGridCardWidth(grip.closest('.ev'), null);
    renderMain();
  };

  function beginSubtaskDateResize(start, grip) {
    const card = grip.closest('.bar'), item = calendarSubtaskDrag(card);
    if (!item) return;
    const edge = grip.dataset.subDateEdge;
    const ghost = document.createElement('div');
    ghost.className = 'subtask-date-preview schedule-block task';
    ghost.style.setProperty('--block-color', card.style.getPropertyValue('--block-color'));
    const rangeLabel = document.createElement('div');
    rangeLabel.className = 'drag-time';
    let target, moved = false;

    function move(event) {
      if (event.pointerId !== start.pointerId || (!moved && Math.abs(event.clientX - start.clientX) < 4)) return;
      if (!moved) {
        moved = true;
        suppressGridClick = true;
        card.classList.add('drag-origin');
        allday.append(ghost);
        document.body.append(rangeLabel);
      }
      const bounds = allday.getBoundingClientRect();
      const position = clamp(Math.floor((event.clientX - bounds.left) * cols.length / bounds.width), 0, cols.length - 1);
      const day = ymd(cdefs[position].d);
      const range = ProjectStats.resizeChecklistRange(item.schedule, edge, day);
      if (!range) return;
      target = edge === 'left' ? range.first : range.last;
      const visible = cdefs.flatMap(({ d }, index) => {
        const date = ymd(d);
        return date >= range.first && date <= range.last ? [index] : [];
      });
      const first = cols[visible[0]], last = cols[visible.at(-1)];
      if (first && last) {
        const left = first.getBoundingClientRect().left - bounds.left;
        const right = last.getBoundingClientRect().right - bounds.left;
        ghost.style.left = left + ALL_DAY_BAR_GAP / 2 + 'px';
        ghost.style.width = right - left - ALL_DAY_BAR_GAP + 'px';
        ghost.style.top = card.getBoundingClientRect().top - bounds.top + 'px';
        ghost.style.height = card.getBoundingClientRect().height + 'px';
      }
      const format = (date) => date.split('-').reverse().join('/');
      rangeLabel.textContent = format(range.first) + ' – ' + format(range.last) + ' · ' + (ProjectStats.daysBetween(range.first, range.last) + 1) + ' ngày';
      rangeLabel.style.left = clamp(event.clientX + 14, 8, Math.max(8, innerWidth - rangeLabel.offsetWidth - 8)) + 'px';
      rangeLabel.style.top = clamp(event.clientY + 16, 8, Math.max(8, innerHeight - rangeLabel.offsetHeight - 8)) + 'px';
    }

    function cleanup() {
      cancelGridDrag = undefined;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', finish);
      document.removeEventListener('pointercancel', cleanup);
      window.removeEventListener('blur', cleanup);
      card.classList.remove('drag-origin');
      ghost.remove();
      rangeLabel.remove();
    }
    function finish(event) {
      if (event.pointerId !== start.pointerId) return;
      move(event);
      cleanup();
      if (moved && target && target !== (edge === 'left' ? item.schedule.first : item.schedule.last)) {
        resizeCalendarSubtask(item, edge, target);
      }
    }
    start.preventDefault();
    cancelGridDrag = cleanup;
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', cleanup);
    window.addEventListener('blur', cleanup);
  }

  function startDrag(ev, pending) {
    if (ev.button !== 0 || !ev.isPrimary || cancelGridDrag || ev.target.closest('[data-chk],[data-sub-check]')) return;
    const dayGrip = ev.target.closest('[data-sub-date-edge]');
    if (dayGrip) return beginSubtaskDateResize(ev, dayGrip);
    const grip = ev.target.closest('.grid-width-grip');
    if (grip) return beginGridCardWidthResize(ev, grip);
    const col = ev.target.closest('.col');
    const taskEl = ev.target.closest('[data-task]');
    const subEl = ev.target.closest('[data-sub-parent]');
    const subtask = subEl && calendarSubtaskDrag(subEl);
    const eventEl = ev.target.closest('[data-ev]');
    if ((!pending && !col && !taskEl && !subEl && !eventEl) || (subEl && !subtask)) return;
    const task = pending?.task || (taskEl && findTask(taskEl.dataset.task));
    const event = eventEl && findEvent(eventEl.dataset.ev);
    if (eventEl && (!event || event._ro || (!col && !canUnscheduleEvent(event)))) return;
    if (taskEl && !task) return;

    const columnAt = (x) => {
      const bounds = grid.getBoundingClientRect();
      return clamp(Math.floor((x - bounds.left) / bounds.width * cols.length), 0, cols.length - 1);
    };
    const parentRange = task && ProjectStats.parentAllDayRange(task);
    const origin = col ? Number(col.dataset.i) : columnAt(ev.clientX);
    const gridY = (point) => (point.clientY - grid.getBoundingClientRect().top) / hourPx * 60;
    const initialY = gridY(ev);
    const startMinute = clamp(snapGrid(initialY), 0, DAY_MINUTES - GRID_STEP);
    const resize = ev.target.classList.contains('rz');
    const originDay = cdefs[origin]?.d;
    const itemStart = subtask?.schedule.time ? new Date(subtask.start) : event?._s || (task?.time ? taskDate(task.due, task.time) : null);
    const duration = subtask ? (subtask.schedule.time ? subtask.end - subtask.start : 30 * MINUTE)
      : event ? event._e - event._s : task ? taskDuration(task) * MINUTE : 0;
    const startOfSegment = itemStart && col ? Math.max(+itemStart, +originDay) : null;
    const anchor = startOfSegment === null ? 0 : (startOfSegment - +originDay) / MINUTE;
    const source = eventEl || taskEl || subEl || pending?.source;
    const pendingZone = !pending && !resize ? pendingDropZone(event || task, Boolean(event)) : null;
    const touchPan = touchPanView && ev.pointerType === 'touch' && Boolean(col) && !resize;
    const mousePan = !source && ev.pointerType === 'mouse' && !ev.ctrlKey;
    const canPan = mousePan || touchPan;
    const columnWidth = canPan ? col.getBoundingClientRect().width : 0;
    const originalAllDayHeight = allday.style.height;
    const panLimit = canPan ? grid.clientWidth * (pagedView ? 1 : GRID_PAN_FRACTION) : 0;
    let panHeight = parseFloat(originalAllDayHeight);
    const ghost = document.createElement('div');
    ghost.className = 'ev ghost schedule-block drag-preview';
    ghost.classList.toggle('task', Boolean(task || subtask));
    const movingTitle = document.createElement('div');
    const movingTime = document.createElement('div');
    const title = subtask ? subEl.querySelector('.t').textContent : event ? (event._rec ? '↻ ' : '') + calTitle(event) : task ? (task.done ? '☑ ' : '☐ ') + calTitle(task) : '';
    if (source) {
      movingTitle.className = 't';
      movingTime.className = 'r';
      ghost.classList.add('drag-item-preview');
      ghost.append(movingTitle, movingTime);
    }
    const label = document.createElement('div');
    label.className = 'drag-time';
    let point = ev, preview, dragging = false, panning = false, frame, lastFrame;
    let panCurrent = 0;
    const panSamples = [];
    const canCopy = Boolean(source && !resize && !pending);
    let copyRequested = ev.ctrlKey;
    // Tay cầm đổi giờ kết thúc tự không cuộn (touch-action:none) nên kéo được ngay, không cần giữ.
    const hold = holdToDrag(ev, source || col, () => cleanup(), resize);
    // Báo trước cho trình duyệt dựng sẵn lớp đồ hoạ, nếu không khung hình đầu tiên khi vuốt sẽ khựng.
    if (touchPan) surface.classList.add('grid-pan-ready');
    let touchAxis;

    function lockTouchAxis(next) {
      if (!touchAxis) {
        const x = Math.abs(next.clientX - ev.clientX);
        const y = Math.abs(next.clientY - ev.clientY);
        if (Math.max(x, y) >= TOUCH_AXIS_SLOP) touchAxis = x > y * 1.1 ? 'x' : 'y';
      }
      return touchAxis;
    }

    // Khi đã khóa ngang, chặn cuộn gốc kể cả nếu ngón tay lệch lên hoặc xuống.
    function onTouchMove(next) {
      if (next.touches.length !== 1 || hold.armed()) return;
      if (lockTouchAxis(next.touches[0]) === 'x' && next.cancelable) next.preventDefault();
    }

    function target() {
      if (pendingZone?.at(point)) return { unscheduled: true };
      if (event && !col) return null;
      const bounds = grid.getBoundingClientRect();
      if (point.clientX < bounds.left || point.clientX >= bounds.right) return null;
      let i = columnAt(point.clientX);
      if (cdefs[i].c && !task) i = origin;
      const day = cdefs[i].d;
      const header = allday.getBoundingClientRect();
      if (pending && (point.clientX < header.left || point.clientX >= header.right)) return null;
      const headerTop = pending || subtask || parentRange ? $('.tg-date-head', surface).getBoundingClientRect().top : header.top;
      if ((task || subtask) && !resize && point.clientY >= headerTop && point.clientY < header.bottom) return { i, day, allDay: true };
      if (point.clientY < header.bottom || parentRange || ((subtask || pending) && point.clientY >= body.getBoundingClientRect().bottom)) return null;
      const y = gridY(point);
      if (resize) {
        const endOfDay = +originDay + DAY;
        const maxEnd = subtask ? +taskDate(ymd(originDay), '23:59') : task ? Math.min(endOfDay, +itemStart + DAY) : endOfDay;
        if (subtask && maxEnd <= +itemStart) return null;
        const minimum = subtask ? Math.min(duration, GRID_STEP * MINUTE) : GRID_STEP * MINUTE;
        const minEnd = Math.min(maxEnd, +itemStart + minimum);
        const end = clamp(+itemStart + duration + snapGrid(y - initialY) * MINUTE, minEnd, maxEnd);
        return { i: origin, day: originDay, start: itemStart, end: new Date(end) };
      }
      if (event || task || subtask) {
        const minute = startOfSegment === null ? snapGrid(y) : anchor + snapGrid(y - initialY);
        const offset = startOfSegment === null ? 0 : startOfSegment - +itemStart;
        const lastMinute = subtask ? DAY_MINUTES - 1 - Math.round(duration / MINUTE)
          : task && startOfSegment !== null ? DAY_MINUTES - 1 : DAY_MINUTES - GRID_STEP;
        const start = new Date(+atGridMinute(day, clamp(minute, 0, lastMinute)) - offset);
        return { i, day, start, end: new Date(+start + duration) };
      }
      const endMinute = clamp(snapGrid(y), 0, DAY_MINUTES);
      return { i: origin, day: originDay, start: atGridMinute(originDay, Math.min(startMinute, endMinute)),
        end: atGridMinute(originDay, Math.max(startMinute + GRID_STEP, endMinute)) };
    }

    function draw() {
      preview = target();
      const copying = canCopy && copyRequested;
      source?.classList.toggle('drag-origin', !copying);
      source?.classList.toggle('drag-origin-hidden', Boolean(!copying && preview && !preview.allDay && !preview.unscheduled));
      body.classList.toggle('grid-copying', copying);
      if (!preview || preview.unscheduled) {
        ghost.remove();
        label.remove();
        return;
      }
      const { i, day, start, end, allDay } = preview;
      if (source && !allDay) {
        movingTitle.textContent = (copying ? '+ ' : '') + title;
        movingTime.textContent = `${fmtTime(start)} – ${fmtTime(end)}`;
        label.remove();
      } else {
        const date = `${pad(day.getDate())}/${pad(day.getMonth() + 1)}`;
        label.textContent = allDay ? `${copying ? 'Sao chép · ' : ''}${date} · Cả ngày` : `${date} · ${fmtTime(start)} – ${fmtTime(end)}`;
        if (!label.isConnected) document.body.append(label);
        label.style.left = clamp(point.clientX + 14, 8, Math.max(8, window.innerWidth - label.offsetWidth - 8)) + 'px';
        label.style.top = clamp(point.clientY + 16, 8, Math.max(8, window.innerHeight - label.offsetHeight - 8)) + 'px';
      }
      if (allDay) {
        ghost.remove();
        return;
      }
      const top = clamp((start - day) / MINUTE, 0, DAY_MINUTES);
      const bottom = clamp((end - day) / MINUTE, top, DAY_MINUTES);
      const height = Math.min(Math.max(12, (bottom - top) / 60 * hourPx - 2), (DAY_MINUTES - top) / 60 * hourPx);
      ghost.style.top = top / 60 * hourPx + 'px';
      ghost.style.height = height + 'px';
      ghost.classList.toggle('drag-compact', Boolean(source && height < 29));
      const color = subtask ? (subtask.task._c || taskProjectColor(subtask.task) || TASK_DEFAULT) : task ? taskProjectColor(task) || cdefs[i].c?.color || task._c || TASK_DEFAULT : event?._c || 'var(--accent)';
      ghost.style.setProperty('--block-color', color);
      if (ghost.parentElement !== cols[i]) cols[i].append(ghost);
    }

    function scroll(time) {
      const bounds = body.getBoundingClientRect();
      const edge = Math.min(64, bounds.height / 4);
      const elapsed = lastFrame == null ? 16 : Math.min(32, time - lastFrame);
      lastFrame = time;
      const inGrid = point.clientX >= bounds.left && point.clientX < bounds.right &&
        point.clientY >= bounds.top - edge && point.clientY <= bounds.bottom + edge;
      if (edge && inGrid && !preview?.allDay && !preview?.unscheduled) {
        const up = clamp((bounds.top + edge - point.clientY) / edge, 0, 1);
        const down = clamp((point.clientY - bounds.bottom + edge) / edge, 0, 1);
        const delta = (down - up) * elapsed * 0.32;
        if (delta) body.scrollTop += Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta)));
      }
      frame = requestAnimationFrame(scroll);
    }

    function drawPan() {
      frame = undefined;
      const offset = clamp(point.clientX - ev.clientX, -panLimit, panLimit);
      const dayOffset = columnWidth ? -offset / columnWidth : 0;
      positionCaptions(dayOffset);
      if (allDayHeight && columnWidth) {
        const height = allDayHeight(dayOffset);
        if (height > panHeight) {
          panHeight = height;
          allday.style.height = height + 'px';
        }
      }
      panCurrent = offset;
      const transform = 'translate3d(' + offset + 'px,0,0)';
      for (const track of panTracks) track.style.transform = transform;
    }

    function move(next) {
      if (next.pointerId !== ev.pointerId) return;
      const dx = next.clientX - ev.clientX, dy = next.clientY - ev.clientY;
      const horizontal = Math.abs(dx) > Math.abs(dy) * 1.25;
      let swipe = false;
      if (touchPan && !dragging && !hold.armed()) {
        const axis = lockTouchAxis(next);
        if (!axis) return;
        if (axis === 'y') return cleanup();
        swipe = true;
      }
      if (!panning && !swipe && !hold.ready(next)) return;
      point = next;
      copyRequested = next.ctrlKey;
      if (panning) { panSamples.push({ time: next.timeStamp, x: next.clientX }); if (panSamples.length > 8) panSamples.shift(); }
      if (!dragging) {
        if (!swipe && Math.hypot(dx, dy) < (canPan ? 8 : 4)) return;
        panning = swipe || (mousePan && horizontal);
        dragging = true;
        suppressGridClick = true;
        if (panning) {
          if (swipe) hold.end();
          surface.classList.add('grid-panning');
          body.setPointerCapture(ev.pointerId);
        } else {
          body.classList.add('grid-dragging');
          (pending ? body : source || col).setPointerCapture(ev.pointerId);
          if (pending) beginPendingCalendarDrag();
          frame = requestAnimationFrame(scroll);
        }
      }
      if (panning) {
        if (frame === undefined) frame = requestAnimationFrame(drawPan);
      } else draw();
    }

    // Tốc độ ngón tay (px/ms) trong khoảng 100 ms cuối; dừng lại trước khi nhấc thì coi như đứng yên.
    function panSpeed(last) {
      const recent = panSamples.filter((sample) => last.timeStamp - sample.time <= 100);
      const [first] = recent, newest = recent.at(-1);
      if (!first || !newest || newest.time - first.time < 12 || last.timeStamp - newest.time > 80) return 0;
      return (newest.x - first.x) / (newest.time - first.time);
    }

    // Trượt nốt từ chỗ đang vuốt tới vị trí cuối rồi mới dựng lại lưới, để lúc nhấc tay không bị giật.
    function settlePan(target, then) {
      const current = panCurrent;
      const distance = Math.abs(target - current);
      detach();
      if (body.hasPointerCapture(ev.pointerId)) body.releasePointerCapture(ev.pointerId);
      if (distance < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cleanup();
        return then?.();
      }
      const finalDays = columnWidth ? -target / columnWidth : 0;
      positionCaptions(finalDays);
      if (allDayHeight && columnWidth) {
        const height = allDayHeight(finalDays);
        if (height > panHeight) { panHeight = height; allday.style.height = height + 'px'; }
      }
      const ms = Math.round(clamp(120 + distance * 0.45, 140, 300));
      let timer;
      const settled = () => {
        clearTimeout(timer);
        if (cancelGridDrag !== abort) return;
        cleanup();
        then?.();
      };
      // Có việc khác dựng lại lưới giữa chừng thì bỏ cú trượt, không đổi ngày nữa.
      const abort = () => { clearTimeout(timer); cleanup(); };
      cancelGridDrag = abort;
      for (const track of panTracks) {
        track.style.transition = 'transform ' + ms + 'ms cubic-bezier(.22,.8,.3,1)';
        track.style.transform = 'translate3d(' + target + 'px,0,0)';
      }
      panTracks[0].addEventListener('transitionend', (event) => { if (event.target === panTracks[0] && event.propertyName === 'transform') settled(); });
      timer = setTimeout(settled, ms + 80);
    }

    function modifier(key) {
      if (key.key !== 'Control' || !canCopy) return;
      copyRequested = key.ctrlKey;
      if (dragging) draw();
    }

    function onScroll() { if (dragging && !panning) draw(); }
    // Gỡ các trình nghe nhưng giữ nguyên hiện trạng vuốt, để còn chạy hiệu ứng trượt nốt.
    function detach() {
      hold.end();
      cancelAnimationFrame(frame);
      document.removeEventListener('pointermove', move);
      if (touchPan) body.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('pointerup', finish);
      document.removeEventListener('pointercancel', cleanup);
      document.removeEventListener('keydown', modifier);
      document.removeEventListener('keyup', modifier);
      window.removeEventListener('blur', cleanup);
      body.removeEventListener('scroll', onScroll);
    }
    function cleanup() {
      detach();
      pendingZone?.clear();
      if (pending && body.hasPointerCapture(ev.pointerId)) body.releasePointerCapture(ev.pointerId);
      cancelGridDrag = undefined;
      surface.classList.remove('grid-pan-ready');
      source?.classList.remove('drag-origin', 'drag-origin-hidden');
      body.classList.remove('grid-dragging', 'grid-copying');
      if (panning) {
        surface.classList.remove('grid-panning');
        for (const track of panTracks) { track.style.removeProperty('transform'); track.style.removeProperty('transition'); }
        if (allDayHeight) allday.style.height = originalAllDayHeight;
        positionCaptions();
        if (body.hasPointerCapture(ev.pointerId)) body.releasePointerCapture(ev.pointerId);
      }
      ghost.remove();
      label.remove();
    }

    function finish(next) {
      if (next.pointerId !== ev.pointerId) return;
      if (panning) {
        const dx = next.clientX - ev.clientX;
        // Ngón tay hất nhanh thì đi thêm quãng đường theo đà, giống cuộn quán tính.
        const speed = touchPan ? panSpeed(next) : 0;
        const projected = dx + speed * PAN_FLING_MS;
        if (pagedView) {
          // Tuần/Ngày: vuốt đủ xa (hoặc hất nhanh) thì lật cả một trang, không thì trượt về chỗ cũ.
          const threshold = Math.max(PAN_MIN_DISTANCE, Math.min(grid.clientWidth * 0.2, 110));
          const flip = Math.abs(dx) >= threshold || Math.abs(projected) >= threshold;
          const direction = projected < 0 ? 1 : -1;
          return settlePan(flip ? -direction * grid.clientWidth : 0, flip ? () => shift(direction) : null);
        }
        if (S.view !== '7day') {
          cleanup();
          if (Math.abs(dx) < PAN_MIN_DISTANCE) return;
          return shift(dx < 0 ? 1 : -1);
        }
        const direction = projected < 0 ? 1 : -1;
        const longest = Math.max(1, Math.floor(panLimit / Math.max(1, columnWidth)));
        const count = Math.abs(dx) < PAN_MIN_DISTANCE && Math.abs(projected) < PAN_MIN_DISTANCE ? 0
          : Math.min(longest, Math.max(1, Math.round(Math.abs(projected) / Math.max(1, columnWidth))));
        let date = S.date;
        for (let day = 0; day < count; day++) date = adjacentShownDay(date, direction);
        return settlePan(-direction * count * columnWidth, count ? () => goto(date) : null);
      }
      point = next;
      const drop = dragging ? target() : null;
      cleanup();
      if (!dragging && !event && !task && !subtask) {
        const cd = cdefs[origin];
        return openQuickCreate({
          start: atGridMinute(cd.d, startMinute),
          end: atGridMinute(cd.d, Math.min(startMinute + (+S.settings.defDur || 60), DAY_MINUTES)),
          cal: cd.c ? calKey(cd.c) : undefined
        }, point.clientX);
      }
      if (!drop) return;
      if (drop.unscheduled) return pendingZone.save();
      if (pending) return schedulePendingTask(task, drop, cdefs[drop.i].c);
      const copying = canCopy && next.ctrlKey;
      if (subtask) {
        const base = !subtask.schedule.time && !drop.allDay ? parseYmd(subtask.schedule.first) : originDay;
        if (!copying && !drop.allDay && subtask.schedule.time && +drop.start === subtask.start && +drop.end === subtask.end) return;
        const clock = drop.allDay ? { time: null, endTime: null } : { time: hhmm(drop.start), endTime: hhmm(drop.end) };
        return shiftCalendarSubtask(subtask, base, drop.day, clock, copying);
      }
      if (parentRange) return shiftCalendarParent(task, originDay, drop.day, copying);
      if (task) {
        const due = ymd(drop.allDay ? drop.day : drop.start);
        const time = drop.allDay ? null : hhmm(drop.start);
        const durationMinutes = drop.allDay ? null : Math.round((drop.end - drop.start) / MINUTE);
        const dest = resize ? null : cdefs[drop.i].c;
        const calendarKey = dest ? calKey(dest) : task.calendarKey || null;
        if (copying || due !== task.due || time !== task.time || (time && durationMinutes !== taskDuration(task)) || calendarKey !== (task.calendarKey || null)) {
          saveTask({ ...task, id: copying ? undefined : task.id, due, time, durationMinutes, calendarKey });
        }
      } else if (event) {
        if (resize && +drop.end !== +event._e) updateEvent(event, { end: drop.end.toISOString() });
        else if (!resize && (copying || +drop.start !== +event._s)) {
          const dates = { start: drop.start.toISOString(), end: drop.end.toISOString() };
          if (copying) copyEvent(event, dates);
          else updateEvent(event, dates);
        }
      } else {
        const cd = cdefs[origin];
        openQuickCreate({ start: drop.start, end: drop.end, cal: cd.c ? calKey(cd.c) : undefined }, point.clientX);
      }
    }

    if (!pending) ev.preventDefault();
    cancelGridDrag = cleanup;
    document.addEventListener('pointermove', move);
    if (touchPan) body.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('pointerup', finish);
    document.addEventListener('pointercancel', cleanup);
    document.addEventListener('keydown', modifier);
    document.addEventListener('keyup', modifier);
    window.addEventListener('blur', cleanup);
    body.addEventListener('scroll', onScroll);
  }
}
