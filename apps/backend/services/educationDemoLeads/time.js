// Timezone and working-hours helpers.
const { DEFAULT_TIMEZONE } = require('./constants');

function normalizeWorkingDays(value) {
  const dayNames = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  const softMap = {
    SUNDAY: 'SUN', MONDAY: 'MON', TUESDAY: 'TUE', WEDNESDAY: 'WED',
    THURSDAY: 'THU', FRIDAY: 'FRI', SATURDAY: 'SAT',
  };
  const items = Array.isArray(value) ? value : (value ? String(value).split(',') : []);
  const out = [];
  for (const item of items) {
    const raw = String(item || '').trim();
    if (!raw) continue;
    let day = null;
    if (/^[0-6]$/.test(raw)) day = dayNames[Number(raw)];
    else {
      const upper = raw.toUpperCase();
      day = softMap[upper] || dayNames.find((d) => upper.startsWith(d)) || null;
    }
    if (day && !out.includes(day)) out.push(day);
  }
  return out;
}

function normalizeHHMM(value, fallback) {
  const raw = String(value || '').trim();
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const h = Math.min(23, Math.max(0, Number(match[1])));
  const m = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getZonedParts(date, timeZone) {
  const tz = timeZone || 'UTC';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  return map;
}

function getDayStartInTimeZone(date, timeZone) {
  const tz = timeZone || DEFAULT_TIMEZONE;
  const map = getZonedParts(date, tz);
  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour);
  const minute = Number(map.minute);
  const second = Number(map.second);
  const localMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const offsetMs = localMs - date.getTime();
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0) - offsetMs);
}

function parseHHMM(value) {
  const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isTimeWithinWindow(now, timeZone, start, end) {
  const startMin = parseHHMM(start);
  const endMin = parseHHMM(end);
  if (startMin === null || endMin === null) return true;
  const map = getZonedParts(now, timeZone || DEFAULT_TIMEZONE);
  const current = Number(map.hour) * 60 + Number(map.minute);
  if (startMin === endMin) return true;
  if (startMin < endMin) return current >= startMin && current <= endMin;
  return current >= startMin || current <= endMin;
}

function isWithinWorkingHours(workingHours, now, timeZone) {
  if (!workingHours || !workingHours.enabled) return true;
  const tz = timeZone || workingHours.timezone || DEFAULT_TIMEZONE;
  const map = getZonedParts(now, tz);
  const weekday = String(map.weekday || '').slice(0, 3).toUpperCase();
  const days = normalizeWorkingDays(workingHours.days ?? workingHours.workingDays);
  if (days.length > 0 && !days.includes(weekday)) {
    return false;
  }
  const start = normalizeHHMM(workingHours.start ?? workingHours.workingHoursStart, '09:00');
  const end = normalizeHHMM(workingHours.end ?? workingHours.workingHoursEnd, '18:00');
  return isTimeWithinWindow(now, tz, start, end);
}

// A lead is late when it was assigned before this moment. With working hours on, the clock
// starts no earlier than the current shift, so night leads are not all late at opening time.
// null: nothing is late now.
function getSlaCutoff(config, minutes, now) {
  const wh = config.workingHours || {};
  const cutoff = new Date(now.getTime() - Number(minutes || 0) * 60000);
  if (!wh.enabled) return cutoff;
  const tz = wh.timezone || DEFAULT_TIMEZONE;
  if (!isWithinWorkingHours(wh, now, tz)) return null;
  const startMinutes = parseHHMM(normalizeHHMM(wh.start ?? wh.workingHoursStart, '09:00')) || 0;
  let shiftStart = getDayStartInTimeZone(now, tz).getTime() + startMinutes * 60000;
  if (shiftStart > now.getTime()) shiftStart -= 24 * 60 * 60 * 1000; // night shift that began yesterday
  return shiftStart < cutoff.getTime() ? cutoff : null;
}

module.exports = {
  getSlaCutoff,
  normalizeWorkingDays,
  normalizeHHMM,
  getZonedParts,
  getDayStartInTimeZone,
  parseHHMM,
  isTimeWithinWindow,
  isWithinWorkingHours,
};
