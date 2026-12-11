// Trạng thái tự động của một ứng dụng, lấy từ tệp app-status.json trong thư mục mã nguồn của ứng dụng đó.
// Dùng chung cho Windows, web và máy chủ đồng bộ. cleanFeed bỏ mục sai, cắt bớt cho gọn; chạy lại cho cùng kết quả.
const releaseStates = ['development', 'testing', 'released'];
const journalKinds = ['feature', 'fix', 'note', 'decision', 'issue', 'idea'];
const backlogStates = ['doing', 'testing', 'todo', 'proposal'];
const FEED_LIMIT = 60000;

const text = (value, limit) => (typeof value === 'string' ? value.trim().slice(0, limit).trim() : '');
function day(value) {
  const date = text(value, 10);
  const time = new Date(date + 'T00:00:00Z');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(+time) && time.toISOString().slice(0, 10) === date ? date : '';
}
const items = (value) => (Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : []);

function cleanFeed(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const seen = new Set();
  const releases = [];
  for (const item of items(raw.releases)) {
    const platform = text(item.platform, 40), version = text(item.version, 45);
    const key = JSON.stringify([platform.toLowerCase(), version.toLowerCase()]);
    if (!platform || !version || seen.has(key)) continue;
    seen.add(key);
    releases.push({ platform, version, status: releaseStates.includes(item.status) ? item.status : 'released', date: day(item.date), notes: text(item.notes, 1200) });
    if (releases.length === 30) break;
  }
  const journal = items(raw.journal)
    .map((item) => ({ date: day(item.date), kind: journalKinds.includes(item.kind) ? item.kind : 'note', version: text(item.version, 45), text: text(item.text, 500) }))
    .filter((item) => item.date && item.text)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 100);
  const backlog = items(raw.backlog)
    .map((item) => ({ state: item.state, text: text(item.text, 300) }))
    .filter((item) => backlogStates.includes(item.state) && item.text)
    .slice(0, 100);
  const feed = { updated: day(raw.updated), version: text(raw.version, 45), releases, journal, backlog };
  while (JSON.stringify(feed).length > FEED_LIMIT && feed.journal.length) feed.journal.pop();
  while (JSON.stringify(feed).length > FEED_LIMIT && feed.releases.length) feed.releases.pop();
  return feed.version || releases.length || journal.length || backlog.length ? feed : null;
}

// So sánh không phụ thuộc thứ tự khoá, vì hoàn tác và đồng bộ có thể dựng lại đối tượng.
const encodeFeed = (value) => JSON.stringify(value, (_, item) => (item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item));
const sameFeed = (a, b) => encodeFeed(a) === encodeFeed(b);

module.exports = { cleanFeed, sameFeed };
