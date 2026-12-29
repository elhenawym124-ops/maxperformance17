'use strict';

/**
 * AI reply policy — the timing knobs behind the Channel Routing screen.
 *
 * Decides WHEN the agent answers, not WHICH agent answers. Every routing row
 * (Messenger, WhatsApp, Instagram, Telegram, Web chat, studios) has its own
 * entry; a channel without an entry inherits the company defaults:
 *  - replyDelaySeconds : merge rapid-fire customer messages before replying
 *  - humanPauseMinutes : a teammate replied -> stay silent for N minutes, then resume
 *  - followUpMinutes   : while silent, if the customer writes again and the team
 *                        still hasn't answered N minutes after the human reply,
 *                        the agent takes the conversation back (0 = never)
 *  - workingHours      : per-day open/close window (empty = 24/7)
 *
 * Stored on public.ai_settings: `replyDelaySeconds` / `humanPauseMinutes` /
 * `workingHoursEnabled` / `workingHours` are the company defaults, and
 * `channelReplyPolicy` is a JSON map of per-channel overrides. The defaults
 * reproduce the original hardcoded behaviour (5s merge, 2h pause, 24/7) so
 * nothing changes for a merchant who never touches these knobs.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');

const DEFAULT_REPLY_DELAY_SECONDS = 5;
const DEFAULT_HUMAN_PAUSE_MINUTES = 120;
const DEFAULT_FOLLOW_UP_MINUTES = 0;
const MAX_REPLY_DELAY_SECONDS = 120;
const MAX_HUMAN_PAUSE_MINUTES = 10080; // 7 days
const MAX_FOLLOW_UP_MINUTES = 1440; // 24 hours
const DEFAULT_TIMEZONE = 'Africa/Cairo';
const DAY_KEYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Routing keys — must match CHANNELS in the Channel Routing screen. */
const CHANNEL_KEYS = [
  'MESSENGER',
  'WHATSAPP',
  'INSTAGRAM',
  'TELEGRAM',
  'WEB_CHAT',
  'DASHBOARD',
  'MARKETING_STUDIO',
  'INVENTORY_STUDIO',
];

const CHANNEL_ALIASES = {
  facebook: 'MESSENGER',
  fb: 'MESSENGER',
  messenger: 'MESSENGER',
  facebook_messenger: 'MESSENGER',
  whatsapp: 'WHATSAPP',
  wa: 'WHATSAPP',
  instagram: 'INSTAGRAM',
  ig: 'INSTAGRAM',
  telegram: 'TELEGRAM',
  tg: 'TELEGRAM',
  web_chat: 'WEB_CHAT',
  webchat: 'WEB_CHAT',
  'web-chat': 'WEB_CHAT',
  widget: 'WEB_CHAT',
  site: 'WEB_CHAT',
  chat: 'DASHBOARD',
  dashboard: 'DASHBOARD',
  merchant: 'DASHBOARD',
  marketing: 'MARKETING_STUDIO',
  marketing_studio: 'MARKETING_STUDIO',
  'marketing-studio': 'MARKETING_STUDIO',
  inventory: 'INVENTORY_STUDIO',
  inventory_studio: 'INVENTORY_STUDIO',
  'inventory-studio': 'INVENTORY_STUDIO',
};

const DEFAULTS = Object.freeze({
  replyDelaySeconds: DEFAULT_REPLY_DELAY_SECONDS,
  humanPauseMinutes: DEFAULT_HUMAN_PAUSE_MINUTES,
  followUpMinutes: DEFAULT_FOLLOW_UP_MINUTES,
  workingHoursEnabled: false,
  workingHours: null,
  timezone: DEFAULT_TIMEZONE,
});

function normalizeChannelKey(channel) {
  const key = String(channel || '').trim().toLowerCase();
  if (!key) return null;
  return CHANNEL_ALIASES[key] || key.toUpperCase();
}

function toInt(value, fallback, min, max) {
  const parsed = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(Math.round(parsed), min), max);
}

function clampReplyDelaySeconds(value, fallback = DEFAULT_REPLY_DELAY_SECONDS) {
  return toInt(value, fallback, 0, MAX_REPLY_DELAY_SECONDS);
}

function clampHumanPauseMinutes(value, fallback = DEFAULT_HUMAN_PAUSE_MINUTES) {
  return toInt(value, fallback, 0, MAX_HUMAN_PAUSE_MINUTES);
}

function clampFollowUpMinutes(value, fallback = DEFAULT_FOLLOW_UP_MINUTES) {
  return toInt(value, fallback, 0, MAX_FOLLOW_UP_MINUTES);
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

/** Normalizes whatever sits in the DB into the company-default policy shape. */
function normalizePolicy(row) {
  const workingHours = normalizeWorkingHours(row?.workingHours);
  return {
    replyDelaySeconds: clampReplyDelaySeconds(row?.replyDelaySeconds),
    humanPauseMinutes: clampHumanPauseMinutes(row?.humanPauseMinutes),
    followUpMinutes: clampFollowUpMinutes(row?.followUpMinutes),
    workingHoursEnabled: row?.workingHoursEnabled === true && workingHours !== null,
    workingHours,
    timezone: workingHours?.timezone || DEFAULT_TIMEZONE,
  };
}

/** Raw per-channel override map ({ MESSENGER: {...} }) from the JSON column. */
function parseChannelPolicyMap(raw) {
  const parsed = parseJsonObject(raw);
  if (!parsed) return {};
  const out = {};
  for (const [key, entry] of Object.entries(parsed)) {
    const channel = normalizeChannelKey(key);
    const normalizedEntry = parseJsonObject(entry);
    if (!channel || !normalizedEntry) continue;
    out[channel] = normalizedEntry;
  }
  return out;
}

/**
 * Effective policy for one routing row: channel override on top of company defaults.
 * @returns {{channel:string|null, replyDelaySeconds:number, humanPauseMinutes:number,
 *            followUpMinutes:number, workingHoursEnabled:boolean, workingHours:object|null,
 *            timezone:string, isCustom:boolean}}
 */
function resolveChannelPolicy(row, channel) {
  const base = normalizePolicy(row);
  const key = normalizeChannelKey(channel);
  const override = key ? parseChannelPolicyMap(row?.channelReplyPolicy)[key] : null;
  if (!override) {
    return { channel: key, ...base, isCustom: false };
  }
  const workingHours = override.workingHours !== undefined
    ? normalizeWorkingHours(override.workingHours)
    : base.workingHours;
  return {
    channel: key,
    replyDelaySeconds: clampReplyDelaySeconds(override.replyDelaySeconds, base.replyDelaySeconds),
    humanPauseMinutes: clampHumanPauseMinutes(override.humanPauseMinutes, base.humanPauseMinutes),
    followUpMinutes: clampFollowUpMinutes(override.followUpMinutes, base.followUpMinutes),
    workingHoursEnabled: (override.workingHoursEnabled === undefined ? base.workingHoursEnabled : override.workingHoursEnabled === true)
      && workingHours !== null,
    workingHours,
    timezone: workingHours?.timezone || base.timezone,
    isCustom: true,
  };
}

/** Every routing row resolved at once — powers the Channel Routing screen. */
function resolveAllChannelPolicies(row) {
  const map = {};
  for (const channel of CHANNEL_KEYS) {
    map[channel] = resolveChannelPolicy(row, channel);
  }
  return map;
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
 * Accepts a normalized policy, a resolved channel policy, or a raw ai_settings row.
 * Overnight windows (end <= start) wrap past midnight and count as open.
 */
function isWithinWorkingHours(input, now = new Date()) {
  const isResolved = Boolean(input) && typeof input.workingHours === "object" && input.isCustom !== undefined;
  const policy = isResolved ? input : normalizePolicy(input);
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

/**
 * The single rule every inbound reply path asks: may the agent answer this
 * conversation right now, given a human reply paused it?
 *
 *  - no pause / pause expired          -> allowed
 *  - pause active, follow-up not due   -> blocked (retryAt tells when)
 *  - pause active, follow-up due       -> allowed + clearPause (agent takes over)
 */
function evaluateHumanPause({ meta, policy, now = Date.now() } = {}) {
  const pausedUntilMs = Date.parse(meta?.aiPausedUntil || '');
  if (!Number.isFinite(pausedUntilMs)) {
    return { blocked: false, reason: 'no_pause', clearPause: false, pausedUntil: null, retryAt: null };
  }
  if (pausedUntilMs <= now) {
    return {
      blocked: false,
      reason: 'pause_expired',
      clearPause: true,
      pausedUntil: new Date(pausedUntilMs).toISOString(),
      retryAt: null,
    };
  }

  const pausedUntil = new Date(pausedUntilMs).toISOString();
  const followUpMinutes = clampFollowUpMinutes(policy?.followUpMinutes);
  const humanRepliedAt = Date.parse(meta?.lastHumanReplyAt || '');

  if (followUpMinutes > 0 && Number.isFinite(humanRepliedAt)) {
    const dueAt = humanRepliedAt + followUpMinutes * 60 * 1000;
    if (now >= dueAt) {
      return {
        blocked: false,
        reason: 'follow_up_due',
        clearPause: true,
        pausedUntil,
        retryAt: null,
        followUpAt: new Date(dueAt).toISOString(),
      };
    }
    return {
      blocked: true,
      reason: 'paused',
      clearPause: false,
      pausedUntil,
      retryAt: new Date(dueAt).toISOString(),
    };
  }

  return { blocked: true, reason: 'paused', clearPause: false, pausedUntil, retryAt: pausedUntil };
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

/** Effective policy for one routing row (channel override > company default). */
async function getChannelPolicy(companyId, channel, prisma = null) {
  const row = await readPolicyRow(companyId, prisma);
  if (!row) return { channel: normalizeChannelKey(channel), ...DEFAULTS, workingHours: null, isCustom: false };
  return resolveChannelPolicy(row, channel);
}

/** Minutes the agent must stay silent after a human reply (0 = never pause). */
async function getHumanPauseMinutes(companyId, channel = null, prisma = null) {
  return (await getChannelPolicy(companyId, channel, prisma)).humanPauseMinutes;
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

/** Validation for the global PUT shape. Returns {ok, value} or {ok:false, error}. */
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
  if (input.followUpMinutes !== undefined) {
    const minutes = Number(input.followUpMinutes);
    if (!Number.isFinite(minutes) || minutes < 0 || minutes > MAX_FOLLOW_UP_MINUTES) {
      return { ok: false, error: `followUpMinutes must be between 0 and ${MAX_FOLLOW_UP_MINUTES}` };
    }
    value.followUpMinutes = Math.round(minutes);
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

/** Validation for one routing row. Returns {ok, value} or {ok:false, error}. */
function sanitizeChannelPolicyInput(body) {
  const result = sanitizePolicyInput(body);
  if (!result.ok) return result;
  return { ok: true, value: result.value };
}

// Meta's own answers put the page's address or phone between bidi isolates: "عنواننا هو \u2068...\u2069".
const META_TEMPLATE_RE = /^[^\u2068\n]{3,40}\u2068/;
const AUTO_REPLY_MIN_LENGTH = 15;
const AUTO_REPLY_MIN_SENT = 3;

/**
 * Was this page message sent by Meta's automation (welcome text, address, opening hours)
 * rather than by a teammate? Both arrive with the same Business Suite app_id, so the
 * text's own history decides: automation lands within 5 seconds of the customer's
 * message most of the time. Measured on production 2026-12-27: automatic texts 57-100%,
 * the fastest saved reply typed by staff 29%.
 * Unknown means a teammate: talking over one is worse than waiting for the pause.
 */
async function isAutomaticPageReply({ companyId, content, prisma = null }) {
  const text = String(content || '');
  if (META_TEMPLATE_RE.test(text)) return true;
  if (!companyId || text.trim().length < AUTO_REPLY_MIN_LENGTH) return false;
  try {
    const client = prisma || getSharedPrismaClient();
    const [row] = await client.$queryRaw`
      SELECT count(*)::int AS sent,
             (count(*) FILTER (WHERE EXISTS (
               SELECT 1 FROM messages c
               WHERE c."conversationId" = r."conversationId" AND c."isFromCustomer"
                 AND c."createdAt" BETWEEN r."createdAt" - interval '5 seconds' AND r."createdAt"
             )))::int AS instant
      FROM (
        SELECT m."conversationId", m."createdAt"
        FROM messages m JOIN conversations v ON v.id = m."conversationId"
        WHERE v."companyId" = ${companyId} AND m."isFromCustomer" = false
          AND m.content = ${text} AND m."createdAt" > now() - interval '7 days'
        ORDER BY m."createdAt" DESC
        LIMIT 50
      ) r`;
    return !!row && row.sent >= AUTO_REPLY_MIN_SENT && row.instant * 2 >= row.sent;
  } catch (error) {
    console.warn('⚠️ [AI-REPLY-POLICY] automatic reply check failed, treating it as staff:', error.message);
    return false;
  }
}

const MASS_MESSAGE_MIN_CHATS = 20;

/**
 * Is this page message one copy of a mass message sent from Facebook's own inbox,
 * rather than a teammate answering this customer? It reaches many chats at once, nearly
 * all of them silent, while a saved reply goes to people who just wrote.
 * Only the end of the text is compared: mass messages may open with the customer's name.
 * Measured on production 2026-12-29 over 7 days: mass texts reach 93-1512 chats in 30
 * minutes, 99-100% silent; busy saved replies reach at most 42 and 25% of those are silent.
 * The first copies, and a customer who wrote within the hour, still count as a teammate.
 */
async function isMassPageMessage({ companyId, conversationId, content, prisma = null }) {
  const text = String(content || '');
  if (!companyId || !conversationId || text.trim().length < AUTO_REPLY_MIN_LENGTH) return false;
  try {
    const client = prisma || getSharedPrismaClient();
    const [row] = await client.$queryRaw`
      SELECT count(*)::int AS sent,
             (count(*) FILTER (WHERE s.silent))::int AS silent,
             COALESCE(bool_and(s.silent) FILTER (WHERE s."conversationId" = ${conversationId}), false) AS "silentHere"
      FROM (
        SELECT r."conversationId", NOT EXISTS (
                 SELECT 1 FROM messages c
                 WHERE c."conversationId" = r."conversationId" AND c."isFromCustomer"
                   AND c."createdAt" BETWEEN r."createdAt" - interval '1 hour' AND r."createdAt"
               ) AS silent
        FROM (
          SELECT DISTINCT ON (m."conversationId") m."conversationId", m."createdAt"
          FROM messages m JOIN conversations v ON v.id = m."conversationId"
          WHERE m."createdAt" > now() - interval '30 minutes' AND m."isFromCustomer" = false
            AND v."companyId" = ${companyId} AND right(m.content, 40) = right(${text}::text, 40)
          ORDER BY m."conversationId", m."createdAt" DESC
        ) r
      ) s`;
    return !!row && row.sent >= MASS_MESSAGE_MIN_CHATS && row.silent >= row.sent * 0.8 && row.silentHere === true;
  } catch (error) {
    console.warn('⚠️ [AI-REPLY-POLICY] mass message check failed, treating it as staff:', error.message);
    return false;
  }
}

module.exports = {
  DEFAULT_REPLY_DELAY_SECONDS,
  DEFAULT_HUMAN_PAUSE_MINUTES,
  DEFAULT_FOLLOW_UP_MINUTES,
  MAX_REPLY_DELAY_SECONDS,
  MAX_HUMAN_PAUSE_MINUTES,
  MAX_FOLLOW_UP_MINUTES,
  DEFAULT_TIMEZONE,
  DAY_KEYS,
  CHANNEL_KEYS,
  DEFAULTS,
  normalizeChannelKey,
  normalizePolicy,
  normalizeWorkingHours,
  parseChannelPolicyMap,
  resolveChannelPolicy,
  resolveAllChannelPolicies,
  isWithinWorkingHours,
  evaluateHumanPause,
  getReplyPolicy,
  getChannelPolicy,
  getHumanPauseMinutes,
  buildHumanReplyMetadata,
  isAutomaticPageReply,
  isMassPageMessage,
  sanitizePolicyInput,
  sanitizeChannelPolicyInput,
};
