// Hộp sửa sự kiện và công việc.
'use strict';

function colorPicker(box, initial, defColor) {
  let col = initial;
  const draw = () => {
    const effectiveColor = col || defColor();
    const cus = col && !PALETTE.includes(col);
    const swatch = (h) => `<button type="button" class="sw ${col === h ? 'on' : ''}" data-c="${h}" style="background:${h};color:${fg(h)}" title="${h}" aria-label="${h}">${col === h ? '✓' : ''}</button>`;
    box.innerHTML = `<button type="button" class="sw def ${!col ? 'on' : ''}" data-c="" style="background:${esc(defColor())}" title="Mặc định">${!col ? '✓' : ''}</button>` +
      PALETTE.map(swatch).join('') +
      `<input type="color" id="cp_custom" value="${esc(effectiveColor)}" title="Màu tuỳ chọn"><span style="font-size:11px;color:var(--dim)">${cus ? 'Màu tuỳ chọn' : ''}</span>`;
    $$('.sw', box).forEach((b) => { b.onclick = () => { col = b.dataset.c || null; draw(); }; });
    const ci = $('#cp_custom', box);
    ci.oninput = (ev) => {
      col = ev.target.value;
      $$('.sw', box).forEach((b) => b.classList.remove('on'));
    };
    ci.onchange = draw;
  };
  draw(); return { get: () => col, redraw: draw };
}

const REM_OPTS = [[0, 'Tại thời điểm bắt đầu'], [5, '5 phút'], [10, '10 phút'], [15, '15 phút'], [30, '30 phút'], [60, '1 giờ'], [120, '2 giờ'], [1440, '1 ngày'], [2880, '2 ngày'], [10080, '1 tuần']];
const remText = (m) => (REM_OPTS.find((o) => o[0] === m) || [m, m + ' phút'])[1];
const DOWN = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];
function recKind(rec, sd) {
  if (!rec) return 'none'; if (rec.unsupported) return 'keep';
  const n = rec.interval || 1, e = rec.end || { type: 'never' };
  if (n === 1 && e.type === 'never') {
    if (rec.freq === 'DAILY') return 'daily';
    if (rec.freq === 'WEEKLY' && (rec.byDay || []).length === 1 && rec.byDay[0] === sd.getDay()) return 'weekly';
    if (rec.freq === 'WEEKLY' && [...(rec.byDay || [])].sort().join() === '1,2,3,4,5') return 'weekdays';
    if (rec.freq === 'MONTHLY' && !rec.nth) return 'monthly_dom';
    if (rec.freq === 'MONTHLY' && rec.nth && JSON.stringify(rec.nth) === JSON.stringify(Recur.nthOf(sd))) return 'monthly_nth';
    if (rec.freq === 'YEARLY') return 'yearly';
  }
  return 'custom';
}
function openEvent(e, init) {
  const cals = writableCalendars(); const now = new Date();
  const s = e ? e._s : (init ? init.start : new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1));
  const en = e ? e._e : (init ? init.end : new Date(+s + (+S.settings.defDur || 60) * 60000));
  const allDay = e ? !!e.allDay : !!init?.allDay, ro = e && e._ro, endShow = allDay ? addDays(en, -1) : en;
  const preferred = defaultCalendar(init?.cal, cals);
  const defCal = e ? `${e.accountId}|${e.calId}` : preferred ? calKey(preferred) : '';
  const projectId = e?.projectId ?? init?.projectId ?? '';
  const boards = projectLists().filter((list) => !list.project.archived || list.id === projectId);
  const origRec = e ? (e.recurrence || null) : null; let rec0 = origRec, recLoaded = !(e && e.seriesId);
  let rem = e && e.reminders !== undefined ? (e.reminders === null ? null : [...e.reminders]) : init?.reminders ?? null;
  const dowBtns = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="dw"><input type="checkbox" data-dw="${d}">${DOW[d]}</label>`).join('');
  modal(`<h2>${e ? (ro ? 'Chi tiết sự kiện (chỉ đọc)' : 'Sửa sự kiện') : init?.appointment ? 'Cuộc hẹn mới' : 'Sự kiện mới'}${e && e._rec ? ' <small style="color:var(--dim);font-size:12px">↻ lặp lại</small>' : ''}</h2>
  ${init?.aiNote ? `<p class="note">${esc(init.aiNote)}</p>` : ''}
  <label>Tiêu đề</label><input type="text" id="f_title" value="${esc(e?.title ?? init?.title ?? '')}" placeholder="Thêm tiêu đề">
  <label>Lịch</label><select id="f_cal" ${e ? 'disabled' : ''}>${(e ? allCals() : cals).map((c) => `<option value="${esc(calKey(c))}" ${calKey(c) === defCal ? 'selected' : ''}>${esc(c.name)}${c.accountId !== 'local' ? ' — ' + esc((S.accounts.find((a) => a.id === c.accountId) || {}).email || '') : ''}</option>`).join('')}</select>
  <div id="f_projbox"><label for="f_proj">Dự án</label><select id="f_proj"><option value="">Không gắn dự án</option>${boards.map((list) => `<option value="${esc(list.id)}" ${list.id === projectId ? 'selected' : ''}>${esc(list.name)}</option>`).join('')}</select></div>
  <label><input type="checkbox" id="f_all" ${allDay ? 'checked' : ''}> Cả ngày</label>
  <div class="row2"><div><label>Bắt đầu</label><input type="date" id="f_sd" value="${ymd(s)}"><input type="time" id="f_st" value="${hhmm(s)}" style="margin-top:6px"></div>
  <div><label>Kết thúc</label><input type="date" id="f_ed" value="${ymd(endShow)}"><input type="time" id="f_et" value="${hhmm(en)}" style="margin-top:6px"></div></div>
  <label>Lặp lại</label><select id="f_rec"></select>
  <div id="f_custom" class="subbox hidden"><div class="row3"><span>Lặp lại mỗi</span><input type="number" id="f_int" min="1" max="99" value="1"><select id="f_freq"><option value="DAILY">ngày</option><option value="WEEKLY">tuần</option><option value="MONTHLY">tháng</option><option value="YEARLY">năm</option></select></div>
    <div id="f_dws" class="dws hidden">${dowBtns}</div><select id="f_mmode" class="hidden"><option value="dom">Theo ngày trong tháng</option><option value="nth">Theo thứ trong tháng</option></select></div>
  <div id="f_endbox" class="subbox hidden"><div class="row3"><span>Kết thúc</span><select id="f_end"><option value="never">Không bao giờ</option><option value="until">Vào ngày</option><option value="count">Sau số lần</option></select><input type="date" id="f_until" class="hidden"><input type="number" id="f_count" min="1" max="999" value="10" class="hidden"></div></div>
  <label>Thông báo</label><div id="f_rems" class="chips"></div>
  <label>Khách mời <small style="color:var(--dim)">(email, cách nhau bằng dấu phẩy)</small></label><input type="text" id="f_att" value="${esc(e?.attendees?.join(', ') ?? init?.guests ?? '')}" placeholder="a@gmail.com, b@outlook.com">
  <div id="f_meetbox" class="hidden"><label><input type="checkbox" id="f_meet" ${init?.meet ? 'checked' : ''}> <span id="f_meetlbl"></span></label>${e && e.meetLink ? `<button type="button" class="btn ghost" id="f_join" style="margin-top:6px">Tham gia hội nghị video</button>` : ''}</div>
  <label>Địa điểm</label><input type="text" id="f_loc" value="${esc(e?.location ?? init?.location ?? '')}">
  <label>Mô tả</label><textarea id="f_desc" rows="3">${esc(e?.description ?? init?.description ?? '')}</textarea>
  <div class="actions">${e && !ro ? '<button class="btn danger" id="f_del">Xoá</button>' : ''}${e && /^https:\/\//.test(e.link || '') ? '<button class="btn ghost" id="f_web">Mở trên web</button>' : ''}<span class="spacer" style="flex:1"></span><button class="btn ghost" id="f_cancel">Đóng</button>${ro ? '' : '<button class="btn" id="f_save">Lưu</button>'}</div>`, (m) => {
    const calSel = () => (e ? `${e.accountId}|${e.calId}` : $('#f_cal', m).value);
    const tg = () => { const a = $('#f_all', m).checked; $('#f_st', m).classList.toggle('hidden', a); $('#f_et', m).classList.toggle('hidden', a); }; tg(); $('#f_all', m).onchange = tg;
    // Chỉ sự kiện trên lịch cục bộ gắn được với dự án.
    const projectUI = () => { $('#f_projbox', m).classList.toggle('hidden', !boards.length || calSel().split('|')[0] !== 'local'); };
    projectUI(); if (!e) $('#f_cal', m).addEventListener('change', projectUI);
    // ----- lặp lại
    const sdate = () => parseYmd($('#f_sd', m).value || ymd(s));
    const drawRecOpts = (keep) => {
      const d = sdate(), cur = keep || $('#f_rec', m).value || 'none', nth = Recur.nthOf(d);
      const o = [['none', 'Không lặp lại'], ['daily', 'Hằng ngày'], ['weekly', `Hằng tuần vào ${DOWN[d.getDay()]}`], ['monthly_dom', `Hằng tháng vào ngày ${d.getDate()}`], ['monthly_nth', `Hằng tháng vào ${DOWN[d.getDay()]} ${nth.n === -1 ? 'cuối cùng' : 'thứ ' + nth.n}`], ['yearly', `Hằng năm vào ${d.getDate()}/${d.getMonth() + 1}`], ['weekdays', 'Mọi ngày trong tuần (Thứ Hai – Thứ Sáu)'], ['custom', 'Tuỳ chỉnh…']];
      if (rec0 && rec0.unsupported) o.push(['keep', 'Lặp tuỳ chỉnh (giữ nguyên)']);
      $('#f_rec', m).innerHTML = o.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join(''); $('#f_rec', m).value = cur;
    };
    const showRec = () => {
      const k = $('#f_rec', m).value, f = $('#f_freq', m).value;
      $('#f_custom', m).classList.toggle('hidden', k !== 'custom'); $('#f_endbox', m).classList.toggle('hidden', k === 'none' || k === 'keep');
      $('#f_dws', m).classList.toggle('hidden', !(k === 'custom' && f === 'WEEKLY')); $('#f_mmode', m).classList.toggle('hidden', !(k === 'custom' && f === 'MONTHLY'));
      const et = $('#f_end', m).value; $('#f_until', m).classList.toggle('hidden', et !== 'until'); $('#f_count', m).classList.toggle('hidden', et !== 'count');
    };
    const loadRecUI = (r) => {
      const d = sdate(); drawRecOpts(recKind(r, d)); $('#f_until', m).value = ymd(addDays(d, 30));
      if (r && !r.unsupported) {
        $('#f_int', m).value = r.interval || 1; $('#f_freq', m).value = r.freq; $$('[data-dw]', m).forEach((c) => { c.checked = (r.byDay || []).includes(+c.dataset.dw); });
        $('#f_mmode', m).value = r.nth ? 'nth' : 'dom'; const en = r.end || { type: 'never' }; $('#f_end', m).value = en.type; if (en.type === 'until') $('#f_until', m).value = en.until; if (en.type === 'count') $('#f_count', m).value = en.count;
      } else { $$('[data-dw]', m).forEach((c) => { c.checked = +c.dataset.dw === d.getDay(); }); }
      showRec();
    };
    loadRecUI(rec0);
    if (!recLoaded && e.accountId !== 'local') {
      $('#f_rec', m).disabled = true; $('#f_rec', m).innerHTML = '<option>Đang tải quy tắc lặp…</option>';
      ipc('event:series', evPayload(e)).then((r) => { rec0 = r.recurrence; loadRecUI(rec0); $('#f_rec', m).disabled = !!ro; recLoaded = true; }).catch(() => { $('#f_rec', m).innerHTML = '<option value="keep">Lặp lại (không đọc được, giữ nguyên)</option>'; rec0 = { unsupported: true }; recLoaded = true; });
    }
    const buildRec = () => {
      const k = $('#f_rec', m).value; if (k === 'none') return null; if (k === 'keep') return undefined;
      const d = sdate(); let r;
      if (k === 'daily') r = { freq: 'DAILY', interval: 1 }; else if (k === 'weekdays') r = { freq: 'WEEKLY', interval: 1, byDay: [1, 2, 3, 4, 5] };
      else if (k === 'weekly') r = { freq: 'WEEKLY', interval: 1, byDay: [d.getDay()] }; else if (k === 'monthly_dom') r = { freq: 'MONTHLY', interval: 1 };
      else if (k === 'monthly_nth') r = { freq: 'MONTHLY', interval: 1, nth: Recur.nthOf(d) }; else if (k === 'yearly') r = { freq: 'YEARLY', interval: 1 };
      else {
        const f = $('#f_freq', m).value; r = { freq: f, interval: Math.max(1, Math.min(99, +$('#f_int', m).value || 1)) };
        if (f === 'WEEKLY') { const bd = $$('[data-dw]', m).filter((c) => c.checked).map((c) => +c.dataset.dw); r.byDay = bd.length ? bd : [d.getDay()]; }
        if (f === 'MONTHLY' && $('#f_mmode', m).value === 'nth') r.nth = Recur.nthOf(d);
      }
      const et = $('#f_end', m).value;
      r.end = et === 'until' && $('#f_until', m).value ? { type: 'until', until: $('#f_until', m).value } : et === 'count' ? { type: 'count', count: Math.max(1, +$('#f_count', m).value || 1) } : { type: 'never' };
      return r;
    };
    $('#f_rec', m).onchange = showRec; $('#f_freq', m).onchange = showRec; $('#f_end', m).onchange = showRec; $('#f_sd', m).onchange = () => drawRecOpts();
    // ----- thông báo
    const drawRems = () => {
      const def = defaultReminder(calSel());
      $('#f_rems', m).innerHTML = (rem === null ? [`<span class="chipx">${def ? 'Mặc định (' + def + ' phút trước)' : 'Mặc định'}${ro ? '' : ' <button type="button" data-rx="-1" title="Bỏ">✕</button>'}</span>`] : rem.map((x, i) => `<span class="chipx">${esc(remText(x))}${ro ? '' : ` <button type="button" data-rx="${i}" title="Bỏ">✕</button>`}</span>`)).join('') +
        (ro ? '' : `<select id="f_remadd"><option value="">＋ Thêm thông báo</option>${REM_OPTS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>`);
      $$('[data-rx]', m).forEach((b) => { b.onclick = () => { if (+b.dataset.rx < 0) rem = []; else rem.splice(+b.dataset.rx, 1); drawRems(); }; });
      const ad = $('#f_remadd', m); if (ad) ad.onchange = () => { const v = +ad.value; if (ad.value === '') return; rem = [...(rem || []).filter((x) => x !== v), v].sort((a, b) => a - b); drawRems(); };
    };
    drawRems();
    if (!e) $('#f_cal', m).addEventListener('change', drawRems);
    // ----- Meet / Teams
    const provOf = () => { const [a] = calSel().split('|'); const acc = S.accounts.find((x) => x.id === a); return acc ? acc.provider : null; };
    const meetUI = () => { const pv = provOf(); $('#f_meetbox', m).classList.toggle('hidden', !pv); $('#f_meetlbl', m).parentElement.style.display = e && e.meetLink ? 'none' : ''; $('#f_meetlbl', m).textContent = pv === 'google' ? 'Thêm hội nghị video Google Meet' : 'Thêm cuộc họp Microsoft Teams'; };
    meetUI(); if (!e) $('#f_cal', m).addEventListener('change', meetUI);
    if ($('#f_join', m)) $('#f_join', m).onclick = () => ipc('open:external', e.meetLink);
    if (ro) $$('input,textarea,select', m).forEach((x) => x.disabled = true);
    $('#f_cancel', m).onclick = closeModal;
    if ($('#f_web', m)) $('#f_web', m).onclick = () => ipc('open:external', e.link);
    if ($('#f_del', m)) $('#f_del', m).onclick = () => { closeModal(); deleteEvent(e); };
    const save = async () => {
      const title = $('#f_title', m).value.trim(); if (!title) return toast('Hãy nhập tiêu đề', true);
      if (!recLoaded) return toast('Đang tải quy tắc lặp, thử lại sau giây lát', true);
      const all = $('#f_all', m).checked; let st, ed;
      if (all) { st = $('#f_sd', m).value; ed = ymd(addDays(parseYmd($('#f_ed', m).value), 1)); if (ed <= st) ed = ymd(addDays(parseYmd(st), 1)); }
      else { const a = new Date(`${$('#f_sd', m).value}T${$('#f_st', m).value || '00:00'}`), b = new Date(`${$('#f_ed', m).value}T${$('#f_et', m).value || '00:00'}`); if (!(b > a)) return toast('Thời gian kết thúc phải sau thời gian bắt đầu', true); st = a.toISOString(); ed = b.toISOString(); }
      const att = guestEmails($('#f_att', m).value), bad = invalidGuest(att); if (bad) return toast('Email khách mời không hợp lệ: ' + bad, true);
      const [accountId, calId] = calSel().split('|'), recNew = buildRec();
      const p = { accountId, calId, id: e ? e.id : undefined, title, start: st, end: ed, allDay: all, location: $('#f_loc', m).value, description: $('#f_desc', m).value, color: e?.color || null, busy: e?.busy || init?.busy || 'busy', visibility: e?.visibility || init?.visibility || 'default', meet: Boolean(provOf() && $('#f_meet', m).checked && !e?.meetLink) };
      const sameArr = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
      if (accountId === 'local') p.projectId = $('#f_proj', m).value;
      if (sameArr(att, (e && e.attendees) || []) === false) p.attendees = att;
      if (!e || JSON.stringify(rem) !== JSON.stringify(e.reminders === undefined ? null : e.reminders)) p.reminders = rem;
      const sig = (r) => (!r ? 'null' : r.unsupported ? 'keep' : JSON.stringify([r.freq, r.interval || 1, [...(r.byDay || [])].sort(), r.nth ? [r.nth.n, r.nth.dow] : 0, (r.end || { type: 'never' }).type, (r.end || {}).until || '', (r.end || {}).count || 0]));
      // Đổi ngày mà vẫn chọn "Thứ Hai – Thứ Sáu": gửi quy tắc để chuỗi không bị dời sang các thứ khác.
      const keepWeekdays = e?.occ && $('#f_sd', m).value !== e.occ && $('#f_rec', m).value === 'weekdays';
      if (recNew !== undefined && (!e || sig(recNew) !== sig(rec0) || keepWeekdays)) p.recurrence = recNew;
      if (e) { p.occ = e.occ; p.seriesId = e.seriesId; p.meetLink = e.meetLink || ''; }
      if (e && isRec(e)) { const scope = await askScope('Chỉnh sửa sự kiện lặp lại', 'Lưu', e.accountId === 'local' && !!e.occ); if (!scope) return; p.scope = scope; p.origStart = e.start; p.origEnd = e.end; if (scope === 'one') delete p.recurrence; }
      else closeModal();
      saveEvent(p);
    };
    if ($('#f_save', m)) $('#f_save', m).onclick = save; m.onkeydown = (k) => { if (k.key === 'Enter' && k.target.tagName === 'INPUT' && k.target.type === 'text' && !ro) save(); };
  });
}

function openTask(t, init) {
  const localTask = t?.accountId === 'local';
  const lists = taskLists().filter((list) => (!localTask || list.accountId === 'local') &&
    (!list.project?.archived || (list.accountId === t?.accountId && list.id === t?.listId)));
  const cur = t ? `${t.accountId}|${t.listId}` : init?.list || (S.tlist !== '*' ? S.tlist : 'local|local');
  const calendars = taskCalendars(), calendarKey = t?.calendarKey ?? init?.calendarKey;
  const missingCalendar = calendarKey && !calendars.some((c) => calKey(c) === calendarKey);
  const cardMeta = t?.project || init?.project || {};
  modal(`<h2>${t ? 'Sửa công việc' : 'Công việc mới'}</h2>
  ${init?.aiNote ? `<p class="note">${esc(init.aiNote)}</p>` : ''}
  <label>Tiêu đề</label><input type="text" id="t_title" value="${esc(t?.title ?? init?.title ?? '')}">
  <label>Danh sách</label><select id="t_list" ${t && !localTask ? 'disabled' : ''}>${lists.map((l) => `<option value="${esc(l.accountId + '|' + l.id)}" ${l.accountId + '|' + l.id === cur ? 'selected' : ''}>${esc(l.name)}${l.accountId !== 'local' ? ' — ' + esc((S.accounts.find((a) => a.id === l.accountId) || {}).email || '') : ''}</option>`).join('')}</select>
  <section id="t_project_fields" hidden>
    <label for="t_project_column">Cột tiến độ</label><select id="t_project_column"></select>
    <label for="t_project_assignee">Thành viên (cách nhau bằng dấu phẩy)</label><input id="t_project_assignee" type="text" maxlength="400" value="${esc(cardMeta.assignee)}">
    <p class="note">Danh sách việc (checklist) được sửa trong cửa sổ chi tiết thẻ.</p>
  </section>
  <label for="t_calendar">Lịch</label><select id="t_calendar"><option value="">Không gán lịch</option>${calendarOptions(calendars, calendarKey)}${missingCalendar ? `<option value="${esc(calendarKey)}" selected>Lịch đã chọn</option>` : ''}</select>
  ${t?.due && cardMeta.deadline && t.due !== cardMeta.deadline ? `<p class="note">Thẻ đang nằm trên lịch ngày ${esc(shortDay(t.due))}, khác hạn chót. Bấm Lưu để gộp về ngày dưới đây.</p>` : ''}
  <div class="row2"><div><label for="t_due">Hạn hoàn thành</label><input type="date" id="t_due" value="${esc(cardMeta.deadline || t?.due || init?.due || '')}"></div>
  <div><label for="t_time">Giờ bắt đầu</label><input type="time" id="t_time" value="${esc(t?.time || init?.time || '')}"></div></div>
  <label>Mức ưu tiên</label><select id="t_pri"><option value="high">Cao</option><option value="normal">Bình thường</option><option value="low">Thấp</option></select>
  <label>Ghi chú</label><textarea id="t_notes" rows="3">${esc(t?.notes ?? init?.notes ?? '')}</textarea>
  <label id="t_done_label"><input type="checkbox" id="t_done" ${t && t.done ? 'checked' : ''}> Đã hoàn thành</label>
  <div class="actions">${t ? '<button class="btn danger" id="t_del">Xoá</button>' : ''}<span style="flex:1"></span><button class="btn ghost" id="t_cancel">Đóng</button><button class="btn" id="t_save">Lưu</button></div>`, (m) => {
    $('#t_pri', m).value = t?.priority || init?.priority || 'normal';
    const listSelect = $('#t_list', m), projectFields = $('#t_project_fields', m);
    const projectColumn = $('#t_project_column', m);
    const sync = () => {
      const [account] = listSelect.value.split('|');
      $('#t_pri', m).disabled = S.accounts.find((x) => x.id === account)?.provider === 'google';
      const board = lists.find((list) => listKey(list) === listSelect.value)?.project;
      projectFields.hidden = !board;
      $('#t_done_label', m).hidden = !!board;
      $('label[for=t_due]', m).textContent = board ? 'Hạn chót' : 'Hạn hoàn thành';
      if (!board) return;
      const selected = projectColumn.value || cardMeta.columnId;
      projectColumn.innerHTML = board.columns.map((column) => `<option value="${esc(column.id)}" ${column.id === selected ? 'selected' : ''}>${esc(column.name)}</option>`).join('');
    };
    sync();
    listSelect.onchange = sync;
    const due = $('#t_due', m), time = $('#t_time', m);
    const syncTime = () => { time.disabled = !due.value; if (time.disabled) time.value = ''; };
    syncTime(); due.oninput = syncTime;
    const calendar = $('#t_calendar', m);
    $('#t_cancel', m).onclick = closeModal; if ($('#t_del', m)) $('#t_del', m).onclick = () => { closeModal(); deleteTask(t); };
    $('#t_save', m).onclick = () => {
      const title = $('#t_title', m).value.trim(); if (!title) return toast('Hãy nhập tiêu đề', true);
      const durationMinutes = time.value ? taskDuration(t || init || {}) : null;
      const [accountId, listId] = listSelect.value.split('|');
      const project = projectFields.hidden ? undefined : {
        ...cardMeta,
        columnId: projectColumn.value, position: t?.project?.position,
        deadline: $('#t_due', m).value, assignee: $('#t_project_assignee', m).value,
      };
      const task = { accountId, listId, id: t?.id, title, calendarKey: calendar.value || null, due: due.value || null, time: time.value || null, durationMinutes,
        done: $('#t_done', m).checked, priority: $('#t_pri', m).value, notes: $('#t_notes', m).value, color: t?.color || null, project };
      closeModal(); saveTask(task);
    };
    m.onkeydown = (k) => { if (k.key === 'Enter' && k.target.id === 't_title') $('#t_save', m).click(); };
  });
}
