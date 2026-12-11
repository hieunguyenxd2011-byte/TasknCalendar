// Ô tìm kiếm và phím tắt.
'use strict';

const searchPanel = $('#topSearchPanel'), searchButton = $('#btnSearch'), search = $('#search');
let searchTimer;
function showSearch() {
  if (S.mode === 'apps') return $('.studio-filters input')?.focus();
  searchPanel.hidden = false;
  searchButton.setAttribute('aria-expanded', 'true');
  search.focus();
}
function closeSearch(restoreFocus) {
  searchPanel.hidden = true;
  searchButton.setAttribute('aria-expanded', 'false');
  search.value = '';
  const hadQuery = !!S.q;
  S.q = '';
  endSearch();
  if (hadQuery) render();
  if (restoreFocus) searchButton.focus({ preventScroll: true });
}
searchButton.onclick = () => searchPanel.hidden ? showSearch() : closeSearch(true);
function endSearch() { clearTimeout(searchTimer); ++foundSequence; foundPending = false; S.found = null; }
search.oninput = () => {
  S.q = search.value.trim();
  if (!S.q) endSearch();
  else if (!S.found && !foundPending) { clearTimeout(searchTimer); searchTimer = setTimeout(loadFound, 400); }
  render();
};
document.addEventListener('pointerdown', (e) => {
  if (!searchPanel.hidden && !S.q && !e.target.closest('.top-search')) closeSearch(false);
});
document.addEventListener('keydown', (e) => {
  if (settingsPage && e.key !== 'Escape') return;
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    if (!$('#modalRoot').firstChild) { e.preventDefault(); if (S.mode === 'kb') $('#kbQuery')?.select(); else showSearch(); }
    return;
  }
  // Ctrl+Z trong ô nhập vẫn là hoàn tác chữ của trình duyệt.
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
    if (e.repeat || cancelGridDrag || itemPreview || quickCreate || $('#modalRoot').firstChild ||
      e.target.closest?.('input:not([type=checkbox],[type=radio]),textarea,select,[contenteditable]:not([contenteditable=false])')) return;
    e.preventDefault();
    return void undoLast();
  }
  if (e.key === 'F5') { e.preventDefault(); return syncAll(); }
  if (e.key === 'Escape') {
    if (cancelGridDrag) return cancelGridDrag();
    closeCtx();
    if (itemPreview) return itemPreview.dispose(true);
    if ($('#modalRoot').firstChild) return closeModal();
    if (!launcher.hidden) return closeLauncher(true);
    if (!searchPanel.hidden) closeSearch(true);
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    const { ev, task } = e.target.closest('[data-task-open]')?.closest('[data-task]')?.dataset || e.target.dataset || {};
    if (ev) {
      const event = findEvent(ev);
      if (event) { e.preventDefault(); return openEventPreview(event, e.target); }
    }
    if (task) {
      const item = findTask(task);
      if (item) { e.preventDefault(); return openTaskPreview(item, e.target.closest('[data-task]')); }
    }
  }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || $('#modalRoot').firstChild) return;
  const k = e.key.toLowerCase();
  if (k === '?') return openHelp();
  if (S.settings.keyboardShortcuts === false) return;
  const view = { d: 'day', w: 'week', m: 'month', a: 'agenda', x: '7day', y: 'year', 1: 'day', 2: 'week', 3: 'month', 4: '7day', 5: 'agenda', 6: 'year' }[k];
  if (view) chooseView(view);
  else if (k === 's') openSettings();
  else if (k === 'r') syncAll();
  else if (k === '/') { e.preventDefault(); showSearch(); }
  else if (k === 'c') openEvent(null);
  else if (k === 't') goto(new Date()); else if (k === 'arrowleft') shift(-1); else if (k === 'arrowright') shift(1); else if (k === 'n') openEvent(null);
});
