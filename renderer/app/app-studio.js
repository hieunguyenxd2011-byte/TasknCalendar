'use strict';
const studioStates = { development: 'Đang phát triển', testing: 'Đang thử nghiệm', released: 'Đã phát hành', paused: 'Tạm dừng' };
const studioReleaseStates = { development: studioStates.development, testing: studioStates.testing, released: studioStates.released };
const studioTabs = { overview: 'Tổng quan', journal: 'Nhật ký', work: 'Công việc', versions: 'Phiên bản', resources: 'Tài nguyên' };
const studioJournalKinds = { note: 'Ghi chú', decision: 'Quyết định', issue: 'Vướng mắc', idea: 'Ý tưởng' };
const studioResources = { source: 'Thư mục mã nguồn', repository: 'Kho mã nguồn', live: 'Bản đang chạy', download: 'Bản cài', handover: 'Tài liệu bàn giao', admin: 'Trang quản trị' };
const studio = { id: null, tab: 'overview', query: '', status: '', journalKind: '', states: {}, statusAt: 0 };
const taskncalendarPreset = { id: 'taskncalendar', name: 'TasknCalendar', status: 'released', projectId: null, releases: [],
  live: 'https://taskncalendar.hieunlich6842.workers.dev' };
const isTaskncalendarProfile = (app) => app.id === taskncalendarPreset.id || app.name.trim().toLowerCase() === 'taskncalendar';
const studioProfiles = () => {
  const profiles = S.local.appProfiles || [];
  return profiles.some(isTaskncalendarProfile) ? profiles : [taskncalendarPreset, ...profiles];
};
const studioFeedSection = () => '<section id="studioReleaseFeed" class="studio-release-feed"></section>';
const studioResourceValue = (app, key) => key === 'source' ? app?.oneDriveSource || app?.source : app?.[key];
const studioProject = (app) => projectLists().find((project) => project.id === app.projectId);
const studioOptions = (options, value) => Object.entries(options).map(([key, label]) =>
  `<option value="${esc(key)}"${key === value ? ' selected' : ''}>${esc(label)}</option>`).join('');
const studioIcon = (app) => `<span class="studio-icon" aria-hidden="true">${esc(Array.from(app.name).slice(0, 2).join('').toLocaleUpperCase('vi'))}</span>`;
const studioStatus = (status) => `<span class="studio-status" data-status="${esc(status)}">${esc(studioStates[status])}</span>`;
const studioButton = (action, label, id = '', style = 'ghost') =>
  `<button type="button" class="btn ${style}" data-studio="${action}" data-id="${esc(id)}">${esc(label)}</button>`;

// Phiên bản ghi tay cộng phiên bản đọc từ app-status.json (chỉ đọc); trùng nền tảng và số thì giữ bản ghi tay.
function studioReleasesOf(app) {
  const keyOf = (entry) => JSON.stringify([entry.platform.toLowerCase(), entry.version.toLowerCase()]);
  const manual = new Set(app.releases.map(keyOf));
  const auto = (isTaskncalendarProfile(app) ? [] : app.feed?.releases || []).filter((entry) => !manual.has(keyOf(entry)))
    .map((entry, index) => ({ ...entry, id: 'auto-' + index, auto: true }));
  return [...app.releases, ...auto];
}

function studioPlatforms(app) {
  const groups = new Map();
  const sort = (a, b) => b.date.localeCompare(a.date) || b.version.localeCompare(a.version, 'vi', { numeric: true });
  for (const entry of studioReleasesOf(app)) {
    const key = entry.platform.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: entry.platform, entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi')).map(({ name, entries }) => {
    entries.sort(sort);
    const released = entries.find((entry) => entry.status === 'released');
    const active = entries.find((entry) => entry.status !== 'released' && (!released || !entry.date || sort(entry, released) < 0));
    return { name, entries, released, active };
  });
}

function studioPlatformSummary(groups) {
  if (!groups.length) return '<p class="studio-muted">Chưa có phiên bản theo dõi.</p>';
  const line = (label, item) => `<div class="studio-version-line"><span>${label}</span><b>${esc(item?.version || '—')}</b>
    ${item?.date ? `<small>${shortDay(item.date)}</small>` : ''}</div>`;
  return `<div class="studio-platforms">${groups.map(({ name, released, active }) => `<section class="studio-platform">
    <h3>${esc(name)}</h3>${line('Đã phát hành', released)}${active ? line(studioStates[active.status], active) : ''}
  </section>`).join('')}</div>`;
}

// Việc còn lại do Claude ghi, chỉ đọc: TasknCalendar lấy appBacklog trong changelog.js, ứng dụng khác lấy app-status.json.
const studioBacklogStates = { doing: 'Đang làm, làm dở', testing: 'Đã làm, chờ thử thật', todo: 'Chưa làm', proposal: 'Đề xuất chưa duyệt' };
function studioBacklogOf(app) {
  if (isTaskncalendarProfile(app)) return typeof appBacklog === 'undefined' ? null : { entries: appBacklog, date: appBacklogDate };
  return app.feed?.backlog.length ? { entries: app.feed.backlog, date: app.feed.updated } : null;
}
function studioBacklog(app) {
  const source = studioBacklogOf(app);
  if (!source) return '';
  return `<div class="studio-section-head"><h2>Việc phát triển</h2><span class="studio-note-auto" title="Claude cập nhật sau mỗi lần làm việc">Tự động${source.date ? ' · ' + shortDay(source.date) : ''}</span></div>
    <div class="studio-board"><div class="studio-board-columns">${Object.entries(studioBacklogStates).map(([state, label]) => {
      const items = source.entries.filter((entry) => entry.state === state);
      return `<section class="studio-backlog" data-state="${state}"><h3><span>${label}</span><small>${items.length}</small></h3>
        ${items.length ? `<ul>${items.map((entry) => `<li>${esc(entry.text)}</li>`).join('')}</ul>` : '<p class="studio-muted">Không có.</p>'}</section>`;
    }).join('')}</div></div>`;
}

function studioWork(app, project) {
  const backlog = studioBacklog(app);
  if (!project) return backlog + '<p class="studio-muted">Chọn dự án trong phần sửa hồ sơ để xem và thêm công việc.</p>';
  const tasks = S.local.tasks.filter((task) => task.listId === project.id && !task.project?.archived);
  const pending = tasks.filter((task) => !task.done).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  return `${backlog}<div class="studio-section-head"><div><h2>${esc(project.name)}</h2><p class="studio-muted">${pending.length} đang mở · ${tasks.length - pending.length} hoàn thành</p></div>
    <div class="studio-actions">${studioButton('project', 'Mở dự án')}${project.project.archived ? '' : studioButton('task', '＋ Thêm công việc', '', '')}</div></div>
    ${pending.length ? `<ul class="studio-task-list">${pending.slice(0, 10).map((task) => `<li>
        <button type="button" data-studio="open-task" data-id="${esc(task.id)}">${esc(task.title)}</button><span>${task.due ? shortDay(task.due) : 'Chưa ấn định'}</span></li>`).join('')}</ul>`
      : '<p class="studio-muted">Dự án không có công việc đang mở.</p>'}
    ${pending.length > 10 ? studioButton('project', 'Xem tất cả trong dự án') : ''}`;
}

// Thay đổi của phiên bản: mỗi dòng là một mục; dấu -, *, • ở đầu dòng được bỏ. Một dòng thì giữ dạng đoạn văn.
function studioNotes(text) {
  const lines = String(text || '').split(/\r?\n/).map((line) => line.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
  if (!lines.length) return '';
  return lines.length === 1 ? `<p>${esc(lines[0])}</p>` : `<ul class="studio-changes">${lines.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>`;
}

// Loại của nhật ký tự động (renderer/app/changelog.js) cộng loại ghi tay.
const studioAutoKinds = { feature: 'Tính năng', fix: 'Sửa lỗi' };
const studioAllKinds = { ...studioAutoKinds, ...studioJournalKinds };
// Ghép nhật ký Claude tự ghi (chỉ đọc) với ghi chú tay; cùng ngày thì ghi tay lên trước.
function studioJournalOf(app) {
  const manual = app.journal || [];
  const entries = isTaskncalendarProfile(app) ? (typeof appChangelog === 'undefined' ? [] : appChangelog) : app.feed?.journal || [];
  const auto = entries.map((entry, index) => ({ ...entry, id: 'auto-' + index, auto: true }));
  return [...manual, ...auto].sort((a, b) => b.date.localeCompare(a.date));
}
const studioJournalItem = (entry, showDate = true) => `<li class="studio-note" data-kind="${esc(entry.kind)}"${entry.auto ? ' data-auto' : ''}>
  <div class="studio-note-head"><span class="studio-note-kind">${esc(studioAllKinds[entry.kind] || entry.kind)}</span>
  ${entry.version ? `<span class="studio-note-version">${esc(entry.version)}</span>` : ''}
  ${showDate ? `<time datetime="${esc(entry.date)}">${shortDay(entry.date)}</time>` : ''}
  ${entry.auto ? '<span class="studio-note-auto" title="Claude tự ghi sau mỗi lần làm việc">Tự động</span>' : studioButton('journal', 'Sửa', entry.id)}</div>
  <p class="studio-note-text">${esc(entry.text)}</p></li>`;

function studioJournal(app) {
  const all = studioJournalOf(app);
  const shown = all.filter((entry) => !studio.journalKind || entry.kind === studio.journalKind);
  const chip = (kind, label) => {
    const count = kind ? all.filter((entry) => entry.kind === kind).length : all.length;
    return `<button type="button" class="studio-chip" data-studio="journal-kind" data-id="${esc(kind)}" aria-pressed="${studio.journalKind === kind}">${esc(label)} <small>${count}</small></button>`;
  };
  const days = [];
  for (const entry of shown) {
    if (days.at(-1)?.date !== entry.date) days.push({ date: entry.date, entries: [] });
    days.at(-1).entries.push(entry);
  }
  return `<div class="studio-section-head"><h2>Nhật ký</h2>${studioButton('journal', '＋ Ghi chú', '', '')}</div>
    ${all.length ? `<div class="studio-chips" role="group" aria-label="Lọc theo loại">${chip('', 'Tất cả')}${Object.entries(studioAllKinds).filter(([kind]) => all.some((entry) => entry.kind === kind)).map(([kind, label]) => chip(kind, label)).join('')}</div>` : ''}
    ${days.length ? days.map(({ date, entries }) => `<section class="studio-journal-day"><h3>${shortDay(date)}</h3><ul class="studio-journal">${entries.map((entry) => studioJournalItem(entry, false)).join('')}</ul></section>`).join('')
      : `<p class="studio-muted">${all.length ? 'Không có ghi chú loại này.' : 'Chưa có ghi chú. Ghi lại quyết định, vướng mắc hay ý tưởng trong quá trình phát triển.'}</p>`}`;
}

function studioVersions(app, groups) {
  const automatic = isTaskncalendarProfile(app);
  return `${automatic ? studioFeedSection() : ''}
    ${app === taskncalendarPreset ? '' : `<div class="studio-section-head"><h2>${automatic ? 'Lịch sử ghi tay' : 'Phiên bản theo nền tảng'}</h2>${studioButton('release', '＋ Ghi phiên bản', '', '')}</div>`}
    ${automatic ? '' : studioPlatformSummary(groups)}
    ${groups.map(({ name, entries }) => `<section class="studio-history"><h3>${esc(name)} · Lịch sử</h3><ul>${entries.map((entry) => `<li>
      <div><b>${esc(entry.version)}</b> ${studioStatus(entry.status)} ${entry.date ? `<time datetime="${esc(entry.date)}">${shortDay(entry.date)}</time>` : ''}
      ${studioNotes(entry.notes)}</div>
      <div class="studio-actions">${entry.auto ? '<span class="studio-note-auto">Tự động</span>' : (entry.url ? studioButton('release-link', 'Mở bản', entry.id) : '') + studioButton('release', 'Sửa', entry.id)}</div></li>`).join('')}</ul></section>`).join('')}`;
}

function studioResourceList(app) {
  const items = Object.entries(studioResources).filter(([key]) => studioResourceValue(app, key));
  return items.length ? `<dl class="studio-data">${items.map(([key, label]) => `<div><dt>${label}</dt><dd><span>${esc(studioResourceValue(app, key))}</span>
    ${key === 'source' && window.api.platform === 'web' ? '<small>Mở trên Windows</small>' : studioButton('link', 'Mở', key)}
    </dd></div>`).join('')}</dl>` : '<p class="studio-muted">Thêm mã nguồn, bản cài hoặc tài liệu trong phần sửa hồ sơ.</p>';
}

// Lời dặn để dán vào phiên Claude đang phát triển ứng dụng đó.
const studioStatusPrompt = (name) => `Cuối mỗi lần làm việc với dự án ${name}, hãy cập nhật tệp app-status.json ở thư mục gốc của mã nguồn (tạo nếu chưa có) để TasknCalendar đọc. Tệp là JSON UTF-8:
{
  "updated": "YYYY-MM-DD",
  "version": "phiên bản hiện tại",
  "releases": [{ "platform": "Windows", "version": "1.0.0", "status": "released | testing | development", "date": "YYYY-MM-DD", "notes": "mỗi dòng một thay đổi" }],
  "journal": [{ "date": "YYYY-MM-DD", "kind": "feature | fix | decision | issue | idea | note", "version": "", "text": "1-2 câu, lời thường" }],
  "backlog": [{ "state": "doing | testing | todo | proposal", "text": "việc còn lại" }]
}
journal xếp mới nhất ở đầu, giữ tối đa 100 mục. backlog: doing = đang làm hoặc làm dở, testing = đã làm chờ thử thật, todo = chưa làm, proposal = đề xuất tôi chưa duyệt; việc xong thì bỏ khỏi backlog và ghi vào journal. Lần đầu hãy điền từ lịch sử và hiện trạng của dự án. Không ghi mật khẩu, khoá hay dữ liệu riêng vào tệp này.`;

// Dòng cho biết hồ sơ có đang tự cập nhật không và cần làm gì nếu chưa.
function studioStatusLine(app) {
  if (isTaskncalendarProfile(app)) return '';
  const state = studio.states[app.id], hasFolder = Boolean(studioResourceValue(app, 'source'));
  const message = state === 'invalid' ? 'Tệp app-status.json không đọc được hoặc sai dạng.'
    : state === 'nofolder' ? 'Không thấy thư mục mã nguồn trên máy này.'
    : app.feed ? `Tự cập nhật từ app-status.json${app.feed.updated ? ' · ghi ngày ' + shortDay(app.feed.updated) : ''}${app.feed.version ? ' · bản ' + app.feed.version : ''}.`
    : !hasFolder ? 'Muốn tự cập nhật: nhập Thư mục mã nguồn trong Sửa hồ sơ, rồi dặn Claude ghi tệp app-status.json.'
    : 'Chưa có app-status.json trong thư mục mã nguồn. Sao chép lời dặn rồi dán cho Claude đang làm ứng dụng này.';
  return `<div class="studio-status-line"><p class="studio-muted">${esc(message)}</p>${studioButton('copy-status-prompt', 'Sao chép lời dặn Claude')}</div>`;
}

function studioDetail(app) {
  if (!app) return '<div class="studio-empty"><h2>Chọn ứng dụng</h2><p>Tạo hồ sơ để liên kết dự án và theo dõi phiên bản.</p></div>';
  const project = studioProject(app), groups = studioPlatforms(app);
  const source = studioResourceValue(app, 'source') && window.api.platform !== 'web' ? 'source' : 'repository';
  let body;
  if (studio.tab === 'journal') body = studioJournal(app);
  else if (studio.tab === 'work') body = studioWork(app, project);
  else if (studio.tab === 'versions') body = studioVersions(app, groups);
  else if (studio.tab === 'resources') body = studioResourceList(app);
  else body = `${studioStatusLine(app)}<dl class="studio-data"><div><dt>Việc tiếp theo</dt><dd>${esc(app.nextStep || 'Chưa ghi')}</dd></div>
    ${app.blocker ? `<div><dt>Vướng mắc</dt><dd>${esc(app.blocker)}</dd></div>` : ''}
    <div><dt>Dự án</dt><dd>${project ? studioButton('project', project.name + ' ↗') : app.projectId ? 'Dự án không còn khả dụng' : 'Chưa liên kết'}</dd></div></dl>
    <div class="studio-section-head"><h2>Nhật ký gần đây</h2><div class="studio-actions">${studioButton('journal', '＋ Ghi chú', '', '')}${studioJournalOf(app).length > 3 ? studioButton('tab', 'Xem tất cả', 'journal') : ''}</div></div>
    ${studioJournalOf(app).length ? `<ul class="studio-journal">${studioJournalOf(app).slice(0, 3).map(studioJournalItem).join('')}</ul>` : '<p class="studio-muted">Chưa có ghi chú.</p>'}
     ${isTaskncalendarProfile(app) ? studioFeedSection() : `<div class="studio-section-head"><h2>Phiên bản theo nền tảng</h2>${studioButton('tab', 'Xem lịch sử', 'versions')}</div>${studioPlatformSummary(groups)}`}`;
  return `<header class="studio-profile-head">${studioIcon(app)}<div><h1>${esc(app.name)}</h1>${studioStatus(app.status)}</div>
    <div class="studio-actions">${studioResourceValue(app, source) ? studioButton('link', 'Mở mã nguồn', source) : ''}
    ${app.live ? studioButton('link', 'Mở bản đang chạy', 'live') : ''}
    ${project && !project.project.archived ? studioButton('task', '＋ Công việc') : ''}${studioButton('edit', 'Sửa hồ sơ')}</div></header>
    ${app.description ? `<p class="studio-description">${esc(app.description)}</p>` : ''}
    <nav class="studio-tabs" aria-label="Nội dung hồ sơ">${Object.entries(studioTabs).map(([id, label]) =>
      `<button type="button" data-studio="tab" data-id="${id}" aria-pressed="${studio.tab === id}">${label}</button>`).join('')}</nav>
    <div class="studio-body">${body}</div>`;
}

function renderAppStudio(main) {
  const scroll = $('.studio-detail', main)?.scrollTop || 0;
  main.innerHTML = `<div class="studio-workspace"><aside class="studio-list" aria-label="Danh sách ứng dụng">
    <div class="studio-section-head"><h2>Ứng dụng</h2>${studioButton('add', '＋ Thêm', '', '')}</div>
    <div class="studio-filters"><input type="search" aria-label="Tìm ứng dụng" placeholder="Tìm ứng dụng…" value="${esc(studio.query)}">
    <select aria-label="Trạng thái ứng dụng"><option value="">Mọi trạng thái</option>${studioOptions(studioStates, studio.status)}</select></div>
    <div class="studio-list-items"></div></aside><section class="studio-detail" aria-label="Hồ sơ ứng dụng"></section></div>`;
  const workspace = $('.studio-workspace', main), list = $('.studio-list-items', workspace), detail = $('.studio-detail', workspace);
  const search = $('input', workspace), status = $('select', workspace);
  function redraw() {
    const query = studio.query.trim().toLocaleLowerCase('vi');
    const apps = studioProfiles().filter((app) => (!studio.status || studio.status === app.status) &&
      [app.name, studioProject(app)?.name, ...app.releases.map((entry) => entry.platform)].join(' ').toLocaleLowerCase('vi').includes(query))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    const selected = apps.find((app) => app.id === studio.id) || apps[0];
    studio.id = selected?.id || null;
    list.innerHTML = apps.map((app) => {
      const platforms = isTaskncalendarProfile(app) ? 'Windows · Web · iPad' : studioPlatforms(app).map((entry) => entry.name).join(' · ');
      return `<button type="button" class="studio-app" data-studio="select" data-id="${esc(app.id)}" aria-pressed="${app.id === studio.id}">
        ${studioIcon(app)}<span><b>${esc(app.name)}</b><small>${studioStates[app.status]}${platforms ? ' · ' + esc(platforms) : ''}</small></span></button>`;
    }).join('') || `<p class="studio-muted">${studioProfiles().length ? 'Không tìm thấy ứng dụng.' : 'Chưa có ứng dụng nào.'}</p>`;
    detail.innerHTML = studioDetail(selected);
    renderStudioFeed();
    void refreshStudioFeed();
    void refreshStudioStatus();
  }
  // Đọc lại tệp trạng thái khi đang xem; dữ liệu đổi thì tiến trình chính tự gửi sang để vẽ lại.
  async function refreshStudioStatus() {
    if (window.api.platform === 'web' || Date.now() - studio.statusAt < 15000) return;
    studio.statusAt = Date.now();
    try {
      const { states } = await ipc('app-profile:read-status');
      if (JSON.stringify(states) === JSON.stringify(studio.states)) return;
      studio.states = states;
      if (workspace.isConnected) redraw();
    } catch { /* Giữ trạng thái đã đọc. */ }
  }
  search.oninput = () => { studio.query = search.value; redraw(); detail.scrollTop = 0; };
  status.onchange = () => { studio.status = status.value; redraw(); detail.scrollTop = 0; };
  workspace.onclick = (event) => {
    const button = event.target.closest('[data-studio]');
    if (!button) return;
    const { studio: action, id } = button.dataset;
    if (action === 'add') return openStudioProfile();
    if (action === 'journal-kind') {
      studio.journalKind = id;
      redraw();
      $('.studio-chip[aria-pressed=true]', detail)?.focus({ preventScroll: true });
      return;
    }
    if (action === 'select' || action === 'tab') {
      if (action === 'select') Object.assign(studio, { id, tab: 'overview' });
      else studio.tab = id;
      redraw();
      detail.scrollTop = 0;
      (action === 'tab' ? $('.studio-tabs [aria-pressed=true]', detail) : $('.studio-app[aria-pressed=true]', list))?.focus({ preventScroll: true });
      return;
    }
    const app = studioProfiles().find((entry) => entry.id === studio.id);
    if (app) studioAction(action, id, app);
  };
  redraw();
  detail.scrollTop = scroll;
}

function studioAction(action, id, app) {
  const project = studioProject(app), release = app.releases.find((entry) => entry.id === id);
  if (action === 'refresh-versions') void refreshStudioFeed(true);
  if (action === 'copy-status-prompt') {
    void navigator.clipboard.writeText(studioStatusPrompt(app.name))
      .then(() => toast('Đã sao chép. Dán vào phiên Claude của ứng dụng này.'), () => toast('Không sao chép được.', true));
  }
  if (action === 'edit') openStudioProfile(app);
  if (action === 'release') openStudioRelease(app, release);
  if (action === 'journal') openStudioJournal(app, (app.journal || []).find((entry) => entry.id === id));
  if (action === 'project' && project) {
    resetProjectFilters(); projectPortfolio = false; projectTab = 'board'; selectedProjectId = project.id;
    S.mode = 'projects'; render();
  }
  if (action === 'task' && project && !project.project.archived) openTask(null, { list: 'local|' + project.id });
  if (action === 'open-task' && project) {
    const task = S.local.tasks.find((entry) => entry.id === id && entry.listId === project.id);
    if (task) openProjectCard(task, project);
  }
  if (action === 'link' && Object.hasOwn(studioResources, id) && studioResourceValue(app, id)) {
    void ipc(id === 'source' ? 'app-profile:open-folder' : 'open:external', studioResourceValue(app, id)).catch((error) => toast(error.message, true));
  }
  if (action === 'release-link' && release?.url) void ipc('open:external', release.url).catch((error) => toast(error.message, true));
}

function studioField(key, label, value, { type = 'text', limit = 1500, required = false, placeholder = '', rows = 2 } = {}) {
  return `<label for="studio_${key}">${label}</label>${type === 'textarea'
    ? `<textarea id="studio_${key}" name="${key}" rows="${rows}" maxlength="${limit}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${required ? ' required' : ''}>${esc(value)}</textarea>`
    : `<input id="studio_${key}" name="${key}" type="${type}" maxlength="${limit}" value="${esc(value)}"${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${required ? ' required' : ''}>`}`;
}

function studioDialog({ title, fields, commit, remove, removeText, saved }) {
  const controls = '<button type="button" class="btn ghost" data-studio-cancel>Đóng</button><button type="submit" class="btn">Lưu</button>';
  modal(`<h2>${esc(title)}</h2><form class="studio-form">${fields}<div class="actions">
    ${remove ? `<button type="button" class="btn danger" data-studio-delete>${removeText}</button><span style="flex:1"></span>` : ''}${controls}</div></form>`, (root) => {
    const form = $('form', root), submit = $('button[type=submit]', form);
    $('[data-studio-cancel]', form).onclick = closeModal;
    form.onsubmit = async (event) => {
      event.preventDefault();
      if (submit.disabled) return;
      const drop = $('[data-studio-delete]', form);
      submit.disabled = true;
      if (drop) drop.disabled = true;
      try {
        const result = await commit(Object.fromEntries(new FormData(form)));
        S.local.appProfiles = result.profiles;
        saved?.(result.entry);
        if (root.isConnected) closeModal();
        renderMain();
      } catch (error) { toast(error.message, true); }
      finally { submit.disabled = false; if (drop) drop.disabled = false; }
    };
    const drop = $('[data-studio-delete]', form);
    if (drop) drop.onclick = () => modal(`<h2>${removeText}?</h2><p>${esc(title)}</p><div class="actions">
      <button type="button" class="btn ghost" data-studio-cancel>Huỷ</button><button type="button" class="btn danger" data-studio-confirm>${removeText}</button></div>`, (confirm) => {
      $('[data-studio-cancel]', confirm).onclick = closeModal;
      const action = $('[data-studio-confirm]', confirm);
      action.onclick = async () => {
        action.disabled = true;
        try { S.local.appProfiles = (await remove()).profiles; if (confirm.isConnected) closeModal(); renderMain(); }
        catch (error) { toast(error.message, true); action.disabled = false; }
      };
    });
    $('input', form)?.focus();
  });
}

function openStudioProfile(app) {
  const projects = projectLists();
  const options = Object.fromEntries(projects.map((project) => [project.id, project.name]));
  if (app?.projectId && !Object.hasOwn(options, app.projectId)) options[app.projectId] = 'Dự án không còn khả dụng';
  studioDialog({
    title: app ? `Sửa hồ sơ · ${app.name}` : 'Thêm ứng dụng',
    fields: `${studioField('name', 'Tên ứng dụng', app?.name, { limit: 100, required: true })}
      <div class="row2"><div><label for="studio_status">Trạng thái</label><select id="studio_status" name="status">${studioOptions(studioStates, app?.status)}</select></div>
      <div><label for="studio_project">Dự án liên kết</label><select id="studio_project" name="projectId"><option value="">Chưa liên kết</option>
        ${studioOptions(options, app?.projectId)}</select></div></div>
      ${studioField('description', 'Mô tả', app?.description, { type: 'textarea', limit: 1800 })}
      ${studioField('nextStep', 'Việc tiếp theo', app?.nextStep, { limit: 300 })}
      ${studioField('blocker', 'Vướng mắc', app?.blocker, { limit: 300 })}
      <details class="studio-form-resources"${Object.keys(studioResources).some((key) => studioResourceValue(app, key)) ? ' open' : ''}><summary>Tài nguyên</summary>
      ${Object.entries(studioResources).map(([key, label]) => studioField(key, label, studioResourceValue(app, key), key === 'source' ? { limit: 500, placeholder: 'OneDrive\\Dự án\\Mã nguồn' } : { type: 'url' })).join('')}</details>`,
    commit: (values) => ipc('app-profile:save', { id: app === taskncalendarPreset ? undefined : app?.id, taskncalendar: app === taskncalendarPreset, ...values }),
    remove: app && app !== taskncalendarPreset && (() => ipc('app-profile:delete', { id: app.id })), removeText: 'Xoá hồ sơ',
    saved: (entry) => {
      studio.query = ''; studio.id = entry.id;
      if (!app) studio.tab = 'overview';
      if (studio.status !== entry.status) studio.status = '';
    },
  });
}

function openStudioRelease(app, release) {
  const platforms = [...new Set(['Windows', 'Web', 'iPad', 'iOS', 'Android', 'macOS', 'Linux', ...app.releases.map((item) => item.platform)])];
  studioDialog({
    title: release ? `Sửa phiên bản · ${release.platform} ${release.version}` : 'Ghi phiên bản',
    fields: `<div class="row2"><div><label for="studio_platform">Nền tảng</label><input type="text" id="studio_platform" name="platform" list="studio_platforms" maxlength="40" required value="${esc(release?.platform)}">
      <datalist id="studio_platforms">${platforms.map((name) => `<option value="${esc(name)}"></option>`).join('')}</datalist></div>
      <div>${studioField('version', 'Số phiên bản', release?.version, { required: true, limit: 45 })}</div></div>
      <div class="row2"><div><label for="studio_release_status">Trạng thái</label><select id="studio_release_status" name="status">${studioOptions(studioReleaseStates, release?.status)}</select></div>
      <div>${studioField('date', 'Ngày phiên bản', release?.date ?? ymd(new Date()), { type: 'date' })}</div></div>
      ${studioField('notes', 'Thay đổi chính (mỗi dòng một thay đổi)', release?.notes, { type: 'textarea', limit: 1200, rows: 5, placeholder: 'Thêm …\nSửa lỗi …' })}
      ${studioField('url', 'Liên kết bản cài hoặc bản chạy', release?.url, { type: 'url' })}`,
    commit: (values) => ipc('app-release:save', { appId: app.id, id: release?.id, ...values }),
    remove: release && (() => ipc('app-release:delete', { appId: app.id, id: release.id })), removeText: 'Xoá phiên bản',
  });
}

// Hồ sơ TasknCalendar gắn sẵn chưa được lưu: tạo hồ sơ trước rồi mới ghi vào nhật ký.
async function studioSavedApp(app) {
  if (app !== taskncalendarPreset) return app;
  const { entry } = await ipc('app-profile:save', { taskncalendar: true, name: app.name, status: app.status, live: app.live });
  return entry;
}

function openStudioJournal(app, entry) {
  studioDialog({
    title: entry ? `Sửa ghi chú · ${app.name}` : `Ghi chú mới · ${app.name}`,
    fields: `<div class="row2"><div><label for="studio_kind">Loại</label><select id="studio_kind" name="kind">${studioOptions(studioJournalKinds, entry?.kind || (studioJournalKinds[studio.journalKind] ? studio.journalKind : 'note'))}</select></div>
      <div>${studioField('date', 'Ngày', entry?.date ?? ymd(new Date()), { type: 'date', required: true })}</div></div>
      ${studioField('text', 'Nội dung', entry?.text, { type: 'textarea', limit: 2000, rows: 6, required: true, placeholder: 'Đã quyết định…, Vướng ở…, Ý tưởng…' })}`,
    commit: async (values) => {
      const saved = await studioSavedApp(app);
      return ipc('app-journal:save', { appId: saved.id, id: entry?.id, ...values });
    },
    remove: entry && (() => ipc('app-journal:delete', { appId: app.id, id: entry.id })), removeText: 'Xoá ghi chú',
    saved: () => { studio.id = app.id; },
  });
}