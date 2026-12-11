'use strict';

function draftProject(name) {
  if (!name) return null;
  const fold = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replaceAll('đ', 'd').replace(/[^a-z0-9]+/g, ' ').trim();
  const target = fold(name);
  if (!target) return null;
  const candidates = projectLists().filter((list) => !list.project.archived);
  const exact = candidates.filter((list) => fold(list.name) === target);
  if (exact.length) return exact.length === 1 ? exact[0] : null;
  const matches = candidates.filter((list) => (' ' + fold(list.name) + ' ').includes(' ' + target + ' '));
  return matches.length === 1 ? matches[0] : null;
}

function reviewAiDraft(draft) {
  const project = draftProject(draft.project);
  const aiNote = draft.project && !project ? 'Kiểm tra và chọn dự án “' + draft.project + '” nếu cần.' : '';
  if (draft.kind === 'task') {
    const notes = [draft.notes, draft.location].filter(Boolean).join('\n');
    return openTask(null, { title: draft.title, due: draft.date, time: draft.time, notes,
      durationMinutes: draft.durationMinutes, list: project ? 'local|' + project.id : 'local|local', aiNote });
  }
  const start = draft.time ? taskDate(draft.date, draft.time) : parseYmd(draft.date);
  const end = draft.time ? new Date(+start + (draft.durationMinutes || +S.settings.defDur || 60) * MINUTE) : addDays(start, 1);
  const calendar = project && writableCalendars().find((entry) => entry.accountId === 'local');
  return openEvent(null, {
    title: draft.title, start, end, allDay: !draft.time, location: draft.location, description: draft.notes,
    reminders: draft.reminderMinutes == null ? undefined : [draft.reminderMinutes],
    projectId: project?.id, cal: calendar ? calKey(calendar) : undefined, aiNote,
  });
}

/* ---------- Hỏi Cala: gửi tóm tắt lịch, việc, dự án; chỉ trả lời, không sửa gì ---------- */
const ASK_PAST_DAYS = 3, ASK_FUTURE_DAYS = 30, ASK_MAX_EVENTS = 200, ASK_MAX_TASKS = 200;
const askSupported = () => window.api.platform !== 'web';
const askTitle = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 120);

// Chỉ tiêu đề, ngày giờ, tên dự án và lịch, trạng thái. Không gửi ghi chú, mô tả, địa điểm hay tệp.
function buildAskContext(question) {
  const now = new Date(), today = sod(now), todayText = ymd(today);
  const from = addDays(today, -ASK_PAST_DAYS), to = addDays(today, ASK_FUTURE_DAYS);
  const refs = new Map(), items = [];
  const add = (item, ref) => { const id = (item.kind === 'task' ? 't' : 'e') + (refs.size + 1); refs.set(id, ref); items.push({ id, ...item }); };

  const eventList = events(from, to, { query: '', holidays: false })
    .sort((a, b) => +a._s - +b._s).slice(0, ASK_MAX_EVENTS);
  for (const e of eventList) {
    add({
      kind: 'event', title: askTitle(calTitle(e)), date: ymd(e._s), end: ymd(addDays(e._e, e.allDay ? -1 : 0)),
      time: e.allDay ? null : hhmm(e._s), until: e.allDay ? null : hhmm(e._e),
      calendar: calOf(e)?.name || null,
    }, { kind: 'event', key: eventKey(e) });
  }

  const weekAgo = ymd(addDays(today, -7));
  const open = [];
  for (const t of [...S.local.tasks, ...S.rTasks]) {
    if (t.project?.archived) continue;
    if (t.done && !(t.due && t.due >= weekAgo)) continue;
    open.push(t);
  }
  open.sort((a, b) => (a.done - b.done) || ((a.due || '9999') < (b.due || '9999') ? -1 : 1));
  for (const t of open.slice(0, ASK_MAX_TASKS)) {
    const list = listOf(t);
    const project = t.accountId === 'local' && list?.project ? list.name : null;
    add({
      kind: 'task', title: askTitle(calTitle(t)), date: t.due || null, time: t.due ? t.time || null : null,
      done: !!t.done, overdue: !t.done && !!t.due && t.due < todayText, project: project ? askTitle(project) : null,
    }, { kind: 'task', key: taskKey(t) });
  }
  const projects = [];
  for (const list of projectLists().filter((entry) => !entry.project.archived).slice(0, 60)) {
    const own = S.local.tasks.filter((t) => t.accountId === 'local' && t.listId === list.id);
    const unfinished = own.filter((t) => !t.done);
    projects.push({
      name: askTitle(list.name), open: unfinished.length, done: own.length - unfinished.length,
      overdue: unfinished.filter((t) => t.due && t.due < todayText).length,
      next: unfinished.map((t) => t.due).filter((d) => d && d >= todayText).sort()[0] || null,
      deadline: /^\d{4}-\d{2}-\d{2}$/.test(list.project.deadline || '') ? list.project.deadline : null,
    });
  }
  return {
    refs,
    payload: { question, date: todayText, time: hhmm(now), from: ymd(from), to: ymd(to), items, projects },
  };
}

function showAskAnswer(box, reply, refs) {
  box.textContent = '';
  const text = document.createElement('div');
  text.className = 'ai-answer-text';
  text.textContent = reply.answer;
  box.append(text);
  const chips = document.createElement('div');
  chips.className = 'ai-answer-refs';
  for (const id of reply.refs) {
    const ref = refs.get(id);
    if (!ref) continue;
    const item = ref.kind === 'task' ? findTask(ref.key) : findEvent(ref.key);
    if (!item) continue;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ai-answer-ref';
    chip.textContent = (ref.kind === 'task' ? '☐ ' : '◷ ') + askTitle(calTitle(item));
    chip.onclick = () => { closeModal(); if (ref.kind === 'task') openTask(item); else openEvent(item); };
    chips.append(chip);
  }
  if (chips.children.length) box.append(chips);
}

const mascotMotionKey = 'taskncalendar.assistantMotion';
function mascotMotionEnabled() {
  try { return localStorage.getItem(mascotMotionKey) !== 'off'; }
  catch { return true; }
}
let mascotMotion = mascotMotionEnabled();

function openAiDraft() {
  modal(`<header class="ai-draft-heading"><span class="ai-draft-avatar"><span class="assistant-mascot" aria-hidden="true">${mascotGear}</span></span><h2>Cala</h2></header>
    ${askSupported() ? '<div class="ai-tabs" role="tablist"><button type="button" role="tab" class="ai-tab active" data-mode="draft" aria-selected="true">Tạo lịch</button><button type="button" role="tab" class="ai-tab" data-mode="ask" aria-selected="false">Hỏi Cala</button></div>' : ''}
    <form id="ai_draft_form">
      <label for="ai_draft_text" id="ai_draft_label">Bạn muốn lên lịch việc gì?</label>
      <textarea id="ai_draft_text" rows="4" maxlength="1000" required aria-describedby="ai_draft_privacy" placeholder="Ví dụ: Thứ Sáu 9h họp công trường C3 trong 1 tiếng, nhắc trước 15 phút"></textarea>
      <p class="ai-draft-status note" id="ai_draft_status" role="status"></p>
      <div class="ai-answer" id="ai_answer" aria-live="polite" hidden></div>
      <p class="ai-draft-privacy" id="ai_draft_privacy">Câu bạn nhập và thời điểm hiện tại được gửi đến OpenAI. Bạn sẽ xem lại bản nháp trước khi lưu.</p>
      <label class="ai-draft-motion"><input id="ai_mascot_motion" type="checkbox" ${mascotMotion ? 'checked' : ''}> Hoạt ảnh linh vật</label>
      ${mascotShapePicker()}
      ${overdueOption()}
      <label class="ai-draft-motion"><input id="cala_wake" type="checkbox"> Gọi “Hi! Cala” khi ứng dụng đang mở</label>
      <button type="button" class="btn ghost cala-wake-train" id="cala_wake_train">Luyện câu gọi</button>
      ${mailSupported() ? '<button type="button" class="btn ghost cala-wake-train" id="cala_mail">✉ Thư Outlook</button>' : ''}
      <p class="ai-draft-status note" id="cala_wake_status" role="status"></p>
      <div class="actions"><button type="button" class="btn ghost" id="ai_draft_cancel">Đóng</button><button type="submit" class="btn" id="ai_draft_submit">Tạo bản nháp</button></div>
    </form>`, (panel) => {
    const form = $('#ai_draft_form', panel);
    const input = $('#ai_draft_text', panel);
    const status = $('#ai_draft_status', panel);
    const submit = $('#ai_draft_submit', panel);
    $('#ai_draft_cancel', panel).onclick = closeModal;
    const mailButton = $('#cala_mail', panel);
    if (mailButton) mailButton.onclick = openMailInbox;
    mountCalaWakeOption(panel);
    mountMascotShapePicker(panel);
    mountOverdueOption(panel);
    $('#ai_mascot_motion', panel).onchange = (event) => {
      mascotMotion = event.target.checked;
      $('#btnAiDraft').classList.toggle('motion-paused', !mascotMotion);
      try { localStorage.setItem(mascotMotionKey, mascotMotion ? 'on' : 'off'); }
      catch { /* Tùy chọn vẫn áp dụng trong phiên này. */ }
    };
    input.focus();
    let mode = 'draft';
    const answerBox = $('#ai_answer', panel);
    const label = $('#ai_draft_label', panel);
    const privacy = $('#ai_draft_privacy', panel);
    const draftCopy = { label: label.textContent, placeholder: input.placeholder, privacy: privacy.textContent, submit: submit.textContent };
    const askCopy = {
      label: 'Bạn muốn hỏi Cala điều gì?',
      placeholder: 'Ví dụ: Tuần này tôi còn việc gì quá hạn? Dự án C3 đang kẹt ở đâu?',
      privacy: 'Câu hỏi cùng tiêu đề, ngày giờ và trạng thái của lịch, việc, dự án (không gửi ghi chú, thư hay tệp) được gửi đến OpenAI. Cala chỉ trả lời, không sửa gì.',
      submit: 'Hỏi Cala',
    };
    for (const tab of $$('.ai-tab', panel)) {
      tab.onclick = () => {
        mode = tab.dataset.mode;
        for (const other of $$('.ai-tab', panel)) { const on = other === tab; other.classList.toggle('active', on); other.setAttribute('aria-selected', String(on)); }
        const copy = mode === 'ask' ? askCopy : draftCopy;
        label.textContent = copy.label; input.placeholder = copy.placeholder; privacy.textContent = copy.privacy; submit.textContent = copy.submit;
        status.textContent = ''; answerBox.hidden = true; input.focus();
      };
    }
    form.onsubmit = async (event) => {
      event.preventDefault();
      const text = input.value.trim();
      if (submit.disabled || !text) return;
      input.readOnly = submit.disabled = true;
      if (mode === 'ask') {
        status.textContent = 'Cala đang xem lịch và việc của bạn…';
        answerBox.hidden = true;
        try {
          const { refs, payload } = buildAskContext(text);
          const reply = await ipc('ai:ask', payload);
          if (!panel.isConnected) return;
          status.textContent = '';
          showAskAnswer(answerBox, reply, refs);
          answerBox.hidden = false;
        } catch (error) {
          if (panel.isConnected) status.textContent = error.message;
        } finally {
          if (panel.isConnected) { input.readOnly = submit.disabled = false; input.focus(); }
        }
        return;
      }
      status.textContent = 'Đang tạo bản nháp…';
      try {
        const now = new Date();
        const draft = await ipc('ai:draft', { text, date: ymd(now), time: hhmm(now) });
        if (!panel.isConnected) return;
        if (draft.kind === 'question') {
          status.textContent = draft.question;
          return;
        }
        reviewAiDraft(draft);
      } catch (error) {
        if (panel.isConnected) status.textContent = error.message;
      } finally {
        if (panel.isConnected) {
          input.readOnly = submit.disabled = false;
          input.focus();
        }
      }
    };
  });
}

function mountAssistantMascot() {
  const button = $('#btnAiDraft');
  const main = $('#main');
  const prop = $('.assistant-prop', button);
  button.classList.toggle('motion-paused', !mascotMotion);
  mountMascotStates(button);
  updateOverdueCount = mountOverdueCount(button);
  const storageKey = 'taskncalendar.assistantPosition';
  const activities = ['hop', 'drink', 'umbrella', 'color', 'sing', 'nap', 'look', 'peek', 'wipe', 'plane', 'read', 'rocket', 'cloud', 'cat'];
  const greetingKey = 'taskncalendar.assistantGreeting';
  let greetedDay, celebrateUntil = 0;
  try { greetedDay = localStorage.getItem(greetingKey); }
  catch { /* Vẫn ghi nhớ lời chào trong phiên này. */ }
  const quietTime = 5000;
  let saved = null, drag = null, blockClick = false, nextActivity = Date.now() + quietTime;
  let lastActivity, activityTimer, targetCard, targetClass;
  const greetedStarts = new Map();
  // Việc quá hạn: mỗi thẻ ít nhất một giờ mới ghé lại, hai lần ghé cách nhau ít nhất hai phút.
  const visitedOverdue = new Map();
  let nextOverdueVisit = 0, pressedCount = false;

  try {
    const value = JSON.parse(localStorage.getItem(storageKey));
    if (Number.isFinite(value?.x) && Number.isFinite(value?.y)) saved = value;
  } catch { /* Vị trí vẫn dùng được trong phiên này nếu trình duyệt chặn bộ nhớ. */ }

  function bounds() {
    const rect = main.getBoundingClientRect();
    const margin = 12;
    return {
      left: rect.left + margin, top: rect.top + margin,
      width: Math.max(0, rect.width - button.offsetWidth - 2 * margin),
      height: Math.max(0, rect.height - button.offsetHeight - 2 * margin),
    };
  }

  function place(area, x, y) {
    const left = area.left + clamp(x - area.left, 0, area.width);
    const top = area.top + clamp(y - area.top, 0, area.height);
    button.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)';
    button.dataset.positioned = '';
    return { left, top };
  }

  function placeCurrent() {
    if (drag) return;
    const area = bounds();
    const defaultX = window.api.platform === 'web' && window.matchMedia('(max-width:1000px), (pointer:coarse)').matches ? 0 : 1;
    place(area, area.left + (saved?.x ?? defaultX) * area.width, area.top + (saved?.y ?? 1) * area.height);
  }

  function remember(area, { left, top }, persist = false) {
    saved = {
      x: area.width ? clamp((left - area.left) / area.width, 0, 1) : saved?.x ?? 0,
      y: area.height ? clamp((top - area.top) / area.height, 0, 1) : saved?.y ?? 1,
    };
    if (!persist) return;
    try { localStorage.setItem(storageKey, JSON.stringify(saved)); }
    catch { /* Vị trí vẫn được giữ trong phiên này. */ }
  }

  function hop() {
    const area = bounds(), rect = button.getBoundingClientRect();
    if (area.width < 40 || area.height < 40) return;
    const step = (value, start, size, max) => {
      const distance = Math.min(size * .22, max);
      const direction = value - start < distance ? 1 : start + size - value < distance ? -1 : Math.random() < .5 ? -1 : 1;
      return value + direction * distance;
    };
    const x = step(rect.left, area.left, area.width, 105), y = step(rect.top, area.top, area.height, 78);
    button.classList.add('moving');
    remember(area, place(area, x, y));
  }

  function visibleCards(cards) {
    const calendar = main.getBoundingClientRect();
    const hourGrid = $('#tgBody', main)?.getBoundingClientRect();
    const allDay = $('.allday', main)?.getBoundingClientRect();
    const scroll = $('.scroll', main)?.getBoundingClientRect();
    const visible = [];
    for (const card of cards) {
      if (card.closest('[inert]')) continue;
      const viewport = card.closest('.col') ? hourGrid : card.closest('.allday') ? allDay : scroll;
      const box = card.getBoundingClientRect();
      const left = Math.max(box.left, calendar.left), right = Math.min(box.right, calendar.right);
      const top = Math.max(box.top, viewport?.top ?? calendar.top);
      const bottom = Math.min(box.bottom, viewport?.bottom ?? calendar.bottom);
      if (left < right && top < bottom) visible.push({ card, left, right, top, bottom });
    }
    return visible;
  }

  function lookTarget() {
    const mascot = button.getBoundingClientRect();
    const x = mascot.left + mascot.width / 2, y = mascot.top + mascot.height / 2;
    let target = null, nearest = Infinity;
    for (const { left, right, top, bottom } of visibleCards($$('[data-ev], [data-task]', main))) {
      const dx = (left + right) / 2 - x, dy = (top + bottom) / 2 - y;
      const distance = Math.hypot(dx, dy);
      if (distance > 24 && distance < nearest) {
        target = { x: dx / distance, y: dy / distance };
        nearest = distance;
      }
    }
    return target;
  }

  function eyesToward(target) {
    button.style.setProperty('--look-x', (target.x * 3).toFixed(2) + 'px');
    button.style.setProperty('--look-y', (target.y * 2).toFixed(2) + 'px');
  }

  // Chạy tới cạnh thẻ đầu tiên (theo thứ tự) còn chỗ đứng, nhìn vào nó; trả về thẻ đó.
  function runToCard(candidates, order, activity, highlight) {
    const origin = button.getBoundingClientRect(), area = bounds();
    const w = origin.width, h = origin.height, gap = 6;
    for (const target of visibleCards(candidates).sort((a, b) => order(a.card) - order(b.card))) {
      const { card, left, right, top, bottom } = target;
      const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
      const nearX = clamp(centerX - w / 2, area.left, area.left + area.width);
      const nearY = clamp(centerY - h / 2, area.top, area.top + area.height);
      const positions = [[left - w - gap, nearY], [right + gap, nearY], [nearX, top - h - gap], [nearX, bottom + gap]]
        .filter(([x, y]) => x >= area.left && x <= area.left + area.width &&
          y >= area.top && y <= area.top + area.height);
      positions.sort(([ax, ay], [bx, by]) => Math.hypot(ax - origin.left, ay - origin.top) -
        Math.hypot(bx - origin.left, by - origin.top));
      if (!positions.length) continue;

      const [x, y] = positions[0];
      const dx = centerX - (x + w / 2), dy = centerY - (y + h / 2), distance = Math.hypot(dx, dy) || 1;
      button.dataset.activity = activity;
      button.classList.add('moving');
      remember(area, place(area, x, y));
      eyesToward({ x: dx / distance, y: dy / distance });
      targetCard = card;
      targetClass = highlight;
      card.classList.add(highlight);
      activityTimer = setTimeout(clearActivity, 3600);
      return card;
    }
    return null;
  }

  function runToUpcoming(now) {
    if (S.mode !== 'cal' || S.q) return false;
    const starts = (card) => Number(card.dataset.itemStart);
    const keyOf = (card) => card.dataset.ev ? 'event:' + card.dataset.ev : 'task:' + card.dataset.task;
    for (const [key, start] of greetedStarts) if (start <= now) greetedStarts.delete(key);
    const candidates = $$('[data-item-start]', main).filter((card) =>
      starts(card) > now && starts(card) <= now + 15 * MINUTE && greetedStarts.get(keyOf(card)) !== starts(card));
    const card = candidates.length && runToCard(candidates, starts, 'run', 'cala-upcoming-target');
    if (card) greetedStarts.set(keyOf(card), starts(card));
    return !!card;
  }

  function runToOverdue(now) {
    if (S.mode !== 'cal' || S.q || !calaOverdue || now < nextOverdueVisit) return false;
    const key = (card) => card.dataset.subReminder || card.dataset.task;
    const due = (card) => Number(card.dataset.subDueAt || card.dataset.taskDueAt);
    const candidates = $$('[data-task].task-overdue[data-task-due-at], [data-sub-reminder]', main)
      .filter((card) => due(card) <= now && now - (visitedOverdue.get(key(card)) || 0) >= 60 * MINUTE);
    const card = candidates.length && runToCard(candidates, due, 'overdue', 'cala-overdue-target');
    if (!card) return false;
    visitedOverdue.set(key(card), now);
    nextOverdueVisit = now + 2 * MINUTE;
    return true;
  }

  function clearActivity() {
    clearTimeout(activityTimer);
    targetCard?.classList.remove(targetClass);
    targetCard = undefined;
    delete button.dataset.activity;
    prop.textContent = '';
  }

  function animateActivity(activity) {
    clearActivity();
    button.dataset.activity = activity;
    activityTimer = setTimeout(clearActivity, 3400);
  }

  function greetDay(now) {
    if (S.mode !== 'cal' || S.q) return false;
    const day = ymd(new Date(now));
    if (day === greetedDay) return false;
    greetedDay = day;
    try { localStorage.setItem(greetingKey, day); }
    catch { /* Vẫn dùng ngày đã ghi nhớ trong phiên. */ }
    animateActivity('welcome');
    return true;
  }

  function playActivity() {
    const now = Date.now();
    if (!mascotMotion || !windowAwake || document.hidden ||
        drag || cancelGridDrag || button.matches(':hover,:focus-visible') || quickCreate || itemPreview ||
        $('#modalRoot').hasChildNodes() || $('#sidebar.drawer-open')) return;
    if (celebrateUntil > now) {
      celebrateUntil = 0;
      animateActivity('celebrate');
      nextActivity = now + 7000;
      return;
    }
    if (now < nextActivity) return;
    nextActivity = now + 7000 + Math.random() * 3000;
    if (runToUpcoming(now) || greetDay(now) || runToOverdue(now)) return;
    // Khi đang có huy hiệu thì bỏ các trò che hoặc nhuộm màu nó.
    let choices = activities.filter((activity) => activity !== lastActivity && !(button.dataset.badge && mascotHidesBadge.has(activity)));
    let activity = choices[Math.floor(Math.random() * choices.length)];
    const looksAtCard = (name) => name === 'look' || name === 'read';
    const target = looksAtCard(activity) ? lookTarget() : null;
    if (looksAtCard(activity) && !target) {
      choices = choices.filter((item) => !looksAtCard(item));
      activity = choices[Math.floor(Math.random() * choices.length)];
    }
    lastActivity = activity;
    if (activity === 'hop') return hop();

    if (activity === 'rocket') {
      const area = bounds(), rect = button.getBoundingClientRect();
      const dx = rect.left - area.left < area.width / 2 ? 1 : -1;
      const dy = rect.top - area.top < area.height / 2 ? 1 : -1;
      button.style.setProperty('--rocket-x', dx * Math.min(72, area.width / 2) + 'px');
      button.style.setProperty('--rocket-y', dy * Math.min(52, area.height / 2) + 'px');
      button.style.setProperty('--rocket-tilt', dx * 25 + 'deg');
    }
    animateActivity(activity);
    if (target) eyesToward(target);
    if (activity === 'peek' || activity === 'plane') {
      const area = bounds(), rect = button.getBoundingClientRect();
      const atLeft = rect.left < area.left + area.width / 2;
      button.style.setProperty('--peek-offset', atLeft ? '-10px' : '10px');
      button.style.setProperty('--plane-distance', atLeft ? '74px' : '-74px');
      button.style.setProperty('--plane-angle', atLeft ? '-13deg' : '167deg');
      if (activity === 'peek') {
        button.classList.add('moving');
        remember(area, place(area, atLeft ? area.left : area.left + area.width, rect.top));
      }
    }
    if (activity === 'color') {
      const hues = [105, 165, 220, 300];
      button.style.setProperty('--mascot-hue', hues[Math.floor(Math.random() * hues.length)] + 'deg');
    }
    prop.textContent = activity === 'sing' ? '♪ ♫' : activity === 'nap' ? 'z z Z' : '';
  }

  document.addEventListener('task-completed', () => {
    if (!mascotMotion || document.hidden) return;
    celebrateUntil = Date.now() + 10000;
    playActivity();
  });
  button.addEventListener('transitionend', (event) => {
    if (event.target === button && event.propertyName === 'transform') button.classList.remove('moving');
  });
  document.addEventListener('pointerdown', (event) => {
    nextActivity = Date.now() + quietTime;
    const landing = button.dataset.activity === 'rocket' && button.contains(event.target) ? button.getBoundingClientRect() : null;
    clearActivity();
    if (landing) {
      const area = bounds();
      remember(area, place(area, landing.left, landing.top));
    }
  }, true);
  setInterval(playActivity, 1000);

  button.onpointerdown = (event) => {
    if (event.button !== 0 || !event.isPrimary || drag) return;
    blockClick = false;
    pressedCount = !!event.target.closest('.cala-overdue-count');
    const { left, top } = button.getBoundingClientRect();
    button.classList.remove('moving');
    const area = bounds();
    const origin = place(area, left, top);
    remember(area, origin);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, origin, area, moved: false };
    button.setPointerCapture(event.pointerId);
  };
  document.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    button.classList.add('dragging');
    drag.point = place(drag.area, drag.origin.left + dx, drag.origin.top + dy);
  });
  function finish(event) {
    if (event.pointerId !== drag?.id) return;
    blockClick = drag.moved;
    if (drag.moved && event.type === 'pointerup') remember(drag.area, drag.point, true);
    drag = null;
    button.classList.remove('dragging');
    placeCurrent();
  }
  document.addEventListener('pointerup', finish);
  document.addEventListener('pointercancel', finish);
  button.onlostpointercapture = finish;
  button.onclick = (event) => {
    if (blockClick && event.detail > 0) { blockClick = false; return; }
    clearActivity();
    // Bấm trúng chấm số thì mở danh sách; bàn phím (detail = 0) luôn mở Cala.
    const toList = pressedCount && event.detail > 0;
    pressedCount = false;
    if (toList) openOverdueList();
    else openAiDraft();
  };

  const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  button.onkeydown = (event) => {
    const direction = directions[event.key];
    if (!direction || drag) return;
    event.preventDefault();
    event.stopPropagation();
    const area = bounds(), { left, top } = button.getBoundingClientRect();
    const step = event.shiftKey ? 60 : 16;
    button.classList.remove('moving');
    remember(area, place(area, left + direction[0] * step, top + direction[1] * step), true);
  };

  new ResizeObserver(placeCurrent).observe(main);
  window.addEventListener('resize', placeCurrent);
  placeCurrent();
}

mountAssistantMascot();
