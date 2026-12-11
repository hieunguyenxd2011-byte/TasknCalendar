const crypto = require('crypto');
const auth = require('./auth');
const Recur = require('../renderer/recur.js');

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAYMS = 86400000;
const shiftVal = (masterVal, newVal, origVal, allDay) => {
  if (!origVal) return masterVal;
  if (allDay) { const dd = Math.round((Recur.parseYmd(newVal) - Recur.parseYmd(origVal)) / DAYMS); return Recur.ymd(Recur.addDays(Recur.parseYmd(masterVal), dd)); }
  return new Date(+new Date(masterVal) + (new Date(newVal) - new Date(origVal))).toISOString();
};
const localNaive = (iso) => { const d = new Date(iso); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

async function call(accountId, url, { method = 'GET', body, headers = {} } = {}) {
  let token = await auth.getAccessToken(accountId);
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    if (res.status === 401 && attempt === 0) { token = await auth.getAccessToken(accountId, true); continue; }
    if (res.status === 204) return null;
    const text = await res.text();
    let json = null; try { json = text ? JSON.parse(text) : null; } catch { /* ignore */ }
    if (!res.ok) {
      const error = new Error((json && json.error && (json.error.message || json.error)) || (json && json.error_description) || `HTTP ${res.status}`);
      error.status = res.status;
      throw error;
    }
    return json;
  }
}

/* ===================== GOOGLE ===================== */
const GCOLORS = { 1: '#7986cb', 2: '#33b679', 3: '#8e24aa', 4: '#e67c73', 5: '#f6bf26', 6: '#f4511e', 7: '#039be5', 8: '#616161', 9: '#3f51b5', 10: '#0b8043', 11: '#d50000' };
const colorIdFor = (hex) => { const k = Object.keys(GCOLORS).find((i) => hex && GCOLORS[i] === String(hex).toLowerCase()); return k || null; };
const G = 'https://www.googleapis.com/calendar/v3';
const GT = 'https://tasks.googleapis.com/tasks/v1';
const googleCalendarEntry = (c) => ({
  id: c.id, name: c.summaryOverride || c.summary || c.id, color: c.backgroundColor || '#4f8cff',
  primary: !!c.primary, readOnly: !['owner', 'writer'].includes(c.accessRole), canRename: c.accessRole === 'owner'
});
function googleCalendarId(input) {
  let id = String(input || '').trim();
  if (/^https:\/\//i.test(id)) {
    try {
      const url = new URL(id);
      if (url.origin !== 'https://calendar.google.com' || !url.pathname.startsWith('/calendar/')) throw new Error();
      const publicFile = /^\/calendar\/ical\/([^/]+)\/public\/basic\.ics$/.exec(url.pathname);
      const cid = url.searchParams.get('cid');
      id = publicFile ? decodeURIComponent(publicFile[1]) : url.searchParams.get('src') ||
        (cid?.includes('@') ? cid : Buffer.from(cid || '', 'base64url').toString('utf8'));
    } catch {
      throw new Error('Hãy nhập liên kết chia sẻ của Lịch Google');
    }
  }
  if (!/^[^\s@/|?#<>]+@[^\s@/|?#<>]+$/.test(id) || id.length > 512) {
    throw new Error('Hãy nhập email, ID hoặc liên kết chia sẻ của Lịch Google');
  }
  return id;
}
const google = {
  async calendars(accId) {
    const calendars = [];
    let page = '';
    do {
      const j = await call(accId, `${G}/users/me/calendarList?maxResults=250${page ? '&pageToken=' + encodeURIComponent(page) : ''}`);
      calendars.push(...(j.items || []).map(googleCalendarEntry));
      page = j.nextPageToken;
    } while (page);
    return calendars;
  },
  async addCalendar(accId, name, color) {
    const c = await call(accId, `${G}/calendars`, { method: 'POST', body: { summary: name } });
    let applied = false;
    if (color) { try { await call(accId, `${G}/users/me/calendarList/${encodeURIComponent(c.id)}?colorRgbFormat=true`, { method: 'PATCH', body: { backgroundColor: color, foregroundColor: '#ffffff' } }); applied = true; } catch { /* màu ngoài bảng màu của Google: giữ màu cục bộ */ } }
    return { id: c.id, name: c.summary || name, color: color || '#4f8cff', primary: false, readOnly: false, colorApplied: applied };
  },
  async renameCalendar(accId, calId, name) {
    const id = encodeURIComponent(calId);
    const listUrl = `${G}/users/me/calendarList/${id}`;
    const entry = await call(accId, listUrl);
    if (entry.accessRole !== 'owner') throw new Error('Tài khoản không có quyền đổi tên lịch này');
    if (entry.summaryOverride) {
      const saved = await call(accId, listUrl, { method: 'PATCH', body: { summaryOverride: name } });
      return saved?.summaryOverride || name;
    }
    const saved = await call(accId, `${G}/calendars/${id}`, { method: 'PATCH', body: { summary: name } });
    return saved?.summary || name;
  },
  async subscribeCalendar(accId, input) {
    const id = googleCalendarId(input);
    const url = `${G}/users/me/calendarList`;
    try {
      return googleCalendarEntry(await call(accId, url, { method: 'POST', body: { id, selected: true } }));
    } catch (error) {
      if (error.status === 409) {
        return googleCalendarEntry(await call(accId, `${url}/${encodeURIComponent(id)}`, { method: 'PATCH', body: { selected: true, hidden: false } }));
      }
      if (error.status === 403 || error.status === 404) {
        throw new Error('Không truy cập được lịch này. Kiểm tra ID hoặc đề nghị chủ lịch chia sẻ quyền truy cập.');
      }
      throw error;
    }
  },
  async events(accId, calId, min, max, pages = 6) {
    const out = []; let pageToken = '';
    for (let i = 0; i < pages; i++) {
      const u = `${G}/calendars/${encodeURIComponent(calId)}/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=${encodeURIComponent(min)}&timeMax=${encodeURIComponent(max)}${pageToken ? '&pageToken=' + pageToken : ''}`;
      const j = await call(accId, u);
      for (const e of j.items || []) {
        if (e.status === 'cancelled') continue;
        const allDay = !!(e.start && e.start.date);
        const self = (e.attendees || []).find((a) => a.self);
        out.push({
          accountId: accId, calId, id: e.id, title: e.summary || '(Không có tiêu đề)', allDay,
          start: allDay ? e.start.date : e.start.dateTime, end: allDay ? e.end.date : e.end.dateTime,
          location: e.location || '', description: e.description || '', link: e.htmlLink || '', color: GCOLORS[e.colorId] || undefined,
          creator: e.creator?.displayName || e.creator?.email || '', organizer: e.organizer?.displayName || e.organizer?.email || '',
          seriesId: e.recurringEventId || undefined,
          reminders: e.reminders && e.reminders.useDefault === false ? (e.reminders.overrides || []).filter((o) => o.method === 'popup').map((o) => o.minutes) : null,
          attendees: (e.attendees || []).filter((a) => !a.resource).map((a) => a.email),
          meetLink: e.hangoutLink || '', busy: e.transparency === 'transparent' ? 'free' : 'busy', visibility: e.visibility || 'default',
          declined: !!(self && self.responseStatus === 'declined')
        });
      }
      pageToken = j.nextPageToken; if (!pageToken) break;
    }
    return out;
  },
  body(ev) {
    const b = { summary: ev.title, location: ev.location || '', description: ev.description || '' };
    if (ev.allDay) { b.start = { date: ev.start }; b.end = { date: ev.end }; }
    else { b.start = { dateTime: ev.start, timeZone: TZ }; b.end = { dateTime: ev.end, timeZone: TZ }; }
    if (ev.colorId) b.colorId = String(ev.colorId); else if (ev.id) b.colorId = null; // PATCH: null = bỏ màu riêng
    if (ev.reminders !== undefined) b.reminders = ev.reminders === null ? { useDefault: true } : { useDefault: false, overrides: ev.reminders.map((m) => ({ method: 'popup', minutes: m })) };
    if (Array.isArray(ev.attendees)) b.attendees = ev.attendees.map((email) => ({ email }));
    if (ev.busy) b.transparency = ev.busy === 'free' ? 'transparent' : 'opaque';
    if (ev.visibility) b.visibility = ev.visibility;
    if (ev.recurrence !== undefined) { if (ev.recurrence) b.recurrence = [Recur.toRRule(ev.recurrence, ev)]; else if (ev.id) b.recurrence = null; }
    if (ev.meet && !ev.meetLink) b.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
    return b;
  },
  qs(ev) { const q = ['conferenceDataVersion=1']; if (Array.isArray(ev.attendees) && ev.attendees.length) q.push('sendUpdates=all'); return '?' + q.join('&'); },
  async saveEvent(ev) {
    const base = `${G}/calendars/${encodeURIComponent(ev.calId)}/events`, q = this.qs(ev);
    const e = ev.id ? await call(ev.accountId, `${base}/${encodeURIComponent(ev.id)}${q}`, { method: 'PATCH', body: this.body(ev) })
                    : await call(ev.accountId, base + q, { method: 'POST', body: this.body(ev) });
    return { ...ev, id: e.id, link: e.htmlLink || '', meetLink: e.hangoutLink || ev.meetLink || '',
      creator: e.creator?.displayName || e.creator?.email || '', organizer: e.organizer?.displayName || e.organizer?.email || '' };
  },
  async saveSeries(ev) {
    const base = `${G}/calendars/${encodeURIComponent(ev.calId)}/events`, sid = encodeURIComponent(ev.seriesId);
    const m = await call(ev.accountId, `${base}/${sid}`), allDay = !!m.start.date;
    const ns = shiftVal(allDay ? m.start.date : m.start.dateTime, ev.start, ev.origStart, allDay), ne = shiftVal(allDay ? m.end.date : m.end.dateTime, ev.end, ev.origEnd, allDay);
    const e = await call(ev.accountId, `${base}/${sid}${this.qs(ev)}`, { method: 'PATCH', body: this.body({ ...ev, id: ev.seriesId, start: ns, end: ne, allDay }) });
    return { ...ev, link: e.htmlLink || '', meetLink: e.hangoutLink || ev.meetLink || '' };
  },
  async series(accId, calId, seriesId) {
    const m = await call(accId, `${G}/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(seriesId)}`);
    const rules = (m.recurrence || []).filter((r) => /^RRULE:/i.test(r));
    return { recurrence: rules.length === 1 ? Recur.fromRRule(rules[0]) : (rules.length ? { unsupported: true, raw: rules.join(' ') } : null), allDay: !!m.start.date };
  },
  async deleteEvent(ev) { await call(ev.accountId, `${G}/calendars/${encodeURIComponent(ev.calId)}/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' }); },

  async taskLists(accId) {
    const j = await call(accId, `${GT}/users/@me/lists?maxResults=100`);
    return (j.items || []).map((l) => ({ id: l.id, name: l.title }));
  },
  async tasks(accId, listId) {
    const out = []; let pageToken = '';
    for (let i = 0; i < 5; i++) {
      const j = await call(accId, `${GT}/lists/${encodeURIComponent(listId)}/tasks?showCompleted=true&showHidden=true&maxResults=100${pageToken ? '&pageToken=' + pageToken : ''}`);
      for (const t of j.items || []) {
        out.push({ accountId: accId, listId, id: t.id, title: t.title || '(Không có tiêu đề)', notes: t.notes || '', due: t.due ? t.due.slice(0, 10) : null, done: t.status === 'completed', priority: 'normal' });
      }
      pageToken = j.nextPageToken; if (!pageToken) break;
    }
    return out;
  },
  async saveTask(t) {
    const b = { title: t.title, notes: t.notes || '', status: t.done ? 'completed' : 'needsAction', due: t.due ? `${t.due}T00:00:00.000Z` : null };
    if (!t.done) b.completed = null;
    const base = `${GT}/lists/${encodeURIComponent(t.listId)}/tasks`;
    const r = t.id ? await call(t.accountId, `${base}/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: b })
                   : await call(t.accountId, base, { method: 'POST', body: b });
    return { ...t, id: r.id };
  },
  async deleteTask(t) { await call(t.accountId, `${GT}/lists/${encodeURIComponent(t.listId)}/tasks/${encodeURIComponent(t.id)}`, { method: 'DELETE' }); }
};

/* ===================== MICROSOFT (Outlook) ===================== */
const M = 'https://graph.microsoft.com/v1.0';
const MH = { Prefer: `outlook.timezone="${TZ}", outlook.body-content-type="text"` };
const microsoft = {
  // Thư trong Hộp thư đến từ mốc `since`, cũ trước. uniqueBody bỏ phần trích dẫn thư cũ.
  async mail(accId, since, pages = 4) {
    const out = [];
    let url = `${M}/me/mailFolders/inbox/messages?$filter=${encodeURIComponent('receivedDateTime ge ' + since)}&$orderby=receivedDateTime&$top=25&$select=id,internetMessageId,conversationId,subject,from,receivedDateTime,bodyPreview,uniqueBody,webLink,inferenceClassification`;
    for (let i = 0; i < pages && url; i++) {
      const j = await call(accId, url, { headers: MH });
      for (const m of j.value || []) {
        const address = m.from?.emailAddress?.address || '';
        out.push({
          id: m.id, key: m.internetMessageId || m.id, conversation: m.conversationId || '',
          subject: m.subject || '(Không có tiêu đề)', sender: m.from?.emailAddress?.name || address, address,
          receivedAt: m.receivedDateTime, preview: (m.bodyPreview || '').slice(0, 200), body: m.uniqueBody?.content || m.bodyPreview || '',
          link: m.webLink || '', other: m.inferenceClassification === 'other',
          meetingType: /eventMessage/i.test(m['@odata.type'] || ''),
        });
      }
      url = j['@odata.nextLink'];
    }
    return out;
  },
  // Thư mời họp chuẩn: loại thư và sự kiện Outlook đã gắn kèm trên lịch.
  async mailMeeting(accId, id) {
    const m = await call(accId, `${M}/me/messages/${encodeURIComponent(id)}?$expand=microsoft.graph.eventMessage/event`, { headers: MH });
    const e = m.event;
    return {
      type: m.meetingMessageType || '',
      event: e ? { title: e.subject || '', start: e.start?.dateTime?.slice(0, 19) || '', allDay: !!e.isAllDay, location: e.location?.displayName || '' } : null,
    };
  },
  async calendars(accId) {
    const j = await call(accId, `${M}/me/calendars?$top=100`);
    const pal = { lightBlue: '#4f8cff', lightGreen: '#33b679', lightOrange: '#f6a23a', lightGray: '#9aa0a6', lightYellow: '#f6c026', lightTeal: '#2bb5a3', lightPink: '#e67c9a', lightBrown: '#a47c5c', lightRed: '#e0594b' };
    return (j.value || []).map((c) => ({ id: c.id, name: c.name, color: c.hexColor || pal[c.color] || '#4f8cff', primary: !!c.isDefaultCalendar, readOnly: c.canEdit === false }));
  },
  async addCalendar(accId, name, color) {
    const c = await call(accId, `${M}/me/calendars`, { method: 'POST', body: { name } });
    return { id: c.id, name: c.name || name, color: color || '#4f8cff', primary: false, readOnly: false, colorApplied: false };
  },
  async renameCalendar(accId, calId, name) {
    const saved = await call(accId, `${M}/me/calendars/${encodeURIComponent(calId)}`, { method: 'PATCH', body: { name } });
    return saved?.name || name;
  },
  async events(accId, calId, min, max, pages = 6) {
    const out = [];
    let url = `${M}/me/calendars/${encodeURIComponent(calId)}/calendarView?startDateTime=${encodeURIComponent(min)}&endDateTime=${encodeURIComponent(max)}&$top=250&$select=id,subject,start,end,isAllDay,location,body,webLink,isCancelled,seriesMasterId,isReminderOn,reminderMinutesBeforeStart,attendees,onlineMeeting,isOnlineMeeting,showAs,sensitivity,responseStatus,organizer`;
    for (let i = 0; i < pages && url; i++) {
      const j = await call(accId, url, { headers: MH });
      for (const e of j.value || []) {
        if (e.isCancelled) continue;
        out.push({
          accountId: accId, calId, id: e.id, title: e.subject || '(Không có tiêu đề)', allDay: !!e.isAllDay,
          start: e.isAllDay ? e.start.dateTime.slice(0, 10) : e.start.dateTime.slice(0, 19),
          end: e.isAllDay ? e.end.dateTime.slice(0, 10) : e.end.dateTime.slice(0, 19),
          location: (e.location && e.location.displayName) || '', description: (e.body && e.body.content) || '', link: e.webLink || '',
          organizer: e.organizer?.emailAddress?.name || e.organizer?.emailAddress?.address || '',
          seriesId: e.seriesMasterId || undefined, reminders: e.isReminderOn ? [e.reminderMinutesBeforeStart] : [],
          attendees: (e.attendees || []).map((a) => a.emailAddress && a.emailAddress.address).filter(Boolean),
          meetLink: (e.onlineMeeting && e.onlineMeeting.joinUrl) || '', busy: e.showAs === 'free' ? 'free' : 'busy', visibility: e.sensitivity === 'private' ? 'private' : 'default',
          declined: !!(e.responseStatus && e.responseStatus.response === 'declined')
        });
      }
      url = j['@odata.nextLink'];
    }
    return out;
  },
  body(ev) {
    const b = { subject: ev.title, location: { displayName: ev.location || '' }, body: { contentType: 'text', content: ev.description || '' }, isAllDay: !!ev.allDay };
    if (ev.allDay) { b.start = { dateTime: ev.start + 'T00:00:00', timeZone: TZ }; b.end = { dateTime: ev.end + 'T00:00:00', timeZone: TZ }; }
    else { b.start = { dateTime: localNaive(ev.start), timeZone: TZ }; b.end = { dateTime: localNaive(ev.end), timeZone: TZ }; }
    if (ev.reminders !== undefined && ev.reminders !== null) { b.isReminderOn = ev.reminders.length > 0; if (ev.reminders.length) b.reminderMinutesBeforeStart = ev.reminders[0]; }
    if (Array.isArray(ev.attendees)) b.attendees = ev.attendees.map((address) => ({ emailAddress: { address }, type: 'required' }));
    if (ev.busy) b.showAs = ev.busy === 'free' ? 'free' : 'busy';
    if (ev.visibility) b.sensitivity = ev.visibility === 'private' ? 'private' : 'normal';
    if (ev.recurrence !== undefined) { if (ev.recurrence) b.recurrence = Recur.toGraph(ev.recurrence, ev); else if (ev.id) b.recurrence = null; }
    if (ev.meet && !ev.meetLink) { b.isOnlineMeeting = true; b.onlineMeetingProvider = 'teamsForBusiness'; }
    return b;
  },
  async saveEvent(ev) {
    const e = ev.id ? await call(ev.accountId, `${M}/me/events/${encodeURIComponent(ev.id)}`, { method: 'PATCH', body: this.body(ev), headers: MH })
                    : await call(ev.accountId, `${M}/me/calendars/${encodeURIComponent(ev.calId)}/events`, { method: 'POST', body: this.body(ev), headers: MH });
    return { ...ev, id: e.id, link: e.webLink || '', meetLink: (e.onlineMeeting && e.onlineMeeting.joinUrl) || ev.meetLink || '',
      organizer: e.organizer?.emailAddress?.name || e.organizer?.emailAddress?.address || '' };
  },
  async saveSeries(ev) {
    const sid = encodeURIComponent(ev.seriesId);
    const m = await call(ev.accountId, `${M}/me/events/${sid}?$select=start,end,isAllDay`, { headers: MH }), allDay = !!m.isAllDay;
    const cv = (d) => allDay ? d.dateTime.slice(0, 10) : new Date(d.dateTime.slice(0, 19)).toISOString();
    const ns = shiftVal(cv(m.start), ev.start, ev.origStart, allDay), ne = shiftVal(cv(m.end), ev.end, ev.origEnd, allDay);
    const e = await call(ev.accountId, `${M}/me/events/${sid}`, { method: 'PATCH', body: this.body({ ...ev, id: ev.seriesId, start: ns, end: ne, allDay }), headers: MH });
    return { ...ev, link: e.webLink || '', meetLink: (e.onlineMeeting && e.onlineMeeting.joinUrl) || ev.meetLink || '' };
  },
  async series(accId, calId, seriesId) {
    const m = await call(accId, `${M}/me/events/${encodeURIComponent(seriesId)}?$select=recurrence,isAllDay`, { headers: MH });
    return { recurrence: m.recurrence ? Recur.fromGraph(m.recurrence) : null, allDay: !!m.isAllDay };
  },
  async deleteEvent(ev) { await call(ev.accountId, `${M}/me/events/${encodeURIComponent(ev.id)}`, { method: 'DELETE' }); },

  async taskLists(accId) {
    const j = await call(accId, `${M}/me/todo/lists`);
    return (j.value || []).map((l) => ({ id: l.id, name: l.displayName }));
  },
  async tasks(accId, listId) {
    const out = [];
    let url = `${M}/me/todo/lists/${encodeURIComponent(listId)}/tasks?$top=100`;
    for (let i = 0; i < 5 && url; i++) {
      const j = await call(accId, url);
      for (const t of j.value || []) {
        out.push({ accountId: accId, listId, id: t.id, title: t.title || '(Không có tiêu đề)', notes: (t.body && t.body.content) || '',
          due: t.dueDateTime ? t.dueDateTime.dateTime.slice(0, 10) : null, done: t.status === 'completed',
          priority: t.importance === 'high' ? 'high' : t.importance === 'low' ? 'low' : 'normal' });
      }
      url = j['@odata.nextLink'];
    }
    return out;
  },
  async saveTask(t) {
    const b = { title: t.title, status: t.done ? 'completed' : 'notStarted', importance: t.priority || 'normal', body: { content: t.notes || '', contentType: 'text' } };
    b.dueDateTime = t.due ? { dateTime: `${t.due}T00:00:00.0000000`, timeZone: 'UTC' } : null;
    const base = `${M}/me/todo/lists/${encodeURIComponent(t.listId)}/tasks`;
    const r = t.id ? await call(t.accountId, `${base}/${encodeURIComponent(t.id)}`, { method: 'PATCH', body: b })
                   : await call(t.accountId, base, { method: 'POST', body: b });
    return { ...t, id: r.id };
  },
  async deleteTask(t) { await call(t.accountId, `${M}/me/todo/lists/${encodeURIComponent(t.listId)}/tasks/${encodeURIComponent(t.id)}`, { method: 'DELETE' }); }
};

google.colorIdFor = colorIdFor;
module.exports = { google, microsoft };
