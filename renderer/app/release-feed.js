'use strict';
// Snapshot theo thiết bị. Lịch sử nhập tay vẫn nằm trong hồ sơ và đồng bộ như trước.
const studioFeedKey = 'taskncalendar.release-status';
const studioFeedPeriod = MINUTE;
const studioFeedPlatforms = [['windows', 'Windows'], ['web', 'Web'], ['ipad', 'iPad']];
const studioVersionPattern = /^\d{1,9}\.\d{1,9}\.\d{1,9}$/;
let studioFeedLoading = false, studioFeedAt = 0;
const studioFeedErrors = {};
const studioFeedValues = (() => {
  try {
    const saved = JSON.parse(localStorage.getItem(studioFeedKey));
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  }
  catch { return {}; }
})();

function studioFeedMarkup() {
  return `<div class="studio-section-head"><h2>Phiên bản tự động</h2>
    ${studioButton('refresh-versions', studioFeedLoading ? 'Đang kiểm tra…' : 'Kiểm tra ngay')}</div>
    <div class="studio-platforms" aria-live="polite">${studioFeedPlatforms.map(([key, name]) => {
      const saved = studioFeedValues[key], version = saved && studioVersionPattern.test(saved.version) ? saved.version : '';
      const source = key !== 'windows' ? 'Cloudflare' : window.api.platform !== 'web' ? 'Thư mục cập nhật Windows'
        : saved?.source === 'synced' ? 'Đồng bộ từ thư mục Windows' : 'Bản ghi Windows trên Cloudflare';
      const checked = version && Number.isFinite(saved.checked) ? new Date(saved.checked).toLocaleString('vi-VN') : '';
      const error = studioFeedErrors[key];
      return `<section class="studio-platform"><h3>${name}</h3>
        <div class="studio-version-line"><span>${source}</span><b data-feed-version="${key}">${esc(version || '—')}</b></div>
        <p class="studio-muted">${error ? esc(error) : checked ? 'Đã kiểm tra ' + esc(checked) : studioFeedLoading ? 'Đang đọc nguồn…' : 'Chưa có dữ liệu'}</p>
        ${error && checked ? `<p class="studio-muted">Lần đọc được gần nhất ${esc(checked)}</p>` : ''}
      </section>`;
    }).join('')}</div>`;
}

function renderStudioFeed() {
  const section = $('#studioReleaseFeed');
  if (!section) return;
  const focused = section.contains(document.activeElement) && document.activeElement.dataset.studio === 'refresh-versions';
  section.innerHTML = studioFeedMarkup();
  const button = $('[data-studio="refresh-versions"]', section);
  button.setAttribute('aria-disabled', String(studioFeedLoading));
  if (focused) button.focus({ preventScroll: true });
}

async function refreshStudioFeed(force = false) {
  if (!$('#studioReleaseFeed') || studioFeedLoading || (!force && Date.now() - studioFeedAt < studioFeedPeriod)) return;
  studioFeedLoading = true;
  renderStudioFeed();
  let result;
  try { result = await ipc('app-release:status'); } catch { /* Hiển thị giá trị đọc được lần trước. */ }
  const cloud = result?.cloud?.app === 'taskncalendar' ? result.cloud : {};
  const onWeb = window.api.platform === 'web';
  const versions = { windows: onWeb ? cloud.windows?.version : result?.windows?.version, web: cloud.web, ipad: cloud.ipad };
  studioFeedAt = Date.now();
  for (const [key] of studioFeedPlatforms) {
    const version = versions[key];
    if (typeof version === 'string' && studioVersionPattern.test(version)) {
      const source = onWeb && key === 'windows' && cloud.windows?.source === 'folder' ? 'synced' : 'direct';
      studioFeedValues[key] = { version, checked: studioFeedAt, source };
      delete studioFeedErrors[key];
    } else {
      studioFeedErrors[key] = key === 'windows' && !onWeb
        ? result?.windows?.error || 'Chưa đọc được thư mục cập nhật Windows.'
        : 'Chưa đọc được thông tin từ Cloudflare.';
    }
  }
  try { localStorage.setItem(studioFeedKey, JSON.stringify(studioFeedValues)); } catch { /* Dùng bản ghi trong phiên này. */ }
  studioFeedLoading = false;
  renderStudioFeed();
}

setInterval(() => { if (windowAwake && !document.hidden) void refreshStudioFeed(); }, studioFeedPeriod);
window.addEventListener('focus', () => void refreshStudioFeed());
document.addEventListener('visibilitychange', () => { if (!document.hidden) void refreshStudioFeed(); });
window.addEventListener('online', () => void refreshStudioFeed(true));
