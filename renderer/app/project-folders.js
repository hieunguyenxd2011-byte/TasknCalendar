// Phân loại và nhóm con do người dùng tự khai báo: gợi ý, chọn cho dự án, đổi tên, xoá.
'use strict';

// Biểu tượng nét, ăn theo màu chữ: công trình (dự án), lớp (phân loại), thẻ gắn (nhóm con), thanh chỉnh (khai báo).
const PROJECT_ICONS = {
  projects: 'M4 21V5l8-2v18M12 9l8 2v10M2 21h20M7 8h2M7 12h2M7 16h2M15.5 14h1M15.5 17.5h1',
  category: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
  subcategory: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01',
  manage: 'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4M16 4v4M8 10v4M14 16v4',
};
const projectIcon = (name) => `<svg class="pi pi-${name}" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PROJECT_ICONS[name]}"/></svg>`;
const declaredFolders = () => S.local.taskLists.find((list) => list.id === 'local')?.folders || {};
const byName = (names) => names.sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
const categoryChoices = () => byName(ProjectStats.mergeNames(
  ProjectStats.byCategory(projectLists()).map((group) => group.name), declaredFolders().categories));
// Nhóm con dùng chung: tên đang dùng trong loại này đứng trước, rồi đến các tên còn lại.
const subcategoryChoices = (category) => ProjectStats.mergeNames(
  ProjectStats.subcategoryNames(projectLists(), category), declaredFolders().subcategories);
const projectPath = (list) => [ProjectStats.categoryOf(list), ProjectStats.subcategoryOf(list)].filter(Boolean).join(' / ');
const optionList = (names) => names.map((name) => `<option value="${esc(name)}"></option>`).join('');

function openCategoryPicker(anchor, list) {
  const section = (field, title, current, names, clear) => `${title}${names.map((name) => {
    const on = name.toLowerCase() === current.toLowerCase();
    return `<button type="button" data-field="${field}" data-pick="${esc(name)}" aria-pressed="${on}">${on ? '✓ ' : ''}${esc(name)}</button>`;
  }).join('')}
    ${current ? `<button type="button" data-field="${field}" data-pick="">${clear}</button>` : ''}
    <form data-field="${field}"><input type="text" name="value" maxlength="40" aria-label="${clear.replace('Bỏ', 'Tên')} mới" placeholder="Tên mới…" required><button type="submit" class="btn">Thêm</button></form>`;
  const category = ProjectStats.categoryOf(list);
  projectPop(anchor, 'Phân loại dự án', section('category', '', category, categoryChoices(), 'Bỏ phân loại') +
    (category ? section('subcategory', `<h4>Nhóm con của “${esc(category)}”</h4>`, ProjectStats.subcategoryOf(list), subcategoryChoices(category), 'Bỏ nhóm con') : '') +
    `<h4></h4><button type="button" data-manage>${projectIcon('manage')} Khai báo danh mục…</button>`, (pop) => {
    pop.classList.add('menu-pop');
    const apply = async (field, value) => {
      closeProjectPop();
      // Vừa chọn loại thì mở lại hộp để chọn tiếp nhóm con.
      if (!await saveBoard(list.id, () => ({ [field]: value })) || field !== 'category' || !value) return;
      const next = $('[data-category-pick]'), updated = projectLists().find((entry) => entry.id === list.id);
      if (next && updated && selectedProjectId === list.id) openCategoryPicker(next, updated);
    };
    pop.onclick = (event) => {
      if (event.target.closest('[data-manage]')) { closeProjectPop(); return openFolderManager(); }
      const button = event.target.closest('[data-pick]');
      if (button) apply(button.dataset.field, button.dataset.pick);
    };
    pop.onsubmit = (event) => {
      event.preventDefault();
      const value = event.target.elements.namedItem('value').value.trim();
      if (value) apply(event.target.dataset.field, value);
    };
  });
}

// category rỗng = đổi nhóm con ở mọi loại; `done` chạy khi hộp đóng lại.
function openRenameFolder(category, subcategory, done) {
  const old = subcategory || category;
  const others = subcategory && category ? ProjectStats.byCategory(projectLists().filter((list) => ProjectStats.subcategoryOf(list).toLowerCase() === subcategory.toLowerCase())).length - 1 : 0;
  modal(`<h2>Đổi tên</h2><label for="pf_name">${!subcategory ? 'Phân loại' : category ? `Nhóm con trong “${esc(category)}”` : 'Nhóm con'}</label>
    <input id="pf_name" type="text" maxlength="40" value="${esc(old)}">
    ${others > 0 ? `<label><input type="checkbox" id="pf_all" checked> Đổi cả nhóm con cùng tên ở ${others} loại khác</label>` : ''}
    <p class="note">Áp dụng cho mọi dự án đang dùng tên này. Đặt trùng tên khác thì hai mục được gộp.</p>
    <div class="actions"><button type="button" class="btn ghost" id="pf_close">Đóng</button><button type="button" class="btn" id="pf_save">Lưu</button></div>`, (m) => {
    const finish = () => { closeModal(); done?.(); };
    $('#pf_close', m).onclick = finish;
    const button = $('#pf_save', m), input = $('#pf_name', m);
    const save = async () => {
      if (button.disabled) return;
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) return toast('Hãy nhập tên.', true);
      button.disabled = true;
      const everywhere = !!subcategory && (!category || !!$('#pf_all', m)?.checked);
      try {
        S.local = await ipc('project:rename-folder', { category, subcategory, name, everywhere });
        // Thư mục đang đóng vẫn đóng sau khi đổi tên.
        const before = (subcategory ? category + '|' + subcategory : category).toLowerCase();
        const after = (subcategory ? category + '|' + name : name).toLowerCase();
        for (const key of [...closedCategories]) {
          const [top, sub] = key.split('|');
          let renamed = null;
          if (everywhere && sub === subcategory.toLowerCase()) renamed = top + '|' + name.toLowerCase();
          else if (key === before || key.startsWith(before + '|')) renamed = after + key.slice(before.length);
          if (renamed === null) continue;
          closedCategories.delete(key);
          closedCategories.add(renamed);
        }
        viewPref('closedCategories', [...closedCategories]);
        render();
        if (m.isConnected) finish();
      } catch (error) { toast(error.message, true); button.disabled = false; }
    };
    button.onclick = save;
    input.onkeydown = (event) => { if (event.key === 'Enter') save(); };
    input.select();
  });
}

function confirmRemoveFolder(kind, name) {
  const what = kind === 'category' ? 'phân loại' : 'nhóm con';
  const count = projectLists().filter((list) => String(list.project[kind] || '').toLowerCase() === name.toLowerCase()).length;
  modal(`<h2>Xoá ${what} “${esc(name)}”?</h2>
    <p class="note">${count ? `${count} dự án đang dùng sẽ ${kind === 'category' ? 'trở thành chưa phân loại (bỏ cả nhóm con)' : 'không còn nhóm con này'}. Dự án và thẻ được giữ nguyên.` : 'Chưa có dự án nào dùng.'}</p>
    <div class="actions"><button type="button" class="btn ghost" id="pf_cancel">Huỷ</button><button type="button" class="btn danger" id="pf_remove">Xoá</button></div>`, (m) => {
    $('#pf_cancel', m).onclick = () => openFolderManager();
    $('#pf_cancel', m).focus();
    const button = $('#pf_remove', m);
    button.onclick = async () => {
      button.disabled = true;
      try {
        S.local = await ipc('project:remove-folder', { kind, name });
        render();
        if (m.isConnected) openFolderManager();
      } catch (error) { toast(error.message, true); button.disabled = false; }
    };
  });
}

function openFolderManager(focus) {
  const section = (kind, title, names, empty) => `<section class="pf-section" data-kind="${kind}"><h3>${title}</h3>
    ${names.length ? names.map((name) => {
    const count = projectLists().filter((list) => String(list.project[kind] || '').toLowerCase() === name.toLowerCase()).length;
    return `<div class="pf-row" data-name="${esc(name)}"><span>${esc(name)}</span><small>${count} dự án</small>
        <button type="button" class="icon-btn sm" data-rename title="Đổi tên" aria-label="Đổi tên ${esc(name)}">✎</button>
        <button type="button" class="icon-btn sm" data-remove title="Xoá" aria-label="Xoá ${esc(name)}">×</button></div>`;
  }).join('') : `<p class="note">${empty}</p>`}
    <form class="pf-add"><input type="text" name="name" maxlength="40" aria-label="Thêm vào ${title}" placeholder="Tên mới…" required><button type="submit" class="btn">Thêm</button></form></section>`;
  modal(`<h2>Khai báo phân loại</h2>
    ${section('category', 'Phân loại', categoryChoices(), 'Chưa khai báo phân loại nào.')}
    ${section('subcategory', 'Nhóm con (dùng chung cho mọi phân loại)', byName(subcategoryChoices('')), 'Chưa khai báo nhóm con nào.')}
    <div class="actions"><button type="button" class="btn ghost" id="pf_done">Đóng</button></div>`, (m) => {
    $('#pf_done', m).onclick = closeModal;
    if (focus) $(`[data-kind="${focus}"] .pf-add input`, m)?.focus();
    for (const part of $$('.pf-section', m)) {
      const kind = part.dataset.kind;
      part.onclick = (event) => {
        const button = event.target.closest('[data-rename],[data-remove]');
        if (!button) return;
        const name = button.closest('.pf-row').dataset.name;
        if ('remove' in button.dataset) return confirmRemoveFolder(kind, name);
        openRenameFolder(kind === 'category' ? name : '', kind === 'category' ? '' : name, () => openFolderManager());
      };
      const form = $('.pf-add', part);
      form.onsubmit = async (event) => {
        event.preventDefault();
        const name = form.elements.namedItem('name').value.trim();
        if (!name) return;
        try {
          S.local = await ipc('project:declare-folder', { kind, name });
          render();
          if (m.isConnected) openFolderManager(kind);
        } catch (error) { toast(error.message, true); }
      };
    }
  });
}
