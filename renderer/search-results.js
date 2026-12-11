// Chọn kết quả tìm kiếm để hiển thị (renderer; kiểm thử bằng Node).
(function (root) {
  'use strict';
  // Chuỗi lặp chỉ hiện vài lần sắp tới; chuỗi đã kết thúc hiện lần gần nhất.
  function limitSeries(events, today, perSeries = 5) {
    const out = [], series = new Map();
    for (const event of events) {
      const id = event.occ ? event.id : event.seriesId || (event.accountId === 'builtin' ? event.title : null);
      if (!id) { out.push(event); continue; }
      const key = `${event.accountId}|${event.calId}|${id}`;
      if (!series.has(key)) series.set(key, []);
      series.get(key).push(event);
    }
    for (const list of series.values()) {
      list.sort((a, b) => a._s - b._s);
      const upcoming = list.filter((event) => event._e > today);
      out.push(...(upcoming.length ? upcoming.slice(0, perSeries) : list.slice(-1)));
    }
    return out;
  }
  // Khi quá nhiều, ưu tiên kết quả gần hôm nay rồi sắp theo thời gian.
  function nearest(rows, today, limit) {
    const sorted = [...rows].sort((a, b) => a.time - b.time);
    if (sorted.length <= limit) return { rows: sorted, hidden: 0 };
    const kept = [...sorted].sort((a, b) => Math.abs(a.time - today) - Math.abs(b.time - today)).slice(0, limit);
    return { rows: kept.sort((a, b) => a.time - b.time), hidden: sorted.length - limit };
  }
  const api = { limitSeries, nearest };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.SearchResults = api;
})(typeof window !== 'undefined' ? window : globalThis);
