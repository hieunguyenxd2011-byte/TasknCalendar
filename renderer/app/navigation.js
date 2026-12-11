// Menu chuột phải, điều hướng, nút trên thanh công cụ.
'use strict';

/* ---------- menu chuột phải ---------- */
function closeCtx() { const c = $('#ctxMenu'); if (c) c.remove(); }
function showCtx(x, y, o) {
  closeCtx();
  const m = document.createElement('div'); m.id = 'ctxMenu'; m.className = 'ctx';
  m.innerHTML = `<button class="ctx-item" id="cx_del" ${o.ro ? 'disabled' : ''}><span>🗑</span>Xóa</button>${o.onUnschedule ? `<button type="button" class="ctx-item" id="cx_unschedule"><span aria-hidden="true">↶</span>${unscheduleLabel}</button>` : ''}<div class="ctx-sep"></div>
    <div class="ctx-label"><span class="ctx-chip"><i style="background:${esc(o.dot)}"></i><span class="ctx-name">${esc(o.label)}</span></span><button class="ctx-edit" id="cx_edit" title="${o.ro ? 'Xem chi tiết' : 'Chỉnh sửa'}">✎</button></div>
    ${o.ro ? '<div class="ctx-note">Lịch chỉ đọc.</div>' : ''}`;
  document.body.appendChild(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 8)) + 'px'; m.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 8)) + 'px';
  $('#cx_del', m).onclick = () => { closeCtx(); o.onDelete(); };
  $('#cx_edit', m).onclick = () => { closeCtx(); o.onEdit(); };
  if (o.onUnschedule) $('#cx_unschedule', m).onclick = () => { closeCtx(); o.onUnschedule(); };
  if (!o.ro) $('#cx_del', m).focus();
}
document.addEventListener('contextmenu', (e) => {
  if ($('#modalRoot').firstChild) return;
  const evEl = e.target.closest('[data-ev]'), tkEl = e.target.closest('[data-task]');
  if (!evEl && !tkEl) return;
  e.preventDefault();
  if (evEl && (!tkEl || evEl.contains(tkEl) === false)) {
    const ev = findEvent(evEl.dataset.ev); if (!ev) return; const cal = calOf(ev);
    if (cal === holidayCalendar) return openEventPreview(ev, evEl);
    return showCtx(e.clientX, e.clientY, { label: cal ? cal.name : 'Lịch', dot: ev._c, ro: ev._ro, onDelete: () => deleteEvent(ev), onEdit: () => openEvent(ev),
      onUnschedule: canUnscheduleEvent(ev) ? () => openItemConversion('event', ev, { unscheduled: true }) : null });
  }
  const t = findTask(tkEl.dataset.task); if (!t) return; const l = listOf(t);
  showCtx(e.clientX, e.clientY, { label: l ? l.name : 'Công việc', dot: t._c, ro: false, onDelete: () => deleteTask(t), onEdit: () => openTask(t),
    onUnschedule: canUnscheduleTask(t) ? () => unscheduleTask(t) : null });
});
document.addEventListener('mousedown', (e) => { if (!(e.target.closest && e.target.closest('#ctxMenu'))) closeCtx(); }, true);
window.addEventListener('blur', closeCtx); window.addEventListener('resize', closeCtx); document.addEventListener('wheel', closeCtx, { passive: true });

/* ---------- điều hướng ---------- */
function shift(dir) {
  const d = S.date;
  if (S.mode !== 'cal') return;
  if (S.view === 'day') S.date = addDays(d, dir); else if (S.view === 'week') S.date = addDays(d, 7 * dir);
  else if (S.view === '7day') {
    const dates = customViewDates(d);
    const first = dir > 0 ? adjacentShownDay(dates.at(-1), 1) : customDates(addDays(dates[0], -1), -1).at(-1);
    S.date = offsetCustomViewDay(first, 1);
  }
  else if (S.view === 'year') S.date = new Date(d.getFullYear() + dir, d.getMonth(), 1);
  else if (S.view === 'month') S.date = new Date(d.getFullYear(), d.getMonth() + dir, 1); else S.date = addDays(d, 30 * dir);
  S.mini = new Date(S.date); render(); reload();
}
/* Vuốt ngang trên màn hình cảm ứng cho chế độ Tháng và Năm: trang trượt theo ngón tay, nhấc tay thì lật sang tháng/năm kế bên. */
if (window.api.platform === 'web') {
  const SWIPE_AXIS_SLOP = 8, SWIPE_FLIP = 70, SWIPE_FLING_MS = 120;
  let swipe;
  document.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || S.mode !== 'cal' || S.q || (S.view !== 'month' && S.view !== 'year')) return;
    const page = event.target.closest?.('#main .month, #main .year');
    if (!page || event.target.closest('button,input,select,textarea,a,[data-task-open],.calendar-task-check')) return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY, page, axis: null, offset: 0, samples: [] };
  }, true);
  document.addEventListener('pointermove', (event) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const dx = event.clientX - swipe.x, dy = event.clientY - swipe.y;
    if (!swipe.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_AXIS_SLOP) return;
      swipe.axis = Math.abs(dx) > Math.abs(dy) * 1.1 ? 'x' : 'y';
      if (swipe.axis === 'x') { swipe.page.style.willChange = 'transform,opacity'; suppressGridClick = true; }
    }
    if (swipe.axis !== 'x') return;
    swipe.offset = dx;
    swipe.samples.push({ t: event.timeStamp, x: event.clientX });
    if (swipe.samples.length > 8) swipe.samples.shift();
    const width = swipe.page.clientWidth || 1;
    swipe.page.style.transition = 'none';
    swipe.page.style.transform = 'translate3d(' + dx + 'px,0,0)';
    swipe.page.style.opacity = String(1 - Math.min(0.5, Math.abs(dx) / width));
  }, true);
  const endSwipe = (event, cancelled) => {
    if (!swipe || event.pointerId !== swipe.id) return;
    const { page, axis, offset, samples } = swipe;
    swipe = undefined;
    if (axis !== 'x') return;
    const recent = samples.filter((s) => event.timeStamp - s.t <= 100);
    const speed = recent.length > 1 && event.timeStamp - recent.at(-1).t <= 80 ? (recent.at(-1).x - recent[0].x) / Math.max(12, recent.at(-1).t - recent[0].t) : 0;
    const projected = offset + speed * SWIPE_FLING_MS;
    const flip = !cancelled && Math.abs(projected) >= SWIPE_FLIP;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const width = page.clientWidth || 1;
    const direction = projected < 0 ? 1 : -1;
    const reset = () => { page.style.removeProperty('transform'); page.style.removeProperty('opacity'); page.style.removeProperty('transition'); page.style.removeProperty('will-change'); };
    if (!flip) {
      if (reduce) return reset();
      page.style.transition = 'transform 200ms cubic-bezier(.22,.8,.3,1),opacity 200ms';
      page.style.transform = 'translate3d(0,0,0)';
      page.style.opacity = '1';
      return void setTimeout(reset, 230);
    }
    const go = () => {
      shift(direction);
      const next = document.querySelector('#main .month, #main .year');
      if (next && !reduce) next.animate([{ transform: 'translate3d(' + direction * width * 0.25 + 'px,0,0)', opacity: 0.35 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.22,.8,.3,1)' });
    };
    if (reduce) { reset(); return go(); }
    page.style.transition = 'transform 140ms ease-in,opacity 140ms ease-in';
    page.style.transform = 'translate3d(' + -direction * width * 0.3 + 'px,0,0)';
    page.style.opacity = '0';
    setTimeout(go, 150);
  };
  document.addEventListener('pointerup', (event) => endSwipe(event, false), true);
  document.addEventListener('pointercancel', (event) => endSwipe(event, true), true);
}
function goto(d, view) { closeSearch(false); S.date = d; S.mini = new Date(d); if (view) S.view = view; S.mode = 'cal'; S.scrollHour = null; render(); reload(); }
function chooseView(view) {
  closeSearch(false);
  const next = validView(view);
  S.view = next;
  S.mode = 'cal';
  S.scrollHour = null;
  if (S.settings.defaultView !== next) {
    S.settings.defaultView = next;
    ipc('settings:save', { defaultView: next }).catch((error) => toast('Không lưu được chế độ xem: ' + error.message, true));
  }
  render(); reload();
}

document.addEventListener('pointerdown', () => { suppressGridClick = false; }, true);
const pendingTaskChecks = new Set();
async function toggleTaskCheck(check) {
  const key = check.dataset.chk;
  const task = findTask(key);
  if (!task || pendingTaskChecks.has(key)) return;
  if (ProjectStats.checks(task).total) return openProjectCard(task, listOf(task));
  const restoreFocus = document.activeElement === check;
  const dateOf = (button) => {
    const column = button.closest('.col,.m-cell');
    return column?.dataset.date || column?.dataset.day;
  };
  const date = dateOf(check);
  pendingTaskChecks.add(key);
  try { await saveTask({ ...task, done: !task.done }); }
  catch (error) { toast('Không đọc lại được công việc: ' + error.message, true); }
  finally {
    pendingTaskChecks.delete(key);
    if (restoreFocus && document.activeElement === document.body) {
      const visibleChecks = $$('button[data-chk]').filter((button) => button.dataset.chk === key);
      const match = visibleChecks.find((button) => dateOf(button) === date) || visibleChecks[0];
      match?.focus({ preventScroll: true });
    }
  }
}

async function toggleCalendarSubtask(button, card) {
  const task = findTask(card.dataset.subParent);
  if (!task || button.disabled) return;
  button.disabled = true;
  const ref = JSON.parse(card.dataset.subRef), done = button.getAttribute('aria-pressed') !== 'true';
  try { await setChecklistCompletion(task, ref, done); }
  finally { button.disabled = false; }
}

document.addEventListener('click', (e) => {
  if (suppressGridClick && e.detail > 0) { suppressGridClick = false; return; }
  const t = e.target;
  const cm = $('#createMenu'); if (!t.closest('.create-wrap')) cm.classList.add('hidden');
  const nw = t.closest('[data-new]'); if (nw) { cm.classList.add('hidden'); return nw.dataset.new === 'event' ? openEvent(null) : openTask(null); }
  const check = t.closest('[data-chk]');
  if (check) { toggleTaskCheck(check); e.stopPropagation(); return; }
  const subcard = t.closest('[data-sub-parent]');
  if (subcard) {
    const button = t.closest('[data-sub-check]');
    if (button) return void toggleCalendarSubtask(button, subcard);
    const parent = findTask(subcard.dataset.subParent), list = parent && listOf(parent);
    if (parent && list?.project) openProjectCard(parent, list);
    return;
  }
  const evEl = t.closest('[data-ev]'); if (evEl) { const ev = findEvent(evEl.dataset.ev); if (ev) return openEventPreview(ev, evEl); }
  const tkEl = t.closest('[data-task]'); if (tkEl) { const tk = findTask(tkEl.dataset.task); if (tk) return openTaskPreview(tk, tkEl); }
  const dh = t.closest('[data-day]'); if (dh) { const d = parseYmd(dh.dataset.day); if (dh.classList.contains('y-d')) return goto(d, 'day'); if (dh.dataset.ym) return goto(d, 'month'); return dh.classList.contains('m-cell') && !t.closest('.chip,.more') ? goto(d, 'day') : (dh.classList.contains('dayh') ? goto(d, 'day') : (t.closest('.more') ? goto(d, 'day') : 0)); }
  const md = t.closest('.mini-grid .d'); if (md) return goto(parseYmd(md.dataset.d));
  const ci = t.closest('[data-cal]');
  if (ci) {
    const k = ci.dataset.cal;
    if (k === holidayKey) return setHolidayVisibility(isHidden(holidayCalendar)).catch((error) => toast(error.message, true));
    const h = S.settings.hiddenCals, i = h.indexOf(k);
    if (i >= 0) h.splice(i, 1); else h.push(k);
    ipc('settings:save', { hiddenCals: h }); render(); refreshRemoteLater(); return reload(250);
  }
  const rm = t.closest('[data-rm]'); if (rm) return confirmRemove(rm.dataset.rm);
  const tf = t.closest('[data-tf]'); if (tf) { S.tfilter = tf.dataset.tf; return render(); }
  const tl = t.closest('[data-tl]'); if (tl) { S.tlist = tl.dataset.tl; return render(); }
  if (t.closest('[data-list-new]')) return openList();
  const listEdit = t.closest('[data-list-edit]'); if (listEdit) return openList(S.local.taskLists.find((l) => l.id === listEdit.dataset.listEdit));
});
$('#btnToday').onclick = () => goto(new Date());
$('#btnPrev').onclick = () => shift(-1); $('#btnNext').onclick = () => shift(1);
$('#miniPrev').onclick = () => { S.mini = new Date(S.mini.getFullYear(), S.mini.getMonth() - 1, 1); renderSide(); };
$('#miniNext').onclick = () => { S.mini = new Date(S.mini.getFullYear(), S.mini.getMonth() + 1, 1); renderSide(); };
const viewControl = $('#viewControl'), viewTrigger = $('#viewSel'), viewOptions = $('#viewOptions');
const viewItems = $$('[data-view-option]', viewOptions);
function closeViewMenu(restoreFocus = false) {
  viewOptions.hidden = true;
  viewTrigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) viewTrigger.focus({ preventScroll: true });
}
function showViewMenu(focusOption) {
  viewOptions.hidden = false;
  viewTrigger.setAttribute('aria-expanded', 'true');
  (focusOption || viewItems.find((button) => button.dataset.viewOption === S.view) || viewItems[0]).focus({ preventScroll: true });
}
viewTrigger.onclick = () => viewOptions.hidden ? showViewMenu() : closeViewMenu(true);
viewTrigger.onkeydown = (event) => {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
  event.preventDefault();
  event.stopPropagation();
  showViewMenu(event.key === 'ArrowDown' ? viewItems[0] : viewItems.at(-1));
};
viewOptions.onclick = (event) => {
  const item = event.target.closest('[data-view-option]');
  if (!item) return;
  closeViewMenu(true);
  chooseView(item.dataset.viewOption);
};
viewOptions.onkeydown = (event) => {
  event.stopPropagation();
  if (event.key === 'Escape') {
    event.preventDefault();
    closeViewMenu(true);
    return;
  }
  const current = viewItems.indexOf(document.activeElement);
  let next;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = viewItems.length - 1;
  if (event.key === 'ArrowDown') next = (current + 1) % viewItems.length;
  if (event.key === 'ArrowUp') next = (current - 1 + viewItems.length) % viewItems.length;
  if (next === undefined) return;
  event.preventDefault();
  viewItems[next].focus({ preventScroll: true });
};
viewControl.addEventListener('focusout', (event) => {
  if (event.relatedTarget && !viewControl.contains(event.relatedTarget)) closeViewMenu();
});
document.addEventListener('pointerdown', (event) => {
  if (!viewOptions.hidden && !viewControl.contains(event.target)) closeViewMenu();
});
$('#modeCal').onclick = () => { S.mode = 'cal'; render(); }; $('#modeTasks').onclick = () => { S.mode = 'tasks'; render(); };
$('#modeProjects').onclick = () => { closeModal(); S.mode = 'projects'; render(); };
$('#modeApps').onclick = () => { closeModal(); closeSearch(false); S.mode = 'apps'; render(); };
// Windows: các màn hình là thanh tab kiểu trình duyệt trên cùng. Bản web giữ nhóm nút (điện thoại đặt ở đáy).
if (!document.documentElement.classList.contains('web')) {
  const tabs = $('#modeCal').parentElement;
  tabs.className = 'mode-tabs';
  tabs.setAttribute('aria-label', 'Màn hình');
  $('#topbar').prepend(tabs);
}
$('#btnCreate').onclick = (e) => { e.stopPropagation(); $('#createMenu').classList.toggle('hidden'); };
$('#btnSidebar').onclick = () => $('#sidebar').classList.toggle('collapsed');
$('#btnSettings').onclick = () => openSettings(); $('#btnSync').onclick = () => syncAll();
$('#btnHelp').onclick = () => openHelp();
