'use strict';

/**
 * AI reply policy — the timing knobs on the Channel Routing screen.
 *
 * Decides WHEN the agent answers, not WHICH agent answers:
 *  - replyDelaySeconds : merge rapid-fire customer messages before replying
 *  - humanPauseMinutes : a teammate replied -> stay silent for N minutes, then resume
 *  - workingHours      : per-day open/close window (empty = 24/7)
 *
 * Stored on public.ai_settings so every reply path (Messenger, Instagram,
 * WhatsApp Baileys, WhatsApp Cloud, dashboard) reads one shape. The defaults
 * reproduce the pre-existing hardcoded behaviour exactly (5s debounce, 2h
 * human pause, no working-hours gate) so nothing changes until a merchant
 * edits these knobs.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');

const DEFAULT_REPLY_DELAY_SECONDS = 5;
const DEFAULT_HUMAN_PAUSE_MINUTES = 120;
const MAX_REPLY_DELAY_SECONDS = 120;
const MAX_HUMAN_PAUSE_MINUTES = 10080; // 7 days
const DEFAULT_TIMEZONE = 'Africa/Cairo';
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

const DEFAULTS = Object.freeze({
  replyDelaySeconds: DEFAULT_REPLY_DELAY_SECONDS,
  humanPauseMinutes: DEFAULT_HUMAN_PAUSE_MINUTES,
  workingHoursEnabled: false,
  workingHours: null,
  timezone: DEFAULT_TIMEZONE,
});

function toInt(value, fallback, min, max) {
  const parsed = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.round(parsed), min), max);
}

function clampReplyDelaySeconds(value) {
  return toInt(value, DEFAULT_REPLY_DELAY_SECONDS, 0, MAX_REPLY_DELAY_SECONDS);
}

function clampHumanPauseMinutes(value) {
  return toInt(value, DEFAULT_HUMAN_PAUSE_MINUTES, 0, MAX_HUMAN_PAUSE_MINUTES);
}

function parseJsonObject(raw) {
  if (!raw) return null;
  if (typeof raw === 'object') return Array.isArray(raw) ? null : raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function isClockTime(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!match) return false;
  return Number(match[1]) <= 23 && Number(match[2]) <= 59;
}

function normalizeWorkingHours(raw) {
  const parsed = parseJsonObject(raw);
  if (!parsed) return null;
  const days = {};
  let hasAnyDay = false;
  for (const day of DAY_KEYS) {
    const entry = parseJsonObject(parsed[day]);
    if (!entry) continue;
    const start = isClockTime(entry.start) ? String(entry.start) : null;
    const end = isClockTime(entry.end) ? String(entry.end) : null;
    days[day] = { enabled: entry.enabled === true, start, end };
    hasAnyDay = true;
  }
  if (!hasAnyDay) return null;
  const timezone = typeof parsed.timezone === 'string' && parsed.timezone.trim()
    ? parsed.timezone.trim()
    : DEFAULT_TIMEZONE;
  return { timezone, ...days };
}

/** Normalizes whatever sits in the DB into the policy shape the UI + runtime agree on. */
function normalizePolicy(row) {
  const workingHours = normalizeWorkingHours(row?.workingHours);
  return {
    replyDelaySeconds: clampReplyDelaySeconds(row?.replyDelaySeconds),
    humanPauseMinutes: clampHumanPauseMinutes(row?.humanPauseMinutes),
    workingHoursEnabled: row?.workingHoursEnabled === true && workingHours !== null,
    workingHours,
    timezone: workingHours?.timezone || DEFAULT_TIMEZONE,
  };
}

function minutesOfDay(value) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function zonedClock(date, timeZone) {
  const safeZone = timeZone || DEFAULT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: safeZone,
      weekday: 'long',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const pick = (type) => parts.find((part) => part.type === type)?.value || '';
    const day = pick('weekday').toLowerCase();
    const hours = Number(pick('hour'));
    const minutes = Number(pick('minute'));
    return {
      day: DAY_KEYS.includes(day) ? day : null,
      minutes: Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : null,
    };
  } catch {
    const day = DAY_KEYS[date.getDay()];
    return { day, minutes: date.getHours() * 60 + date.getMinutes() };
  }
}

/**
 * True when the agent may reply right now.
 * Accepts a normalized policy or a raw ai_settings row.
 * Overnight windows (end <= start) wrap past midnight and count as open.
 */
function isWithinWorkingHours(input, now = new Date()) {
  const policy = normalizePolicy(input);
  if (!policy.workingHoursEnabled || !policy.workingHours) return true;
  const { day, minutes } = zonedClock(now, policy.workingHours.timezone || policy.timezone);
  if (!day || minutes === null) return true;
  const today = policy.workingHours[day];
  if (!today) return true;
  if (!today.enabled) return false;
  const start = minutesOfDay(today.start);
  const end = minutesOfDay(today.end);
  if (start === null || end === null) return true;
  if (start === end) return true;
  return start < end ? minutes >= start && minutes <= end : minutes >= start || minutes <= end;
}

/** Reads the raw ai_settings row (public schema). Never throws. */
async function readPolicyRow(companyId, prisma) {
  if (!companyId) return null;
  const db = prisma || getSharedPrismaClient();
  if (!db?.aiSetting?.findUnique) return null;
  try {
    return await db.aiSetting.findUnique({ where: { companyId } });
  } catch (error) {
    console.warn('⚠️ [AI-REPLY-POLICY] Failed to read ai_settings:', error.message);
    return null;
  }
}

async function getReplyPolicy(companyId, prisma = null) {
  const row = await readPolicyRow(companyId, prisma);
  if (!row) return { ...DEFAULTS, workingHours: null };
  return normalizePolicy(row);
}

/** Minutes the agent must stay silent after a human reply (0 = never pause). */
async function getHumanPauseMinutes(companyId, prisma = null) {
  return (await getReplyPolicy(companyId, prisma)).humanPauseMinutes;
}

/**
 * Applies the human-takeover rule to a conversation metadata blob.
 *
 * @returns {{meta: object, paused: boolean, pauseMinutes: number,
 *            pausedUntil: string|null, disableAi: boolean, resumeAi: boolean}}
 */
function buildHumanReplyMetadata(meta, pauseMinutes, { senderId = null, senderName = null, now = Date.now() } = {}) {
  const next = { ...(meta || {}) };
  next.lastHumanReplyAt = new Date(now).toISOString();
  if (senderId) next.lastHumanSenderId = String(senderId);
  if (senderName) next.lastHumanSenderName = String(senderName);

  const minutes = clampHumanPauseMinutes(pauseMinutes);

  if (minutes > 0) {
    const target = now + minutes * 60 * 1000;
    const existing = Date.parse(next.aiPausedUntil || '');
    const until = Number.isFinite(existing) && existing > target ? existing : target;
    next.aiPausedUntil = new Date(until).toISOString();
    next.aiPauseSource = 'human_reply';
    return {
      meta: next,
      paused: true,
      pauseMinutes: minutes,
      pausedUntil: next.aiPausedUntil,
      disableAi: true,
      resumeAi: false,
    };
  }

  // Pause disabled: drop a pause this same rule created earlier, nothing else.
  const wasHumanPaused = next.aiPauseSource === 'human_reply';
  if (wasHumanPaused) {
    delete next.aiPausedUntil;
    delete next.aiPauseSource;
  }
  return {
    meta: next,
    paused: false,
    pauseMinutes: 0,
    pausedUntil: null,
    disableAi: false,
    resumeAi: wasHumanPaused,
  };
}

/** Validation for the PUT endpoint. Returns {ok, value} or {ok:false, error}. */
function sanitizePolicyInput(body) {
  const input = body && typeof body === 'object' ? body : {};
  const value = {};
  if (input.replyDelaySeconds !== undefined) {
    const seconds = Number(input.replyDelaySeconds);
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > MAX_REPLY_DELAY_SECONDS) {
      return { ok: false, error: `replyDelaySeconds must be between 0 and ${MAX_REPLY_DELAY_SECONDS}` };
    }
    value.replyDelaySeconds = Math.round(seconds);
  }
  if (input.humanPauseMinutes !== undefined) {
    const minutes = Number(input.humanPauseMinutes);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > MAX_HUMAN_PAUSE_MINUTES) {
      return { ok: false, error: `humanPauseMinutes must be between 0 and ${MAX_HUMAN_PAUSE_MINUTES}` };
    }
    value.humanPauseMinutes = Math.round(minutes);
  }
  if (input.workingHoursEnabled !== undefined) {
    value.workingHoursEnabled = input.workingHoursEnabled === true;
  }
  if (input.workingHours !== undefined) {
    if (input.workingHours !== null && typeof input.workingHours !== 'object') {
      return { ok: false, error: 'Invalid workingHours shape' };
    }
    value.workingHours = input.workingHours === null ? null : normalizeWorkingHours(input.workingHours);
    if (input.workingHours !== null && !value.workingHours) {
      return { ok: false, error: 'Invalid workingHours shape' };
    }
  }
  return { ok: true, value };
}

module.exports = {
  DEFAULT_REPLY_DELAY_SECONDS,
  DEFAULT_HUMAN_PAUSE_MINUTES,
  MAX_REPLY_DELAY_SECONDS,
  MAX_HUMAN_PAUSE_MINUTES,
  DEFAULT_TIMEZONE,
  DAY_KEYS,
  DEFAULTS,
  normalizePolicy,
  normalizeWorkingHours,
  isWithinWorkingHours,
  getReplyPolicy,
  getHumanPauseMinutes,
  buildHumanReplyMetadata,
  sanitizePolicyInput,
};
