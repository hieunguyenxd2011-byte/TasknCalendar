'use strict';

// Cala và công việc quá hạn: chấm số trên linh vật, danh sách để nhảy tới việc.
// Việc linh vật chạy tới đứng cạnh thẻ nằm ở ai-draft.js, cùng chỗ với các hoạt động khác.
const calaOverdueKey = 'taskncalendar.assistantOverdue';
function calaOverdueEnabled() {
  try { return localStorage.getItem(calaOverdueKey) !== 'off'; }
  catch { return true; }
}
let calaOverdue = calaOverdueEnabled();

// Cùng mốc quá hạn với viền đỏ trên thẻ (data.js): hết thời lượng, hoặc hết ngày nếu không ghi giờ.
// Tính trên mọi việc đã nạp, kể cả việc nằm ngoài khoảng đang xem.
function overdueTasks(now = Date.now()) {
  const hidden = new Set(S.settings.hiddenCals);
  const found = [];
  for (const items of [S.local.tasks, S.rTasks]) {
    for (const task of items) {
      if (task.done || !task.due || task.project?.archived || hidden.has(task.calendarKey)) continue;
      const day = parseYmd(task.due);
      const timed = /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(task.time);
      const end = timed ? +taskDate(task.due, task.time) + taskDuration(task) * MINUTE : +addDays(day, 1);
      if (end <= now) found.push({ task, key: taskKey(task), day, end });
    }
  }
  const boards = new Map(S.local.taskLists.filter((list) => list.project && !list.project.archived).map((list) => [list.id, list]));
  for (const task of S.local.tasks) {
    const list = boards.get(task.listId);
    if (!list || task.project?.archived || hidden.has(task.calendarKey)) continue;
    const key = taskKey(task);
    for (const group of ProjectStats.checklists(task)) group.items.forEach((item, index) => {
      if (!item?.text || item.done) return;
      const due = ProjectStats.checklistDue(item);
      if (due && due.end <= now) {
        found.push({ task, key, ref: ProjectStats.checklistRef(group, item, index), item,
          day: parseYmd(due.day), end: due.end, timed: due.timed, list });
      }
    });
  }

  return found.sort((a, b) => a.end - b.end); // lâu nhất trước
}

function lateText(end, now = Date.now()) {
  const minutes = Math.max(1, Math.floor((now - end) / MINUTE));
  if (minutes < 60) return `Quá hạn ${minutes} phút`;
  if (minutes < 1440) return `Quá hạn ${Math.floor(minutes / 60)} giờ`;
  return `Quá hạn ${Math.floor(minutes / 1440)} ngày`;
}

// Chuyển lịch tới ngày của việc rồi làm thẻ nổi lên một lúc.
function showOverdueTask({ key, day, ref }) {
  closeModal();
  if (ref) {
    const current = findTask(key), project = current && listOf(current);
    if (project?.project) openProjectCard(current, project, ref);
    return;
  }
  goto(day, ['day', 'week', '7day'].includes(S.view) ? undefined : 'day');
  // Chờ lưới giờ đặt xong vị trí cuộn ban đầu rồi mới cuộn tới thẻ.
  setTimeout(() => {
    const card = $$('#main [data-task]').find((entry) => entry.dataset.task === key);
    if (!card) return;
    card.scrollIntoView({ block: 'center', inline: 'nearest' });
    card.classList.add('cala-found');
    setTimeout(() => card.classList.remove('cala-found'), 3000);
  }, 150);
}

function openOverdueList() {
  const now = Date.now(), found = overdueTasks(now);
  const row = ({ task, end, day, item, timed, list }, index) => {
    const time = item ? (timed ? fmtTime(new Date(end)) : '') : task.time;
    const when = `${day.getDate()}/${day.getMonth() + 1}${time ? ' ' + time : ''}`;
    const title = item ? item.text : calTitle(task);
    const context = item ? ['Việc cha ' + task.title, list.name] : [listOf(task)?.name];
    return `<button type="button" class="overdue-item" data-overdue="${index}"><span>${esc(title)}</span><small>${esc([lateText(end, now), 'hạn ' + when, ...context].filter(Boolean).join(' · '))}</small></button>`;
  };
  modal(`<h2>Việc quá hạn (${found.length})</h2>
    <div class="overdue-list">${found.map(row).join('') || '<p class="note">Không có việc nào quá hạn.</p>'}</div>
    <div class="actions"><button type="button" class="btn ghost" id="overdue_close">Đóng</button></div>`, (panel) => {
    $('#overdue_close', panel).onclick = closeModal;
    for (const button of $$('[data-overdue]', panel)) button.onclick = () => showOverdueTask(found[+button.dataset.overdue]);
    $('[data-overdue], #overdue_close', panel)?.focus();
  });
}

// Chấm đỏ có số ở góc linh vật.
function mountOverdueCount(button) {
  const badge = document.createElement('span');
  badge.className = 'cala-overdue-count';
  badge.setAttribute('aria-hidden', 'true');
  badge.title = 'Xem việc quá hạn';
  button.append(badge);
  function update() {
    const count = calaOverdue ? overdueTasks().length : 0;
    const text = count > 99 ? '99+' : String(count);
    badge.hidden = !count;
    if (badge.textContent !== text) badge.textContent = text;
    button.setAttribute('aria-label', 'Mở trợ lý Cala' + (count ? `, ${count} việc quá hạn` : ''));
  }
  update();
  setInterval(() => { if (windowAwake) update(); }, 2000);
  document.addEventListener('window-awake', update);
  return update;
}

let updateOverdueCount = () => {};

// Phần trong hộp Cala: bật/tắt và lối mở danh sách bằng bàn phím.
const overdueOption = () => {
  const count = overdueTasks().length;
  return `<label class="ai-draft-motion"><input id="cala_overdue" type="checkbox" ${calaOverdue ? 'checked' : ''}> Cala nhắc việc quá hạn</label>
      ${count ? `<button type="button" class="btn ghost cala-wake-train" id="cala_overdue_list">Việc quá hạn (${count})</button>` : ''}`;
};

function mountOverdueOption(panel) {
  $('#cala_overdue', panel).onchange = (event) => {
    calaOverdue = event.target.checked;
    try { localStorage.setItem(calaOverdueKey, calaOverdue ? 'on' : 'off'); }
    catch { /* Vẫn áp dụng trong phiên này. */ }
    updateOverdueCount();
  };
  const list = $('#cala_overdue_list', panel);
  if (list) list.onclick = openOverdueList;
}
