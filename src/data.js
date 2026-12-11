// Cấu trúc dữ liệu cục bộ, dùng chung cho bản Windows và bản web.
const DEFAULT = () => ({
  settings: {
    google: { clientId: '', clientSecret: '' },
    microsoft: { clientId: '' },
    theme: 'dark', updateFolder: '', weekStart: 1, reminder: 10, hour24: true, hiddenCals: [],
    defaultView: 'week', customDays: 7, keyboardShortcuts: true, desktopNotifications: true,
    showWeekends: true, showWeekNumbers: true, showDeclined: true, showDoneTasks: true, dimPast: true, short30: false, tz2: '', defDur: 60, sideBySide: false,
    closeToTray: true, showLunar: true
  },
  accounts: [],
  eventColors: {},
  calColors: {},
  taskTimes: {},
  taskDurations: {},
  taskCalendars: {},
  local: {
    calendars: [{ id: 'local', name: 'Lịch cục bộ', color: '#4f8cff' }],
    events: [],
    taskLists: [{ id: 'local', name: 'Công việc của tôi' }],
    tasks: [],
    appProfiles: [],
    knowledgeFolders: []
  }
});

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
function parseData(text) {
  if (text === null) return null;
  try {
    const d = JSON.parse(text.replace(/^﻿/, ''));
    if (!isObject(d) || (d.accounts != null && !Array.isArray(d.accounts))) return null;
    if (d.local != null && !(isObject(d.local) && ['calendars', 'events', 'taskLists', 'tasks', 'appProfiles', 'knowledgeFolders']
      .every((key) => d.local[key] === undefined || Array.isArray(d.local[key])))) return null;
    return d;
  } catch { return null; }
}

// Bổ sung các trường còn thiếu của dữ liệu đã lưu.
function normalize(d) {
  const def = DEFAULT();
  d.settings = { ...def.settings, ...d.settings, google: { ...def.settings.google, ...(d.settings || {}).google }, microsoft: { ...def.settings.microsoft, ...(d.settings || {}).microsoft } };
  if (!d.settings.liveDimPast) {
    d.settings.dimPast = true;
    d.settings.liveDimPast = true;
  }
  d.local = { ...def.local, ...d.local };
  d.accounts = d.accounts || [];
  d.eventColors = d.eventColors || {};
  d.calColors = d.calColors || {};
  d.taskTimes = d.taskTimes || {};
  d.taskDurations = d.taskDurations || {};
  d.taskCalendars = d.taskCalendars || {};
  return d;
}

module.exports = { DEFAULT, parseData, normalize };
