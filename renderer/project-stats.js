// Số liệu, lọc và sắp xếp thẻ dự án (renderer; kiểm thử bằng Node).
(function (root) {
  'use strict';
  const SOON_DAYS = 7;
  const isDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  function plusDays(day, count) {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + count)).toISOString().slice(0, 10);
  }
  const list = (value) => (Array.isArray(value) ? value : []);
  const percent = (part, total) => (total ? Math.round((100 * part) / total) : 0);

  // Các danh sách việc của thẻ. Thẻ cũ chỉ có `checklist` phẳng được coi là một danh sách "Việc cần làm".
  function checklists(task) {
    const meta = task?.project || {};
    if (Array.isArray(meta.checklists)) {
      return meta.checklists.map((entry) => ({ id: String(entry?.id ?? ''), title: String(entry?.title || 'Việc cần làm'), items: list(entry?.items) }));
    }
    return list(meta.checklist).length ? [{ id: 'legacy', title: 'Việc cần làm', items: list(meta.checklist) }] : [];
  }
  const isTime = (value) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  // Dữ liệu cũ chưa có id. Chỉ chấp nhận mục theo vị trí nếu nội dung vẫn khớp.
  function checklistRef(entry, item, index) {
    return { listId: entry.id, id: item.id || null, index,
      signature: item.id ? null : JSON.stringify([item.text, item.start, item.date, item.time, item.endTime]) };
  }
  function checklistSchedule(item) {
    const start = isDay(item.start) ? item.start : null, end = isDay(item.date) ? item.date : null;
    if (!start && !end) return null;
    const first = start && end && start > end ? end : start || end;
    if (isTime(item.time)) {
      return { first, last: first, time: item.time, endTime: isTime(item.endTime) && item.endTime > item.time ? item.endTime : null };
    }
    return { first, last: start && end && end < start ? start : end || start };
  }
  function isCalendarDay(day) {
    if (!isDay(day)) return false;
    const time = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === day;
  }
  function checklistSessionSchedule(session) {
    if (!session || !isCalendarDay(session.day)) return null;
    return checklistSchedule({ start: session.day, date: isCalendarDay(session.endDay) && session.endDay >= session.day ? session.endDay : session.day,
      time: session.time, endTime: session.endTime });
  }
  function checklistSlots(item) {
    if (Array.isArray(item.sessions)) {
      return item.sessions.flatMap((session) => {
        const schedule = checklistSessionSchedule(session);
        return schedule && session.id ? [{ ...schedule, sessionId: session.id }] : [];
      });
    }
    const schedule = checklistSchedule(item);
    return schedule ? [schedule] : [];
  }

  function checklistSlotBounds(range) {
    const start = +new Date(range.first + 'T' + (range.time || '00:00') + ':00');
    const boundary = +new Date(plusDays(range.last, 1) + 'T00:00:00');
    const end = range.endTime ? +new Date(range.first + 'T' + range.endTime + ':00')
      : range.time ? Math.min(start + 30 * 60000, boundary) : boundary;
    return { start, end };
  }

  function checklistDue(item, slots = checklistSlots(item)) {
    const deadline = isCalendarDay(item.date) ? item.date : null;
    const due = deadline ? { day: deadline, end: +new Date(plusDays(deadline, 1) + 'T00:00:00'), timed: false } : null;
    let latest = null;
    for (const slot of slots) {
      if (deadline && slot.last !== deadline) continue;
      const { end } = checklistSlotBounds(slot);
      if (Number.isFinite(end) && (!latest || end > latest.end)) latest = { day: slot.last, end, timed: !!slot.time };
    }
    return latest || due;
  }

  function resizeChecklistRange(schedule, edge, day) {
    if (!schedule || schedule.time || !isCalendarDay(day)) return null;
    const { first, last } = schedule;
    if (edge === 'left') return { first: day <= last ? day : last, last };
    if (edge === 'right') return { first, last: day >= first ? day : first };
    return null;
  }

  function showParentOnCalendar(task) {
    return !!(task.time || task.project?.showOnCalendar || !checks(task).total);
  }

  function parentAllDayRange(task) {
    if (!task.project?.showOnCalendar || task.time) return null;
    const last = deadlineOf(task) || (isDay(task.due) ? task.due : null);
    if (!last) return null;
    const start = isDay(task.project.start) && task.project.start <= last ? task.project.start : last;
    return { first: start, last, days: daysBetween(start, last) + 1 };
  }

  // Tổng số mục đã xong / tất cả mục trong mọi danh sách của thẻ.
  function checks(task) {
    let done = 0, total = 0;
    for (const entry of checklists(task)) {
      total += entry.items.length;
      done += entry.items.filter((item) => item.done).length;
    }
    return { done, total };
  }

  // Mỗi dòng là một thẻ chưa lưu trữ, kèm dự án và cột chứa nó (thẻ mất cột được tính vào cột đầu).
  function rows(lists, tasks) {
    const byId = new Map(lists.map((entry) => [entry.id, entry]));
    const result = [];
    for (const task of tasks) {
      const owner = byId.get(task.listId);
      if (!owner || task.project?.archived) continue;
      const columns = owner.project.columns;
      const index = Math.max(0, columns.findIndex((column) => column.id === task.project?.columnId));
      result.push({ task, list: owner, column: columns[index], columnIndex: index });
    }
    return result;
  }

  const deadlineOf = (task) => (isDay(task.project?.deadline) ? task.project.deadline : null);
  const assigneeOf = (task) => String(task.project?.assignee || '').trim();
  // Nhiều người phụ trách được ghi cách nhau bằng dấu phẩy.
  function members(task) {
    const seen = new Map();
    for (const part of assigneeOf(task).split(/[,;]/)) {
      const name = part.trim();
      if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name);
    }
    return [...seen.values()];
  }
  const isOverdue = (task, today) => !task.done && !!deadlineOf(task) && deadlineOf(task) < today;
  const isSoon = (task, today) => {
    const deadline = deadlineOf(task);
    return !task.done && !!deadline && deadline >= today && deadline <= plusDays(today, SOON_DAYS);
  };

  function summarize(items, today) {
    const sum = { total: items.length, done: 0, open: 0, overdue: 0, soon: 0, noDeadline: 0, checkDone: 0, checkTotal: 0, next: null };
    for (const { task } of items) {
      const progress = checks(task);
      sum.checkTotal += progress.total;
      sum.checkDone += progress.done;
      if (task.done) { sum.done++; continue; }
      sum.open++;
      const deadline = deadlineOf(task);
      if (!deadline) sum.noDeadline++;
      else if (deadline >= today && (!sum.next || deadline < sum.next)) sum.next = deadline;
      if (isOverdue(task, today)) sum.overdue++;
      if (isSoon(task, today)) sum.soon++;
    }
    sum.percent = percent(sum.done, sum.total);
    return sum;
  }

  const byColumn = (project, items) => project.columns.map((column, index) => ({
    id: column.id, name: column.name, done: !!column.done, count: items.filter((row) => row.columnIndex === index).length,
  }));

  // Gộp theo tên người phụ trách, không phân biệt hoa thường; người chưa giao có tên rỗng.
  function byAssignee(items, today) {
    const people = new Map();
    for (const { task } of items) {
      const names = members(task);
      for (const name of names.length ? names : ['']) {
        const key = name.toLowerCase();
        if (!people.has(key)) people.set(key, { name, total: 0, done: 0, open: 0, overdue: 0 });
        const person = people.get(key);
        person.total++;
        person[task.done ? 'done' : 'open']++;
        if (isOverdue(task, today)) person.overdue++;
      }
    }
    return [...people.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, 'vi'));
  }

  // Thẻ chưa xong đã quá hạn hoặc đến hạn trong 7 ngày, hạn gần nhất trước.
  const attention = (items, today) => items.filter(({ task }) => isOverdue(task, today) || isSoon(task, today))
    .sort((a, b) => deadlineOf(a.task).localeCompare(deadlineOf(b.task)) || a.task.title.localeCompare(b.task.title, 'vi'));

  const STATUS = {
    all: () => true,
    open: (task) => !task.done,
    overdue: isOverdue,
    soon: isSoon,
    nodate: (task) => !task.done && !deadlineOf(task),
    done: (task) => !!task.done,
  };

  const searchText = (task) => `${task.title} ${task.notes || ''} ${assigneeOf(task)} ${list(task.project?.labels).map((label) => label.name).join(' ')}`.toLowerCase();

  // assignee, label: null = tất cả; assignee '' = chưa giao.
  function filter(items, { query = '', status = 'all', column = '', assignee = null, label = null, priority = '' }, today) {
    const needle = query.toLowerCase(), pass = STATUS[status] || STATUS.all;
    return items.filter((row) => {
      const { task } = row;
      return pass(task, today) &&
        (!column || row.column.id === column) &&
        (assignee === null || (assignee ? members(task).some((name) => name.toLowerCase() === assignee.toLowerCase()) : !members(task).length)) &&
        (label === null || list(task.project?.labels).some((item) => item.name === label)) &&
        (!priority || (task.priority || 'normal') === priority) &&
        (!needle || searchText(task).includes(needle));
    });
  }

  const PRIORITY = { high: 0, normal: 1, low: 2 };
  // Giá trị null (chưa đặt) luôn xếp cuối, dù sắp tăng hay giảm.
  const SORTERS = {
    title: (row) => row.task.title,
    column: (row) => row.columnIndex,
    assignee: (row) => assigneeOf(row.task) || null,
    priority: (row) => PRIORITY[row.task.priority || 'normal'] ?? 1,
    deadline: (row) => deadlineOf(row.task),
    schedule: (row) => (isDay(row.task.due) ? row.task.due : null),
    progress: (row) => {
      const progress = checks(row.task);
      return progress.total ? progress.done / progress.total : null;
    },
  };
  function sort(items, key, direction = 1) {
    const value = SORTERS[key] || SORTERS.column;
    return [...items].sort((a, b) => {
      const x = value(a), y = value(b);
      if (x === null || y === null) {
        if (x !== y) return x === null ? 1 : -1;
      } else {
        const order = typeof x === 'string' ? x.localeCompare(y, 'vi', { numeric: true }) : x - y;
        if (order) return order * direction;
      }
      return a.columnIndex - b.columnIndex || (a.task.project?.position || 0) - (b.task.project?.position || 0) || a.task.id.localeCompare(b.task.id);
    });
  }

  // Phân loại dự án. Nhóm không phân biệt hoa thường; dự án chưa đặt có tên rỗng và xếp cuối.
  const categoryOf = (entry) => String(entry.project?.category || '').trim();
  const subcategoryOf = (entry) => (categoryOf(entry) ? String(entry.project?.subcategory || '').trim() : '');
  function byCategory(lists, nameOf = categoryOf) {
    const groups = new Map();
    for (const entry of lists) {
      const name = nameOf(entry), key = name.toLowerCase();
      if (!groups.has(key)) groups.set(key, { key, name, lists: [] });
      groups.get(key).lists.push(entry);
    }
    return [...groups.values()].sort((a, b) => !a.key - !b.key || a.name.localeCompare(b.name, 'vi', { numeric: true }));
  }

  // Nhóm con dùng chung cho mọi loại: tên đang dùng trong loại này đứng trước, rồi đến tên của loại khác.
  function subcategoryNames(lists, category) {
    const wanted = String(category || '').trim().toLowerCase();
    const near = (group) => group.lists.some((entry) => categoryOf(entry).toLowerCase() === wanted);
    return byCategory(lists, subcategoryOf).filter((group) => group.key)
      .sort((a, b) => near(b) - near(a))
      .map((group) => (group.lists.find((entry) => categoryOf(entry).toLowerCase() === wanted) || group.lists[0]))
      .map(subcategoryOf);
  }

  // Gộp hai danh sách tên, không phân biệt hoa thường, giữ cách viết gặp trước.
  function mergeNames(first, second) {
    const names = new Map();
    for (const name of [...first, ...list(second)]) {
      if (typeof name === 'string' && name.trim() && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
    }
    return [...names.values()];
  }
  // Cây dự án: thêm cả loại đã khai báo nhưng chưa có dự án.
  function folderTree(lists, declared) {
    const groups = byCategory(lists), taken = new Set(groups.map((group) => group.key));
    for (const name of mergeNames([], declared)) if (!taken.has(name.toLowerCase())) groups.push({ key: name.toLowerCase(), name, lists: [] });
    return groups.sort((a, b) => !a.key - !b.key || a.name.localeCompare(b.name, 'vi', { numeric: true }));
  }

  // Tên hiện trên lịch: "[Dự án] Tiêu đề". Nhãn [..] gõ tay trùng một phần tên dự án được thay bằng tên đầy đủ, khỏi lặp.
  function plainTitle(title, project) {
    const text = String(title || '');
    const tag = /^\s*\[([^\]]*)\]\s*/.exec(text);
    const inner = tag ? tag[1].trim().toLowerCase() : '';
    return inner.length >= 3 && String(project || '').toLowerCase().includes(inner) ? text.slice(tag[0].length) : text;
  }
  const captionTitle = (title, project) => (project ? `[${project}] ${plainTitle(title, project)}`.trim() : String(title || ''));

  // Khoảng ngày của một thẻ trên bảng tiến độ: đã làm, còn lại đến hạn, hoặc chỉ một mốc khi chưa có ngày bắt đầu.
  function taskSpan(task, today) {
    const start = isDay(task.project?.start) ? task.project.start : null, deadline = deadlineOf(task);
    const doneAt = task.done && isDay(task.project?.doneAt) ? task.project.doneAt : null;
    const span = { start, end: task.done ? doneAt || deadline : deadline, deadline, worked: null, plan: null, milestone: null };
    if (!start) { span.milestone = span.end; return span; }
    if (task.done) {
      let end = span.end && span.end > start ? span.end : start;
      if (end > today) end = today;
      if (start <= today) span.worked = [start, end];
      else span.milestone = span.end || start;
      return span;
    }
    if (start <= today) span.worked = [start, today];
    if (deadline && deadline > today) span.plan = [start > today ? start : plusDays(today, 1), deadline > start ? deadline : start];
    else if (start > today) span.milestone = start;
    return span;
  }
  const isSunday = (day) => new Date(day + 'T00:00:00Z').getUTCDay() === 0;
  // Gộp các khoảng ngày (chồng nhau chỉ tính một lần), bỏ Chủ nhật nếu được yêu cầu; trả về các đoạn liền nhau.
  function daySegments(ranges, skipSunday) {
    const days = new Set();
    for (const [from, to] of ranges) {
      for (let day = from, n = 0; day <= to && n < 3700; day = plusDays(day, 1), n++) {
        if (!skipSunday || !isSunday(day)) days.add(day);
      }
    }
    const segments = [];
    for (const day of [...days].sort()) {
      const last = segments[segments.length - 1];
      if (last && plusDays(last[1], 1) === day) last[1] = day;
      else segments.push([day, day]);
    }
    return segments;
  }
  const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);
  const countDays = (segments) => segments.reduce((sum, [from, to]) => sum + daysBetween(from, to) + 1, 0);

  const api = { taskSpan, daySegments, countDays, daysBetween, checklists, checks, checklistRef, checklistSchedule, checklistSessionSchedule, checklistSlots, checklistSlotBounds, checklistDue, resizeChecklistRange, isCalendarDay, isTime, showParentOnCalendar, parentAllDayRange, captionTitle, plainTitle, mergeNames, folderTree, categoryOf, subcategoryOf, byCategory, subcategoryNames, rows, summarize, byColumn, byAssignee, attention, filter, sort, percent, plusDays, deadlineOf, assigneeOf, members, isOverdue, isSoon };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ProjectStats = api;
})(typeof window !== 'undefined' ? window : globalThis);
