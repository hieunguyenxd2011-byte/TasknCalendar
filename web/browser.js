// Phần chỉ có trong trình duyệt: IndexedDB, khoá một tab, hộp thoại, tải tệp.

function indexedStorage(name = 'taskncalendar') {
  const opened = new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const run = async (mode, work) => {
    const db = await opened;
    return new Promise((resolve, reject) => {
      const transaction = db.transaction('kv', mode);
      const result = work(transaction.objectStore('kv'));
      transaction.oncomplete = () => resolve(result?.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('Giao dịch bị huỷ'));
    });
  };
  return {
    get: async (key) => (await run('readonly', (store) => store.get(key))) ?? null,
    write: (entries) => run('readwrite', (store) => {
      for (const [key, value] of Object.entries(entries)) {
        if (value === null) store.delete(key); else store.put(value, key);
      }
    }),
  };
}

// Hai tab cùng ghi sẽ đè lên nhau, nên chỉ tab đầu tiên được mở dữ liệu.
function singleTab() {
  if (!navigator.locks) return Promise.resolve();
  return new Promise((resolve, reject) => {
    void navigator.locks.request('taskncalendar', { ifAvailable: true }, (held) => {
      if (!held) { reject(new Error('Ứng dụng đang mở ở một tab khác.')); return undefined; }
      resolve();
      return new Promise(() => {}); // giữ khoá đến khi đóng tab
    });
  });
}

const element = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};

// Hộp thoại riêng, không dùng #modalRoot của giao diện. Trả về giá trị của nút được bấm, null nếu đóng.
function dialog(title, paragraphs, buttons) {
  return new Promise((resolve) => {
    const box = element('dialog', '', 'web-dialog');
    box.append(element('h2', title), ...paragraphs.map((text) => element('p', text)));
    const row = element('div', '', 'web-actions');
    let chosen = null;
    for (const { label, value, primary, onClick } of buttons) {
      const button = element('button', label, primary ? 'btn' : 'btn ghost');
      button.type = 'button';
      button.onclick = () => { chosen = onClick ? onClick() : value; box.close(); };
      row.append(button);
    }
    box.append(row);
    box.addEventListener('keydown', (event) => event.stopPropagation());
    box.addEventListener('close', () => { box.remove(); resolve(chosen); });
    document.body.append(box);
    box.showModal();
  });
}

function pickFile() {
  return new Promise((resolve, reject) => {
    const input = element('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = () => (input.files[0] ? input.files[0].text().then(resolve, reject) : resolve(null));
    input.oncancel = () => resolve(null);
    input.click();
  });
}

const platform = {
  openExternal(url) { window.open(url, url.startsWith('mailto:') ? '_self' : '_blank', 'noopener'); },
  focus() { window.focus(); },
  download(name, text) {
    const link = element('a');
    link.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  },
  // Chưa có bản lưu nào thì mở thẳng hộp chọn tệp; có thì cho chọn thêm bản lưu trước khi xoá, nhập.
  async chooseImport(backups, read) {
    if (!backups.length) return pickFile();
    const label = ({ name, time }) => `Bản trước khi ${name.startsWith('local-before-delete') ? 'xoá' : 'nhập'} · ${new Date(time).toLocaleString('vi-VN')}`;
    const choice = await dialog('Nhập dữ liệu', ['Chọn tệp sao lưu, hoặc một bản ứng dụng đã tự lưu trên trình duyệt này.'], [
      { label: 'Chọn tệp…', primary: true, onClick: () => pickFile() },
      ...backups.map((item) => ({ label: label(item), value: item.name })),
      { label: 'Huỷ', value: null },
    ]);
    if (typeof choice === 'string') return read(choice);
    return choice; // Promise của hộp chọn tệp, hoặc null
  },
  async ask({ message, detail, buttons }) {
    const answer = await dialog(message, detail.split('\n').filter(Boolean),
      buttons.map((label, value) => ({ label, value, primary: value === 0 })));
    return answer ?? buttons.length - 1;
  },
};

// Ẩn những mục cài đặt chỉ dùng được trên bản Windows.
const DESKTOP_ONLY = ['accounts', 'sync', 'updates', 'subscribe']
  .flatMap((key) => [`[data-settings-group="${key}"]`, `[data-settings-panel="${key}"]`])
  .concat(['label:has(> #o_tray)', 'label:has(> #o_tray) + p', '#shortcut_add_app'])
  .join(',');
function hideDesktopOnly() {
  const hide = () => {
    for (const node of document.querySelectorAll(DESKTOP_ONLY)) {
      if (!node.hidden) node.hidden = true;
      node.setAttribute('data-web-hidden', '');
    }
  };
  new MutationObserver(hide).observe(document.getElementById('modalRoot'), { childList: true, subtree: true });
}

module.exports = { indexedStorage, singleTab, dialog, platform, hideDesktopOnly };
