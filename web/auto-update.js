// Bản web tự chuyển sang bản mới: tải xong thì chờ lúc không làm dở rồi mới tải lại trang.
/* global cancelGridDrag, quickCreate, itemPreview, settingsPage, calaVoice, calaTraining */
const QUIET_MS = 20000; // đã chạm vào ứng dụng thì chờ ngừng tay chừng này
const TICK_MS = 2000;
const CHECK_MS = 30 * 60 * 1000; // iPad để mở lâu không tự hỏi máy chủ có bản mới
const OPEN_BOXES = '#modalRoot > *, dialog[open], #tlPop, #ctxMenu, #createMenu:not(.hidden), .project-dragging';
const FIELD = 'input:not([type=checkbox]):not([type=radio]):not([type=button]), textarea, select, [contenteditable]:not([contenteditable=false])';

// Có gì đang mở hoặc đang gõ dở, tải lại sẽ mất.
function pageBusy() {
  if (document.querySelector(OPEN_BOXES) || document.activeElement?.matches?.(FIELD)) return true;
  if (document.querySelector('#quickTask')?.value) return true;
  // Biến của giao diện (renderer/app); typeof để không lỗi nếu chưa nạp.
  return !!((typeof cancelGridDrag !== 'undefined' && cancelGridDrag) || (typeof quickCreate !== 'undefined' && quickCreate) ||
    (typeof itemPreview !== 'undefined' && itemPreview) || (typeof settingsPage !== 'undefined' && settingsPage) ||
    (typeof calaVoice !== 'undefined' && calaVoice) || (typeof calaTraining !== 'undefined' && calaTraining));
}

function autoUpdate(registration, { notify, busy = pageBusy, serviceWorker = navigator.serviceWorker, page = document,
  target = window, reload = () => location.reload(), now = Date.now, every = setInterval } = {}) {
  let touched = 0; // 0: chưa chạm gì từ lúc mở hoặc quay lại ứng dụng
  let controlled = !!serviceWorker.controller; // lần cài đầu tiên không cần tải lại
  let replaced = false;
  let reloading = false;

  const quiet = () => !busy() && (page.visibilityState === 'hidden' || !touched || now() - touched >= QUIET_MS);
  function apply() {
    if (reloading || !controlled || !quiet()) return;
    if (replaced) { reloading = true; reload(); }
    else registration.waiting?.postMessage('skip-waiting');
  }
  const check = () => { registration.update?.()?.catch?.(() => {}); };

  for (const type of ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']) {
    target.addEventListener(type, () => { touched = now(); }, { capture: true, passive: true });
  }
  serviceWorker.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return; }
    replaced = true;
    apply();
  });
  registration.addEventListener('updatefound', () => {
    const next = registration.installing;
    next?.addEventListener('statechange', () => {
      if (next.state !== 'installed' || !serviceWorker.controller) return;
      notify?.('Đã tải bản mới. Ứng dụng sẽ tự tải lại khi bạn ngừng thao tác.');
      // Chờ một nhịp để kịp đọc thông báo.
      every === setInterval ? setTimeout(apply, TICK_MS) : apply();
    });
  });
  page.addEventListener('visibilitychange', () => {
    if (page.visibilityState === 'visible') { touched = 0; check(); }
    apply();
  });
  every(apply, TICK_MS);
  every(() => { if (page.visibilityState === 'visible') check(); }, CHECK_MS);
}

module.exports = { autoUpdate, pageBusy, QUIET_MS };
