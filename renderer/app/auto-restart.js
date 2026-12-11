// Máy Windows tự khởi động lại khi có bản mới (src/auto-restart.js): cho biết người dùng có đang làm dở không.
// Bản web dùng web/auto-update.js.
let lastInput = 0;
for (const type of ['pointerdown', 'pointermove', 'keydown', 'input', 'wheel']) {
  window.addEventListener(type, () => { lastInput = Date.now(); }, { capture: true, passive: true });
}

function restartState() {
  // Có gì đang mở hoặc đang gõ dở, khởi động lại sẽ mất.
  const open = document.querySelector('#modalRoot > *, dialog[open], #tlPop, #ctxMenu, #createMenu:not(.hidden), .project-dragging, .kb-extra[data-dirty]');
  // Con trỏ nằm trong ô trống thì không có gì để mất; từ đang tìm trong kho được giữ lại qua lần khởi động.
  const field = document.activeElement;
  const typing = field?.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, [contenteditable]:not([contenteditable=false])')
    && field.id !== 'kbQuery' && !!String(field.value ?? field.textContent).trim();
  const busy = !!(open || typing || document.querySelector('#quickTask')?.value ||
    cancelGridDrag || quickCreate || itemPreview || settingsPage || calaVoice || calaTraining || kbScanning);
  return { busy, idle: Date.now() - lastInput };
}

// Tự khởi động lại xong thì mở đúng màn hình đang đứng.
const RESTART_VIEW = 'taskncalendar.restartView';
function saveView() {
  localStorage.setItem(RESTART_VIEW, JSON.stringify({ at: Date.now(), mode: S.mode, studioId: studio.id, studioTab: studio.tab, query: kb.query, shelf: kb.shelf, sub: kb.sub, type: kb.type }));
}
function restoreView() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(RESTART_VIEW)); } catch { /* bỏ qua bản ghi hỏng */ }
  localStorage.removeItem(RESTART_VIEW);
  if (!saved || Date.now() - saved.at > 60000) return;
  Object.assign(kb, { query: saved.query || '', shelf: saved.shelf || '', sub: saved.sub || '', type: saved.type || '' });
  if (saved.mode === 'apps') {
    studio.id = saved.studioId || null;
    if (Object.hasOwn(studioTabs, saved.studioTab)) studio.tab = saved.studioTab;
  }
  S.mode = saved.mode;
  render();
  if (S.mode === 'kb' && kb.query.trim()) void kbSearch();
}

function announceRestart() {
  toast('Đã có bản mới. Ứng dụng sẽ tự khởi động lại khi bạn ngừng thao tác.');
}
