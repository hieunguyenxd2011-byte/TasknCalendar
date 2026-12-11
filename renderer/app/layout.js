// Thanh trên, thanh bên, chọn chế độ xem.
'use strict';

/* ---------- vẽ giao diện ---------- */
function render() { renderTop(); renderSide(); renderUnscheduledTasks(); renderMain(); itemPreview?.position(); settingsPage?.refreshCalendars(); }

const showLunar = () => S.settings.showLunar !== false;
// Ngày âm hiển thị cạnh ngày dương; mùng 1 và rằm được làm nổi.
function lunarTag(date, full = false) {
  if (!showLunar()) return '';
  const { day } = Lunar.convert(date);
  return `<small class="lunar${day === 1 || day === 15 ? ' mark' : ''}" title="${Lunar.describe(date)}">${Lunar.label(date, full)}</small>`;
}

const wallpaperOptions = {
  default: 'Theo giao diện sáng hoặc tối',
  blue: 'Xanh đại dương',
  green: 'Xanh rêu',
  plum: 'Tím mận',
  image: 'Ảnh của tôi',
};
const wallpaperDataLimit = 420000;
const validWallpaperMode = (mode) => Object.hasOwn(wallpaperOptions, mode) ? mode : 'default';
const validWallpaperImage = (image) => typeof image === 'string' && image.length <= wallpaperDataLimit
  && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image);

const wallpaperShade = (value) => Number.isFinite(value) ? Math.max(20, Math.min(90, Math.round(value))) : null;

function applyWallpaper(element, mode, image, shade) {
  const opacity = wallpaperShade(shade);
  element.style.setProperty('--wallpaper-opacity', opacity == null ? 'var(--wallpaper-default-opacity)' : opacity + '%');
  mode = validWallpaperMode(mode);
  if (mode === 'image' && !validWallpaperImage(image)) mode = 'default';
  const source = mode === 'image' ? 'url("' + image + '")' : '';
  if (element.dataset.wallpaper !== mode) element.dataset.wallpaper = mode;
  if (element.style.getPropertyValue('--app-wallpaper-image') !== source) {
    if (source) element.style.setProperty('--app-wallpaper-image', source);
    else element.style.removeProperty('--app-wallpaper-image');
  }
}

function renderTop() {
  document.body.classList.toggle('light', S.settings.theme === 'light');
  applyWallpaper(document.body, S.settings.wallpaperMode, S.settings.wallpaperImage, S.settings.wallpaperShade);
  document.body.classList.toggle('project-mode', S.mode === 'projects');
  document.body.classList.toggle('apps-mode', S.mode === 'apps');
  $('#modeApps').classList.toggle('on', S.mode === 'apps');
  $('#modeApps').setAttribute('aria-pressed', String(S.mode === 'apps'));
  document.body.classList.toggle('calendar-mode', S.mode === 'cal');
  $('#modeCal').classList.toggle('on', S.mode === 'cal'); $('#modeTasks').classList.toggle('on', S.mode === 'tasks');
  $('#modeCal').setAttribute('aria-pressed', String(S.mode === 'cal'));
  $('#modeTasks').setAttribute('aria-pressed', String(S.mode === 'tasks'));
  $('#modeProjects').classList.toggle('on', S.mode === 'projects');
  $('#modeProjects').setAttribute('aria-pressed', String(S.mode === 'projects'));
  const viewButton = $('#viewSel');
  const customLabel = customDayCount(S.settings.customDays) + ' ngày';
  const viewLabel = S.view === '7day' ? customLabel : viewLabels[S.view];
  viewButton.textContent = viewLabel;
  viewButton.setAttribute('aria-label', 'Chế độ xem lịch · ' + viewLabel);
  $('#viewControl').hidden = S.mode !== 'cal';
  document.body.classList.toggle('kb-mode', S.mode === 'kb');
  $('#modeKb')?.classList.toggle('on', S.mode === 'kb');
  $('#modeKb')?.setAttribute('aria-pressed', String(S.mode === 'kb'));
  if (S.mode === 'cal') drawAppRail();
  for (const option of $$('[data-view-option]', $('#viewOptions'))) {
    const key = option.dataset.viewOption;
    if (key === '7day') option.textContent = customLabel;
    option.setAttribute('aria-checked', String(key === S.view));
  }
  const d = S.date; let t = '', b = '';
  if (S.mode === 'projects') t = 'Dự án';
  else if (S.mode === 'apps') t = 'Ứng dụng';
  else if (S.mode === 'kb') t = 'Kho tri thức';
  else if (S.mode === 'tasks') t = 'Công việc';
  else if (S.q) t = 'Kết quả tìm kiếm';
  else if (S.view === 'year') t = 'Năm ' + d.getFullYear();
  else if (S.view === 'week' || S.view === '7day') {
    const dates = S.view === 'week' ? [weekStart(d), addDays(weekStart(d), 6)] : customViewDates(d);
    const s = dates[0], e = dates.at(-1);
    t = s.getMonth() === e.getMonth() ? `Tháng ${s.getMonth() + 1}, ${s.getFullYear()}`
      : s.getFullYear() === e.getFullYear() ? `Tháng ${s.getMonth() + 1} – Tháng ${e.getMonth() + 1}, ${s.getFullYear()}` : `Tháng ${s.getMonth() + 1}, ${s.getFullYear()} – Tháng ${e.getMonth() + 1}, ${e.getFullYear()}`;
    b = S.view === 'week' && S.settings.showWeekNumbers !== false ? 'Tuần ' + isoWeek(addDays(s, 3)) : '';
  } else if (S.view === 'day') t = `${d.getDate()} tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
  else t = `Tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
  $('#title').textContent = t; $('#weekBadge').textContent = b; $('#weekBadge').classList.toggle('hidden', !b);
}

const closedSidebarGroups = new Set();
function rememberSidebarGroup(group) {
  group.ontoggle = () => {
    if (group.open) closedSidebarGroups.delete(group.dataset.sidebarGroup);
    else closedSidebarGroups.add(group.dataset.sidebarGroup);
  };
}

function renderSide() {
  // mini calendar
  const m = S.mini, first = new Date(m.getFullYear(), m.getMonth(), 1), gs = weekStart(first);
  $('#miniTitle').textContent = `Tháng ${m.getMonth() + 1}, ${m.getFullYear()}`;
  let h = '<div class="h"></div>';
  for (let i = 0; i < 7; i++) h += `<div class="h">${DOW[(S.settings.weekStart + i) % 7]}</div>`;
  const today = new Date();
  for (let r = 0; r < 6; r++) {
    h += `<div class="wk">${isoWeek(addDays(gs, r * 7 + 3))}</div>`;
    for (let c = 0; c < 7; c++) {
      const d = addDays(gs, r * 7 + c);
      const cls = ['d', d.getMonth() !== m.getMonth() ? 'out' : '', sameDay(d, today) ? 'today' : '', sameDay(d, S.date) && !sameDay(d, today) ? 'sel' : ''].join(' ');
      h += `<div class="${cls}" data-d="${ymd(d)}"${showLunar() ? ` title="${Lunar.describe(d)}"` : ''}>${d.getDate()}</div>`;
    }
  }
  $('#miniGrid').style.gridTemplateColumns = '22px repeat(7,1fr)'; $('#miniGrid').innerHTML = h;
  // danh sách lịch
  const groups = [{ id: 'local', title: 'Lịch cục bộ', cals: taskCalendars().filter((c) => c.accountId === 'local') }];
  S.accounts.forEach((a) => groups.push({ id: a.id, title: `${a.email} (${a.provider === 'google' ? 'Google' : 'Outlook'})`, acc: a, cals: S.rCals.filter((c) => c.accountId === a.id) }));
  groups.push({ id: 'builtin', title: 'Lịch tích hợp', cals: [holidayCalendar] });
  $('#calList').innerHTML = groups.map((g) => `<div class="cal-group${g.acc ? ' has-action' : ''}"><details data-sidebar-group="${esc(g.id)}"${closedSidebarGroups.has(g.id) ? '' : ' open'}><summary title="${esc(g.title)}"><span>${esc(g.title)}</span></summary>` +
    (g.cals.length ? g.cals.map((c) => `<div class="cal-item" data-cal="${esc(calKey(c))}"><div class="box" style="border-color:${esc(c.color)};background:${isHidden(c) ? 'transparent' : esc(c.color)}">${isHidden(c) ? '' : '✓'}</div><span class="n">${esc(c.name)}</span></div>`).join('') : '<div class="empty" style="padding:6px;text-align:left;font-size:12px">Đang tải…</div>') + '</details>' + (g.acc ? `<button type="button" class="x sidebar-group-action" data-rm="${esc(g.id)}" aria-label="Ngắt kết nối" title="Ngắt kết nối">✕</button>` : '') + '</div>').join('');
  for (const group of $$('[data-sidebar-group]', $('#calList'))) rememberSidebarGroup(group);
}

// Khi thanh bên nằm ngoài khung nhìn, hiện một đích thả ngay trên lịch.
function pendingDropZone(item, event) {
  if (!(event ? item && canUnscheduleEvent(item) : item && canUnscheduleTask(item))) return null;
  const section = $('#unscheduledTasks'), sidebar = $('#sidebar');
  const floating = document.createElement('div');
  floating.className = 'unscheduled-drop-float';
  floating.textContent = 'Thả vào Việc chưa ấn định';
  let active;
  return {
    at(point) {
      const rect = section.getBoundingClientRect(), side = sidebar.getBoundingClientRect();
      const visible = !section.hidden && rect.width > 0 && rect.top < Math.min(innerHeight, side.bottom) && rect.bottom > side.top;
      if (!visible && !floating.isConnected) document.body.append(floating);
      if (visible) floating.remove();
      const zone = visible ? section : floating;
      active?.classList.remove('pending-drop-ready', 'pending-drop-over');
      active = zone;
      const hit = !point.ctrlKey && zone.contains(document.elementFromPoint(point.clientX, point.clientY));
      zone.classList.add('pending-drop-ready');
      zone.classList.toggle('pending-drop-over', hit);
      return hit;
    },
    clear() {
      active?.classList.remove('pending-drop-ready', 'pending-drop-over');
      floating.remove();
    },
    save() { return event ? convertPendingEvent(item) : unscheduleTask(item); },
  };
}

function beginPendingCalendarDrag() {
  document.dispatchEvent(new Event('calendar-pending-drag'));
}

function renderUnscheduledTasks() {
  const section = $('#unscheduledTasks');
  section.hidden = S.mode !== 'cal';
  if (section.hidden) return;
  const pending = [...S.local.tasks, ...S.rTasks]
    .filter((task) => !task.done && !task.project?.archived && !taskDay(task));
  section.innerHTML = `<details data-sidebar-group="unscheduled"${closedSidebarGroups.has('unscheduled') ? '' : ' open'}><summary><span>Việc chưa ấn định</span><span class="unscheduled-count">${pending.length}</span></summary>` +
    (pending.length ? pending.map((task, index) => '<button type="button" class="unscheduled-task" data-unscheduled-index="' +
      index + '" title="' + esc(calTitle(task)) + '">' + esc(calTitle(task)) + '</button>').join('') :
      '<p class="unscheduled-empty">Chưa có việc nào</p>') +
    '</details><button type="button" class="unscheduled-add sidebar-group-action" aria-label="Thêm việc chưa ấn định" title="Thêm việc chưa ấn định">+</button>';
  rememberSidebarGroup($('details', section));
  $('.unscheduled-add', section).onclick = () => openTask(null, { list: 'local|local' });
  for (const button of $$('[data-unscheduled-index]', section)) {
    const task = pending[Number(button.dataset.unscheduledIndex)];
    button.onpointerdown = (event) => startPendingCalendarDrag?.(event, { task, source: button });
    button.onclick = (event) => { if (!suppressGridClick || !event.detail) openTask(task); };
  }
}

let cancelGridDrag, startPendingCalendarDrag;
let suppressGridClick = false;
function renderMain() {
  cancelGridDrag?.();
  startPendingCalendarDrag = undefined;
  const m = $('#main'), previousGrid = $('#tgBody');
  if (previousGrid) S.scrollHour = previousGrid.scrollTop / timeGridHourHeight(previousGrid);
  if (S.mode === 'kb') return renderKnowledge(m);
  if (S.mode === 'apps') return renderAppStudio(m);
  if (S.mode === 'tasks') return renderTasksView(m);
  if (S.mode === 'projects') return renderProjects(m);
  if (S.q) return renderSearch(m);
  if (S.view === '7day') return renderTimeGrid(m, customViewDates(S.date));
  if (S.view === 'week' || S.view === 'day') {
    let days = S.view === 'day' ? [sod(S.date)] : Array.from({ length: 7 }, (_, i) => addDays(weekStart(S.date), i));
    if (S.view === 'week' && S.settings.showWeekends === false) days = days.filter((d) => !isWeekend(d));
    return renderTimeGrid(m, days);
  }
  if (S.view === 'month') return renderMonth(m);
  if (S.view === 'year') return renderYear(m);
  return renderAgenda(m);
}
