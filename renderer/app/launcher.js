// Ứng dụng mở nhanh.
'use strict';

const shortcutPresets = [
  { name: 'Gmail', url: 'https://mail.google.com/', icon: 'gmail.ico' },
  { name: 'Drive', url: 'https://drive.google.com/', icon: 'drive.png' },
  { name: 'Meet', url: 'https://meet.google.com/', icon: 'meet.png' },
  { name: 'Tài liệu', url: 'https://docs.google.com/document/', icon: 'docs.ico' },
  { name: 'Bảng tính', url: 'https://docs.google.com/spreadsheets/', icon: 'sheets.ico' },
  { name: 'Trang trình bày', url: 'https://docs.google.com/presentation/', icon: 'slides.ico' },
  { name: 'Gemini', url: 'https://gemini.google.com/', icon: 'gemini.png' },
  { name: 'ChatGPT', url: 'https://chatgpt.com/', icon: 'chatgpt.png' },
  { name: 'Claude', url: 'https://claude.ai/', icon: 'claude.ico' },
  { name: 'Google Calendar', url: 'https://calendar.google.com/', icon: 'calendar.ico' },
  { name: 'Maps', url: 'https://www.google.com/maps', icon: 'maps.png' },
];
const launcher = $('#appLauncher'), launcherButton = $('#btnLauncher'), launcherGrid = $('#launcherGrid');
const webIconRequests = new Map();
const presetUrls = new Set(shortcutPresets.map(({ url }) => url));
let desktopApps = [];

function shortcutUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
function customShortcuts() {
  return (Array.isArray(S.settings.appShortcuts) ? S.settings.appShortcuts : []).flatMap((item) => {
    const name = typeof item?.name === 'string' ? item.name.trim() : '';
    const url = shortcutUrl(item?.url);
    return name && url ? [{ name, url }] : [];
  });
}
const shortcutKey = (kind, identity) => kind + '|' + identity;
const removedPresets = () => Array.isArray(S.settings.appShortcutHidden) ? S.settings.appShortcutHidden : [];
function orderedShortcuts() {
  const entries = [
    ...shortcutPresets.map((item) => ({ ...item, kind: 'preset', key: shortcutKey('preset', item.url), icon: 'launcher-icons/' + item.icon })),
    ...customShortcuts().filter(({ url }) => !presetUrls.has(url)).map((item) => ({ ...item, kind: 'web', key: shortcutKey('web', item.url) })),
    ...desktopApps.map((item) => ({ ...item, kind: 'desktop', key: shortcutKey('desktop', item.id) })),
  ];
  const order = Array.isArray(S.settings.appShortcutOrder) ? S.settings.appShortcutOrder : [];
  const byKey = new Map(entries.map((item) => [item.key, item]));
  const sorted = [];
  for (const key of order) {
    if (!byKey.has(key)) continue;
    sorted.push(byKey.get(key));
    byKey.delete(key);
  }
  sorted.push(...byKey.values());
  return sorted;
}
const isRemovedShortcut = (item) => item.kind === 'preset' && removedPresets().includes(item.key);
function launcherBadge(icon) {
  return icon ? `<img class="launcher-app-icon" src="${esc(icon)}" alt="" width="32" height="32">`
    : '<span class="launcher-glyph" aria-hidden="true">↗</span>';
}
function loadWebIcon(link) {
  const url = link.href;
  let entry = webIconRequests.get(url);
  if (!entry || entry.retryAfter < Date.now()) {
    entry = { retryAfter: Infinity };
    entry.result = ipc('shortcut:icon', url).catch(() => null).then((icon) => {
      if (!icon) entry.retryAfter = Date.now() + 15 * MINUTE;
      return icon;
    });
    webIconRequests.set(url, entry);
  }
  void entry.result.then((icon) => {
    if (!icon || !link.isConnected) return;
    const image = document.createElement('img');
    image.className = 'launcher-app-icon';
    image.width = image.height = 32;
    image.alt = '';
    image.onload = () => $('.launcher-glyph', link)?.replaceWith(image);
    image.src = icon;
  });
}
const visibleShortcuts = () => orderedShortcuts().filter((item) => !isRemovedShortcut(item));
function shortcutTile({ id, name, url, icon, kind }) {
  const content = `${launcherBadge(icon)}<span class="launcher-name">${esc(name)}</span>`;
  return kind === 'desktop'
    ? `<button type="button" data-launch-app="${esc(id)}" title="${esc(name)}">${content}</button>`
    : `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(name)}"${kind === 'web' ? ' data-web-icon' : ''}>${content}</a>`;
}
function fillShortcuts(box, html) {
  box.innerHTML = html;
  for (const link of $$('[data-web-icon]', box)) loadWebIcon(link);
}
function drawLauncher() {
  fillShortcuts(launcherGrid, visibleShortcuts().map(shortcutTile).join(''));
}
function openDesktopShortcut(id) {
  void ipc('shortcut:desktop:open', id).catch((error) => toast(error.message, true));
}

// Cột ứng dụng bên phải màn hình lịch: cùng danh sách với Mở nhanh.
const appRail = $('#appRail'), appRailList = $('#appRailList'), appRailToggle = $('#btnAppRail');
const appRailKey = 'taskncalendar.appRail';
let appRailHtml;
function drawAppRail() {
  if (document.documentElement?.classList.contains('web')) return; // chỉ bản Windows có cột này
  const items = visibleShortcuts();
  const html = [['Web', items.filter((item) => item.kind !== 'desktop')], ['Máy tính', items.filter((item) => item.kind === 'desktop')]]
    .filter(([, group]) => group.length)
    .map(([title, group]) => `<h3>${title}</h3><div class="launcher-grid">${group.map(shortcutTile).join('')}</div>`).join('');
  // Vẽ lại mỗi lần render() sẽ làm biểu tượng nhấp nháy.
  if (html === appRailHtml) return;
  appRailHtml = html;
  fillShortcuts(appRailList, html);
}
function showAppRail(open) {
  appRail.classList.toggle('collapsed', !open);
  const label = open ? 'Thu gọn cột ứng dụng' : 'Mở cột ứng dụng';
  appRailToggle.textContent = open ? '›' : '‹';
  appRailToggle.title = label;
  appRailToggle.setAttribute('aria-label', label);
  appRailToggle.setAttribute('aria-expanded', String(open));
}
let appRailOpen = true;
try { appRailOpen = localStorage.getItem(appRailKey) !== 'off'; } catch { /* mặc định mở */ }
showAppRail(appRailOpen);
appRailToggle.onclick = () => {
  appRailOpen = !appRailOpen;
  showAppRail(appRailOpen);
  try { localStorage.setItem(appRailKey, appRailOpen ? 'on' : 'off'); } catch { /* chỉ nhớ trong phiên */ }
};
appRailList.onclick = (event) => {
  const desktop = event.target.closest('[data-launch-app]');
  if (desktop) openDesktopShortcut(desktop.dataset.launchApp);
};
$('#btnAppRailManage').onclick = () => manageShortcuts();

const desktopListReady = ipc('shortcut:desktop:list').then((items) => {
  desktopApps = items;
  if (!launcher.hidden) drawLauncher();
  if (appRailHtml !== undefined) drawAppRail();
}).catch(() => {});
function closeLauncher(restoreFocus = false) {
  launcher.hidden = true;
  launcherButton.setAttribute('aria-expanded', 'false');
  if (restoreFocus) launcherButton.focus({ preventScroll: true });
}
launcherButton.onclick = () => {
  if (!launcher.hidden) return closeLauncher(true);
  drawLauncher();
  launcher.hidden = false;
  launcherButton.setAttribute('aria-expanded', 'true');
  $('a,button', launcherGrid)?.focus({ preventScroll: true });
};
launcherGrid.onclick = (event) => {
  const desktop = event.target.closest('[data-launch-app]');
  if (desktop) {
    closeLauncher(true);
    openDesktopShortcut(desktop.dataset.launchApp);
    return;
  }
  if (event.target.closest('a')) closeLauncher(true);
};
$('#btnManageShortcuts').onclick = () => {
  closeLauncher(true);
  manageShortcuts();
};
document.addEventListener('pointerdown', (event) => {
  if (!launcher.hidden && !event.target.closest('.top-launcher')) closeLauncher();
});
launcher.closest('.top-launcher').addEventListener('focusout', (event) => {
  if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closeLauncher();
});

function manageShortcuts() {
  modal(`<h2>Quản lý Mở nhanh</h2>
    <p class="note">Kéo tay nắm ở đầu dòng để đổi thứ tự. Bấm × để gỡ liên kết khỏi menu.</p>
    <div class="shortcut-list" aria-label="Thứ tự liên kết"></div>
    <details class="shortcut-removed" hidden><summary>Liên kết có sẵn đã gỡ</summary><div></div></details>
    <details class="shortcut-add">
      <summary>Thêm liên kết website</summary>
      <form class="shortcut-editor">
        <div><label for="shortcut_name">Tên hiển thị</label><input id="shortcut_name" maxlength="60" required></div>
        <div><label for="shortcut_url">Địa chỉ HTTPS</label><input id="shortcut_url" type="url" maxlength="2048" required placeholder="https://"></div>
        <p class="shortcut-error" role="alert" hidden></p>
        <div class="actions"><button type="submit" class="btn" id="shortcut_submit">Thêm liên kết</button></div>
      </form>
    </details>
    <div class="actions shortcut-manager-actions">
      <button type="button" class="btn ghost" id="shortcut_add_app">Chọn ứng dụng…</button>
      <button type="button" class="btn ghost" id="shortcut_close">Đóng</button>
    </div>`, (m) => {
    const form = $('.shortcut-editor', m), list = $('.shortcut-list', m), report = $('.shortcut-error', m);
    const removed = $('.shortcut-removed', m), add = $('.shortcut-add', m);
    const nameField = $('#shortcut_name', m), urlField = $('#shortcut_url', m), submit = $('#shortcut_submit', m);
    const addApp = $('#shortcut_add_app', m);
    let editingUrl = null, draggedKey = null, busy = false;
    const showError = (message = '') => { report.textContent = message; report.hidden = !message; };

    function drawList(focusKey) {
      drawAppRail();
      const order = orderedShortcuts();
      const visible = order.filter((item) => !isRemovedShortcut(item));
      const hidden = order.filter(isRemovedShortcut);
      list.innerHTML = visible.map(({ key, name, url, kind, file, icon }) => `<div class="shortcut-entry" data-shortcut-key="${esc(key)}">
        <button type="button" draggable="true" class="shortcut-grip icon-btn sm" title="Kéo để sắp xếp hoặc dùng Ctrl + ↑ / ↓" aria-label="Sắp xếp ${esc(name)}" aria-keyshortcuts="Control+ArrowUp Control+ArrowDown">⠿</button>
        ${launcherBadge(icon)}
        <div class="shortcut-summary"><strong>${esc(name)}</strong><small>${esc(file || new URL(url).hostname)}</small></div>
        ${kind === 'web' ? `<button type="button" class="icon-btn sm" data-shortcut-action="edit" title="Sửa liên kết" aria-label="Sửa ${esc(name)}">✎</button>` : ''}
        <button type="button" class="icon-btn sm" data-shortcut-action="remove" title="Gỡ liên kết" aria-label="Gỡ liên kết ${esc(name)}">×</button>
      </div>`).join('');
      removed.hidden = hidden.length === 0;
      $('div', removed).innerHTML = hidden.map(({ key, name }) => `<div class="shortcut-entry" data-shortcut-key="${esc(key)}">
        <div class="shortcut-summary"><strong>${esc(name)}</strong></div>
        <button type="button" class="icon-btn sm" data-shortcut-action="restore" title="Khôi phục liên kết" aria-label="Khôi phục ${esc(name)}">↺</button>
      </div>`).join('');
      if (focusKey) $$('.shortcut-entry', list).find((row) => row.dataset.shortcutKey === focusKey)?.querySelector('.shortcut-grip').focus();
    }
    async function saveSettings(patch) {
      const saved = await ipc('settings:save', patch);
      for (const key of Object.keys(patch)) S.settings[key] = saved[key];
    }
    async function runChange(change, focusKey) {
      if (busy) return;
      busy = submit.disabled = addApp.disabled = true;
      try {
        await change();
        if (m.isConnected) drawList(focusKey);
      } catch (error) { toast(error.message, true); }
      finally { busy = submit.disabled = addApp.disabled = false; }
    }
    function resetForm() {
      editingUrl = null;
      form.reset();
      submit.textContent = 'Thêm liên kết';
      showError();
    }

    function move(key, target, after) {
      if (!key || !target || key === target) return;
      const order = orderedShortcuts().map((item) => item.key).filter((item) => item !== key);
      const index = order.indexOf(target);
      if (index === -1) return;
      order.splice(index + Number(after), 0, key);
      void runChange(() => saveSettings({ appShortcutOrder: order }), key);
    }
    function clearDrop() {
      for (const row of $$('.drop-before,.drop-after', list)) row.classList.remove('drop-before', 'drop-after');
    }
    function endDrag() {
      draggedKey = null;
      $('.shortcut-dragging', list)?.classList.remove('shortcut-dragging');
      clearDrop();
    }
    const afterMiddle = (event, row) => {
      const rect = row.getBoundingClientRect();
      return event.clientY >= rect.top + rect.height / 2;
    };
    list.ondragstart = (event) => {
      const grip = event.target.closest('.shortcut-grip');
      if (busy || !grip) { event.preventDefault(); return; }
      const row = grip.closest('[data-shortcut-key]');
      draggedKey = row.dataset.shortcutKey;
      event.dataTransfer.setData('text/plain', 'shortcut');
      event.dataTransfer.effectAllowed = 'move';
      row.classList.add('shortcut-dragging');
    };
    list.ondragover = (event) => {
      if (!draggedKey) return;
      const row = event.target.closest('[data-shortcut-key]');
      clearDrop();
      if (!row || row.dataset.shortcutKey === draggedKey) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      row.classList.add(afterMiddle(event, row) ? 'drop-after' : 'drop-before');
    };
    list.ondragleave = (event) => { if (!list.contains(event.relatedTarget)) clearDrop(); };
    list.ondrop = (event) => {
      if (!draggedKey) return;
      event.preventDefault();
      const row = event.target.closest('[data-shortcut-key]');
      if (row) move(draggedKey, row.dataset.shortcutKey, afterMiddle(event, row));
      endDrag();
    };
    list.ondragend = endDrag;
    list.onkeydown = (event) => {
      const grip = event.target.closest('.shortcut-grip');
      if (!grip || !event.ctrlKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const row = grip.closest('[data-shortcut-key]');
      const down = event.key === 'ArrowDown';
      const target = down ? row.nextElementSibling : row.previousElementSibling;
      if (target) move(row.dataset.shortcutKey, target.dataset.shortcutKey, down);
    };

    form.onsubmit = (event) => {
      event.preventDefault();
      if (busy) return;
      const name = nameField.value.trim(), url = shortcutUrl(urlField.value);
      if (!name || !url) { showError('Hãy nhập tên và địa chỉ HTTPS hợp lệ.'); return; }
      const entries = customShortcuts();
      if (presetUrls.has(url) || entries.some((entry) => entry.url === url && entry.url !== editingUrl)) {
        showError('Liên kết này đã có trong menu.'); return;
      }
      const next = editingUrl ? entries.map((entry) => entry.url === editingUrl ? { name, url } : entry) : [...entries, { name, url }];
      const patch = { appShortcuts: next };
      if (editingUrl && editingUrl !== url) {
        patch.appShortcutOrder = orderedShortcuts().map(({ key }) => key === shortcutKey('web', editingUrl) ? shortcutKey('web', url) : key);
      }
      void runChange(async () => {
        await saveSettings(patch);
        resetForm();
        nameField.focus();
      });
    };
    m.onclick = (event) => {
      const control = event.target.closest('[data-shortcut-action]');
      if (!control || busy) return;
      const key = control.closest('[data-shortcut-key]').dataset.shortcutKey;
      const item = orderedShortcuts().find((entry) => entry.key === key);
      if (!item) return;
      if (control.dataset.shortcutAction === 'edit') {
        editingUrl = item.url;
        nameField.value = item.name;
        urlField.value = item.url;
        submit.textContent = 'Lưu liên kết';
        add.open = true;
        showError();
        nameField.focus();
        return;
      }
      void runChange(async () => {
        if (control.dataset.shortcutAction === 'restore') {
          await saveSettings({ appShortcutHidden: removedPresets().filter((entry) => entry !== key) });
        } else if (item.kind === 'preset') {
          await saveSettings({ appShortcutHidden: [...removedPresets(), key] });
        } else if (item.kind === 'desktop') {
          desktopApps = await ipc('shortcut:desktop:remove', item.id);
        } else {
          await saveSettings({
            appShortcuts: customShortcuts().filter(({ url }) => url !== item.url),
            appShortcutOrder: orderedShortcuts().map((entry) => entry.key).filter((entry) => entry !== key),
          });
          if (editingUrl === item.url) resetForm();
        }
      });
    };
    addApp.onclick = () => runChange(async () => { desktopApps = await ipc('shortcut:desktop:add'); });
    // Windows ẩn nút Mở nhanh: trả tiêu điểm về nút quản lý ở cột ứng dụng.
    $('#shortcut_close', m).onclick = () => { closeModal(); (launcherButton.offsetParent ? launcherButton : $('#btnAppRailManage')).focus({ preventScroll: true }); };
    drawList();
    void desktopListReady.then(() => { if (m.isConnected && !busy) drawList(); });
  });
}
