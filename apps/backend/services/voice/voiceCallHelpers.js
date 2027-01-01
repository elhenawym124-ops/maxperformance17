/**
 * Voice Call Helpers
 * Normalization, calling window verification, and secure DB-backed credentials resolution.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');

const DEFAULT_SETTINGS = {
  enabled: false,
  startHour: 10,
  endHour: 22,
};

/**
 * The one on/off switch of the calls. `enabled` alone is not enough: an older card saved it as true for
 * everyone, when it switched nothing. Turning the switch on now also saves the provider.
 */
const callsEnabled = (voiceSettings) => voiceSettings?.enabled === true && voiceSettings.provider === 'VAPI';

/**
 * Standardize telephone numbers to E.164 international format (+20... / +966...)
 */
function normalizeCallingPhone(phone, defaultCountryCode = '20') {
  if (!phone) return '';
  let cleaned = String(phone).trim().replace(/[^\d+]/g, '');
  if (cleaned.startsWith('+')) return cleaned;

  if (cleaned.startsWith('00')) {
    return `+${cleaned.substring(2)}`;
  }
  // Egyptian mobile format: 01xxxxxxxxx (11 digits)
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    return `+20${cleaned.substring(1)}`;
  }
  // Saudi mobile format: 05xxxxxxxx (10 digits)
  if (/^05\d{8}$/.test(cleaned)) {
    return `+966${cleaned.substring(1)}`;
  }
  if (!cleaned.startsWith(defaultCountryCode)) {
    return `+${defaultCountryCode}${cleaned}`;
  }
  return `+${cleaned}`;
}

/** The hour on the customer's clock. The server's own clock is UTC. */
const hourIn = (date, timezone) => (timezone
  ? Number(new Intl.DateTimeFormat('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).format(date))
  : date.getHours());

/**
 * Check if current time falls within allowed calling window
 */
function isCallingWindowPermitted(settings = {}, now = new Date()) {
  const currentHour = hourIn(now, settings.timezone);
  const startHour = settings.startHour ?? DEFAULT_SETTINGS.startHour;
  const endHour = settings.endHour ?? DEFAULT_SETTINGS.endHour;

  if (startHour === endHour) {
    return false;
  }

  if (startHour < endHour) {
    return currentHour >= startHour && currentHour < endHour;
  }
  return currentHour >= startHour || currentHour < endHour;
}

/**
 * Calculate the next Date when the calling window opens
 */
function nextWindowStart(settings = {}, now = new Date()) {
  const startHour = settings.startHour ?? DEFAULT_SETTINGS.startHour;
  const endHour = settings.endHour ?? DEFAULT_SETTINGS.endHour;

  if (isCallingWindowPermitted(settings, now)) {
    return new Date(now.getTime());
  }

  const next = new Date(now.getTime());
  next.setMinutes(0, 0, 0);

  if (startHour === endHour) {
    // Zero window: schedule for tomorrow at startHour
    next.setDate(next.getDate() + 1);
    next.setHours(startHour);
    return next;
  }

  do {
    next.setTime(next.getTime() + 60 * 60 * 1000);
  } while (!isCallingWindowPermitted(settings, next));

  return next;
}

/**
 * What a real call needs: the provider's key and the number we call from. Null while either is missing.
 * Only a key of this very company counts. A platform key would let every merchant call at our expense.
 */
async function resolveRealCalling(companyId) {
  const prisma = getSharedPrismaClient();
  const [company, key] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } }),
    prisma.aiKey.findFirst({
      where: { companyId, isActive: true, name: { contains: 'vapi', mode: 'insensitive' } },
      orderBy: { priority: 'asc' },
      select: { apiKey: true },
    }),
  ]);
  const settings = typeof company?.settings === 'string' ? JSON.parse(company.settings || '{}') : (company?.settings || {});
  const phoneNumberId = settings.voiceSettings?.phoneNumberId;
  return key?.apiKey && phoneNumberId ? { apiKey: key.apiKey, phoneNumberId } : null;
}

module.exports = {
  DEFAULT_SETTINGS,
  callsEnabled,
  normalizeCallingPhone,
  isCallingWindowPermitted,
  nextWindowStart,
  resolveRealCalling,
};
