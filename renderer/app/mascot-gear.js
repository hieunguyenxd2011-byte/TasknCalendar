'use strict';

// Trang phục của linh vật Cala. Trên đầu theo chế độ đang mở (khoen lịch, mũ bảo hộ khi ở Dự án),
// góc dưới là huy hiệu: đồng hồ khi sắp đến giờ, dấu tích khi vừa làm xong một việc.
const mascotGear = `${mascotSkin}<svg class="mascot-gear" viewBox="0 0 39 36" aria-hidden="true">
  <g class="gear-cal"><path d="M4 10C7.5 3.5 13 0 19.5 0S31.5 3.5 35 10Z" fill="#4f8cff"/>
    <g fill="#cbd5e1" stroke="#64748b" stroke-width=".6"><rect x="12.4" y="-4" width="3.4" height="8" rx="1.7"/><rect x="23.2" y="-4" width="3.4" height="8" rx="1.7"/></g></g>
  <g class="gear-hat"><path d="M7.5 10C7.5 1 12.5-5 19.5-5S31.5 1 31.5 10Z" fill="#fbbf24"/><rect x="17" y="-5.8" width="5" height="13" rx="1.8" fill="#f59e0b"/>
    <rect x="3.5" y="8" width="32" height="3.6" rx="1.8" fill="#fbbf24" stroke="#d97706" stroke-width=".6"/></g>
  <g class="gear-soon"><circle cx="32" cy="28" r="8" fill="#4f8cff" stroke="#fff" stroke-width="1.3"/><path d="M32 23.5V28l3.5 2.2" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></g>
  <g class="gear-done"><circle cx="32" cy="28" r="8" fill="#22a85a" stroke="#fff" stroke-width="1.3"/><path d="M28.3 28.2l2.6 2.9 5.1-5.6" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;

const MASCOT_SOON_MS = 15 * 60000;
const MASCOT_DONE_MS = 5000;
// Cốc nước nằm đúng chỗ huy hiệu; đổi màu thì nhuộm luôn cả huy hiệu.
const mascotHidesBadge = new Set(['drink', 'color']);

// Có sự kiện hoặc công việc có giờ bắt đầu trong 15 phút tới không.
function mascotHasSoon(now) {
  const from = new Date(now), to = new Date(now + MASCOT_SOON_MS + 1);
  const near = (start) => start > now && start <= now + MASCOT_SOON_MS;
  const event = events(from, to, { remote: S.soon || S.rEvents, query: '', holidays: false })
    .some((entry) => !entry.allDay && !entry.declined && near(+entry._s));
  if (event) return true;
  const hidden = new Set(S.settings.hiddenCals);
  return [...S.local.tasks, ...S.rTasks].some((task) => !task.done && !task.project?.archived &&
    !hidden.has(task.calendarKey) && task.due && task.time && near(+taskDate(task.due, task.time)));
}

function mountMascotStates(button) {
  $('.assistant-mascot', button).innerHTML = mascotGear;
  const seen = new Map();
  let doneUntil = 0, soon = false, checkSoonAt = 0;

  // Chỉ tính là "vừa xong" khi một việc đã thấy là chưa xong chuyển sang xong, không tính lúc mới tải dữ liệu.
  function justFinished() {
    let finished = false;
    for (const items of [S.local.tasks, S.rTasks]) {
      for (const task of items) {
        const key = taskKey(task), done = !!task.done;
        if (done && seen.get(key) === false) finished = true;
        seen.set(key, done);
      }
    }
    return finished;
  }

  function update() {
    const now = Date.now();
    if (justFinished()) doneUntil = now + MASCOT_DONE_MS;
    if (now >= checkSoonAt) {
      checkSoonAt = now + 10000;
      soon = mascotHasSoon(now);
    }
    button.dataset.mode = S.mode === 'projects' ? 'project' : 'cal';
    const badge = now < doneUntil ? 'done' : soon ? 'soon' : '';
    if (badge && mascotHidesBadge.has(button.dataset.activity)) delete button.dataset.activity;
    if (badge) button.dataset.badge = badge;
    else delete button.dataset.badge;
  }

  update();
  setInterval(() => { if (windowAwake) update(); }, 500);
  // Việc xong trong lúc cửa sổ ẩn không ăn mừng muộn khi mở lại.
  document.addEventListener('window-awake', () => { justFinished(); checkSoonAt = 0; update(); });
}
