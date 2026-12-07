/**
 * @module handoverSettingsService
 * @description Per-company routing for AI human handover: who receives
 * knowledge questions and conversation escalations, on which channels, and how
 * long to wait before the escalation is bumped.
 *
 * Stored in `company.settings.handover` (same JSON envelope as statusAlerts) so
 * no migration is required. Recipients reuse the exact shape understood by
 * `orderStatusAlertService.resolveAlertTargets`.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const {
  getCompanyTeamUsers,
  resolveActiveWhatsAppSession,
  resolveActiveTelegramConfig,
} = require('./orderStatusAlertService');

const VALID_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'ADMIN']);
const ALLOWED_RECIPIENT_KEYS = new Set(['roles', 'userIds', 'phones', 'telegramChatIds']);
const MAX_LIST_ITEMS = 30;
const MAX_SLA_MINUTES = 24 * 60;
const DEFAULT_RECIPIENTS = {
  roles: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'],
  userIds: [],
  phones: [],
  telegramChatIds: [],
};

const DEFAULT_HANDOVER_SETTINGS = {
  enabled: true,
  slaMinutes: 30,
  channels: { inApp: true, whatsapp: true, telegram: false },
  knowledge: { recipients: DEFAULT_RECIPIENTS },
  escalation: { recipients: DEFAULT_RECIPIENTS },
  updatedBy: null,
  updatedAt: null,
};

function normalizePhone(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 8 ? digits : '';
}

function normalizeStringList(rawList, { max = MAX_LIST_ITEMS } = {}) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    const value = String(item ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
    if (out.length >= max) break;
  }
  return out;
}

function normalizeRecipients(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  // A cleared list is a decision, not a missing value: when the owner unchecks
  // every role and saves, resurrecting the defaults made the save look ignored.
  const rolesProvided = Array.isArray(src.roles);
  const roles = normalizeStringList(src.roles, { max: 10 })
    .map((r) => r.toUpperCase())
    .filter((r) => VALID_ROLES.has(r));
  const phones = (Array.isArray(src.phones) ? src.phones : [])
    .map(normalizePhone)
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS);
  return {
    roles: rolesProvided ? Array.from(new Set(roles)) : [...DEFAULT_RECIPIENTS.roles],
    userIds: normalizeStringList(src.userIds),
    phones: Array.from(new Set(phones)),
    telegramChatIds: normalizeStringList(src.telegramChatIds),
  };
}

function normalizeSlaMinutes(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_HANDOVER_SETTINGS.slaMinutes;
  return Math.min(Math.round(num), MAX_SLA_MINUTES);
}

function normalizeHandoverSettings(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const channels = src.channels && typeof src.channels === 'object' ? src.channels : {};
  return {
    enabled: src.enabled === undefined ? true : Boolean(src.enabled),
    slaMinutes: normalizeSlaMinutes(src.slaMinutes),
    channels: {
      inApp: channels.inApp === undefined ? true : Boolean(channels.inApp),
      whatsapp: channels.whatsapp === undefined ? true : Boolean(channels.whatsapp),
      telegram: Boolean(channels.telegram),
    },
    knowledge: { recipients: normalizeRecipients(src.knowledge?.recipients) },
    escalation: { recipients: normalizeRecipients(src.escalation?.recipients) },
    updatedBy: src.updatedBy ? String(src.updatedBy) : null,
    updatedAt: src.updatedAt ? String(src.updatedAt) : null,
  };
}

function validateHandoverSettings(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { isValid: false, message: 'بيانات إعدادات التصعيد غير صالحة' };
  }
  for (const section of ['knowledge', 'escalation']) {
    const recipients = payload[section]?.recipients;
    if (recipients === undefined) continue;
    if (!recipients || typeof recipients !== 'object' || Array.isArray(recipients)) {
      return { isValid: false, message: `قسم ${section}: بيانات المستلمين غير صالحة` };
    }
    for (const key of Object.keys(recipients)) {
      if (!ALLOWED_RECIPIENT_KEYS.has(key)) {
        return { isValid: false, message: `قسم ${section}: مفتاح غير معروف (${key})` };
      }
    }
    for (const key of ['roles', 'userIds', 'phones', 'telegramChatIds']) {
      if (recipients[key] !== undefined && !Array.isArray(recipients[key])) {
        return { isValid: false, message: `قسم ${section}: ${key} لازم يكون قائمة` };
      }
    }
    if (Array.isArray(recipients.phones) && recipients.phones.length > 0) {
      const validPhones = recipients.phones.filter((p) => normalizePhone(p));
      if (validPhones.length !== recipients.phones.length) {
        return { isValid: false, message: `قسم ${section}: فيه رقم واتساب غير صالح` };
      }
    }
    if (Array.isArray(recipients.roles)) {
      const badRole = recipients.roles.find((r) => !VALID_ROLES.has(String(r || '').trim().toUpperCase()));
      if (badRole) {
        return { isValid: false, message: `قسم ${section}: دور غير مدعوم (${badRole})` };
      }
    }
  }
  if (payload.slaMinutes !== undefined) {
    const minutes = Number(payload.slaMinutes);
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > MAX_SLA_MINUTES) {
      return { isValid: false, message: 'المهلة لازم تكون بين دقيقة و 1440 دقيقة' };
    }
  }
  return { isValid: true };
}

function getPrisma(prismaOverride) {
  return prismaOverride || getSharedPrismaClient();
}

function parseCompanySettings(rawSettings) {
  if (!rawSettings) return {};
  if (typeof rawSettings === 'string') {
    try {
      const parsed = JSON.parse(rawSettings);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }
  return typeof rawSettings === 'object' ? rawSettings : {};
}

async function getHandoverSettings(companyId, prismaOverride = null) {
  if (!companyId) return normalizeHandoverSettings(null);
  try {
    const prisma = getPrisma(prismaOverride);
    const company = await prisma.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const companySettings = parseCompanySettings(company?.settings);
    return normalizeHandoverSettings(companySettings.handover);
  } catch (error) {
    console.warn('⚠️ [HANDOVER-SETTINGS] read failed:', error.message);
    return normalizeHandoverSettings(null);
  }
}

async function saveHandoverSettings(companyId, patch, userIdentifier = 'system', prismaOverride = null) {
  const prisma = getPrisma(prismaOverride);
  const nowIso = new Date().toISOString();
  const normalized = normalizeHandoverSettings({
    ...(patch || {}),
    updatedBy: userIdentifier,
    updatedAt: nowIso,
  });

  const persist = async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    const companySettings = parseCompanySettings(company?.settings);
    companySettings.handover = normalized;
    await tx.company.update({
      where: { id: companyId },
      data: { settings: JSON.stringify(companySettings) },
    });
  };

  if (typeof prisma.$transaction === 'function') {
    await prisma.$transaction(persist);
  } else {
    await persist(prisma);
  }
  return normalized;
}

async function getHandoverPageContext(companyId, prismaOverride = null) {
  const prisma = getPrisma(prismaOverride);
  const [settings, teamUsers, whatsappSession, telegramConfig] = await Promise.all([
    getHandoverSettings(companyId, prisma),
    getCompanyTeamUsers(companyId, prisma),
    resolveActiveWhatsAppSession(companyId, prisma),
    resolveActiveTelegramConfig(companyId, prisma),
  ]);
  return {
    settings,
    teamUsers,
    channels: {
      whatsapp: whatsappSession ? { connected: true, phoneNumber: whatsappSession.phoneNumber || null } : { connected: false },
      telegram: telegramConfig ? { connected: true, type: telegramConfig.type || 'BOT' } : { connected: false },
    },
  };
}

/** Human-readable question code carried in outbound messages: KQ-AB12. */
function buildQuestionCode(questionId) {
  const raw = String(questionId || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (!raw) return '';
  return `KQ-${raw.slice(-4)}`;
}

module.exports = {
  DEFAULT_HANDOVER_SETTINGS,
  VALID_ROLES,
  normalizePhone,
  normalizeRecipients,
  normalizeHandoverSettings,
  validateHandoverSettings,
  getHandoverSettings,
  saveHandoverSettings,
  getHandoverPageContext,
  buildQuestionCode,
  parseCompanySettings,
};
