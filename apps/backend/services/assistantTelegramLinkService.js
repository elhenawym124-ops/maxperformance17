/**
 * @module assistantTelegramLinkService
 * @description Links a company owner to their Telegram user ID on the company's Telegram bot,
 * so they can talk privately with the Agency Manager / AI Assistant directly from Telegram
 * (channel: TELEGRAM_ADMIN) with full verified `askingUserId` ownership.
 *
 * Stored inside `company.settings.assistantTelegramLinks` (zero Prisma migration required).
 */
const crypto = require('crypto');
const axios = require('axios');
const { getSharedPrismaClient } = require('./sharedDatabase');
const tenantContext = require('./tenantContext');
const { getJwtSecret } = require('../utils/jwtSecret');
const {
  encryptBotToken,
  decryptBotToken,
  isValidTelegramBotTokenFormat,
} = require('../utils/telegramTokenCrypto');

const CODE_MINUTES = 15;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LINK_TEXT = 'ربط المساعد';
const DEEP_LINK_RE = /^(?:\/start(?:@\w+)?\s+)?link_([A-Z0-9]{10})$/i;
const TEXT_LINK_RE = new RegExp(`^${LINK_TEXT}\\s+([A-Z0-9]{10})$`, 'i');

/** Stored in public.messages in place of the private reply so staff in the inbox cannot read cross-company data. */
const PRIVATE_REPLY_TEXT = '🔒 رد خاص من المساعد';

// Managers can write company settings, so a code or a link counts only when this service signed it.
const sign = (...parts) =>
  crypto.createHmac('sha256', getJwtSecret()).update(`assistant-telegram-link:${JSON.stringify(parts)}`).digest('base64url');
const hash = (companyId, userId, code) => sign('code', companyId, userId, String(code).toUpperCase());
const signLink = (companyId, userId, { configId, telegramId }) => sign('link', companyId, userId, configId, telegramId);
const isGenuine = (companyId, userId, entry) =>
  Boolean(entry?.telegramId && entry.signature) && entry.signature === signLink(companyId, userId, entry);
const newCode = () => Array.from({ length: 10 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
const refuse = (statusCode, message) => Object.assign(new Error(message), { statusCode });

function extractLinkCode(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;
  const deep = DEEP_LINK_RE.exec(raw);
  if (deep?.[1]) return deep[1].toUpperCase();
  const txt = TEXT_LINK_RE.exec(raw);
  if (txt?.[1]) return txt[1].toUpperCase();
  return null;
}

const isLinkPayload = (input) => Boolean(extractLinkCode(input));

function parseSettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object' && !Array.isArray(raw)) return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function getLinksMap(settings) {
  const map = settings?.assistantTelegramLinks;
  return map && typeof map === 'object' && !Array.isArray(map) ? { ...map } : {};
}

async function mutateCompanyLinks(prisma, companyId, mutator) {
  const apply = async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: companyId },
      select: { settings: true },
    });
    if (!company) return { changed: false, result: null };
    const settings = parseSettings(company.settings);
    const links = getLinksMap(settings);
    const outcome = await mutator(links, settings);
    if (outcome?.save !== false) {
      settings.assistantTelegramLinks = links;
      await tx.company.update({
        where: { id: companyId },
        data: { settings: JSON.stringify(settings) },
      });
    }
    return outcome;
  };

  if (typeof prisma.$transaction === 'function') {
    return prisma.$transaction(async (tx) => {
      if (typeof tx.$queryRaw === 'function') {
        try {
          await tx.$queryRaw`SELECT id FROM public.companies WHERE id = ${companyId} FOR UPDATE`;
        } catch {
          // Non-Postgres or mock prisma — proceed safely without row lock
        }
      }
      return apply(tx);
    });
  }
  return apply(prisma);
}

async function findActiveBot(companyId, prisma) {
  if (!prisma?.telegramConfig?.findFirst) return null;
  return prisma.telegramConfig.findFirst({
    where: { companyId, type: 'BOT', isActive: true, botToken: { not: null } },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, botToken: true, botUsername: true, botName: true, label: true },
  });
}

async function resolveBotUsername(bot, prisma) {
  const existing = String(bot?.botUsername || '').trim().replace(/^@/, '');
  if (existing) return existing;
  const token = decryptBotToken(bot?.botToken);
  if (!token) return null;
  try {
    const resp = await axios.get(`https://api.telegram.org/bot${token}/getMe`, { timeout: 8000 });
    const username = String(resp.data?.result?.username || '').trim().replace(/^@/, '');
    const botName = String(resp.data?.result?.first_name || '').trim() || bot.botName || null;
    if (username && prisma?.telegramConfig?.update) {
      await prisma.telegramConfig.update({
        where: { id: bot.id },
        data: { botUsername: username, ...(botName ? { botName } : {}) },
      }).catch(() => {});
    }
    return username || null;
  } catch {
    return null;
  }
}

async function verifyActiveOwner(prisma, userId, companyId) {
  if (!userId || !companyId || !prisma?.userCompany?.findFirst) return null;
  const membership = await prisma.userCompany.findFirst({
    where: {
      userId,
      companyId,
      isActive: true,
      role: 'OWNER',
      user: { isActive: true },
    },
    select: { userId: true },
  });
  return membership?.userId || null;
}

async function status({ userId, companyId, prisma = getSharedPrismaClient(), botService = null }) {
  const [company, bot] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } }),
    findActiveBot(companyId, prisma),
  ]);
  const links = getLinksMap(parseSettings(company?.settings));
  const entry = userId ? links[userId] : null;
  const linked = Boolean(userId && isGenuine(companyId, userId, entry));
  const botRunning = Boolean(bot && botService?.bots?.has?.(bot.id));
  const channelStatus = linked ? 'connected' : bot ? 'pending_owner_start' : 'disconnected';
  return {
    linked,
    telegramId: linked ? String(entry.telegramId) : null,
    username: linked ? (entry.username || null) : null,
    linkedAt: linked ? (entry.linkedAt || null) : null,
    hasBot: Boolean(bot),
    botUsername: bot?.botUsername ? String(bot.botUsername).replace(/^@/, '') : null,
    botName: bot?.botName || bot?.label || null,
    botRunning,
    channelStatus,
  };
}

/**
 * Owner-only in-chat guided Telegram setup:
 * 1) Validates the BotFather token live against Telegram `getMe`.
 * 2) Encrypts the token at rest (`enc:v1:...`) and saves/updates the company's bot config.
 * 3) Starts the bot & configures its webhook.
 * 4) Issues a one-time deep link so the owner can tap Start right from chat.
 * Never logs or returns the bot token.
 */
async function setupBotAndLink({
  userId,
  companyId,
  botToken = '',
  label = '',
  prisma = getSharedPrismaClient(),
  botService = null,
}) {
  const verifiedOwnerId = await verifyActiveOwner(prisma, userId, companyId);
  if (!verifiedOwnerId) {
    throw refuse(403, 'الربط الآمن لتليجرام متاح لمالك الشركة فقط.');
  }

  const cleanToken = String(botToken || '').trim();
  const cleanLabel = String(label || '').trim().slice(0, 80) || 'Official Bot';
  const activeBotService = botService || require('./TelegramBotService');

  if (cleanToken) {
    if (!isValidTelegramBotTokenFormat(cleanToken)) {
      throw Object.assign(
        new Error('صيغة توكن البوت غير صحيحة — انسخ التوكن كاملًا من @BotFather (مثال: 123456789:ABC...).'),
        { statusCode: 400, code: 'INVALID_BOT_TOKEN' },
      );
    }

    let me = null;
    try {
      const resp = await axios.get(`https://api.telegram.org/bot${cleanToken}/getMe`, { timeout: 8000 });
      if (resp.data?.ok && resp.data?.result?.username) {
        me = resp.data.result;
      }
    } catch {
      me = null;
    }

    if (!me) {
      throw Object.assign(
        new Error('توكن البوت غير صالح أو ملغى من تليجرام — راجع @BotFather وجرب تاني.'),
        { statusCode: 400, code: 'INVALID_BOT_TOKEN' },
      );
    }

    const botUsername = String(me.username || '').trim().replace(/^@/, '');
    const botName = String(me.first_name || '').trim() || cleanLabel;
    const encryptedToken = encryptBotToken(cleanToken);

    const existing = await prisma.telegramConfig.findFirst({
      where: { companyId, type: 'BOT' },
      orderBy: { updatedAt: 'desc' },
      select: { id: true },
    });

    let config = null;
    if (existing?.id) {
      config = await prisma.telegramConfig.update({
        where: { id: existing.id },
        data: {
          botToken: encryptedToken,
          botUsername,
          botName,
          label: cleanLabel,
          isActive: true,
        },
      });
    } else {
      config = await prisma.telegramConfig.create({
        data: {
          companyId,
          type: 'BOT',
          botToken: encryptedToken,
          botUsername,
          botName,
          label: cleanLabel,
          isActive: true,
        },
      });
    }

    if (activeBotService && typeof activeBotService.startBot === 'function') {
      await activeBotService.startBot(config.id, companyId, cleanToken);
    }
  }

  const currentStatus = await status({
    userId: verifiedOwnerId,
    companyId,
    prisma,
    botService: activeBotService,
  });

  if (!currentStatus.hasBot) {
    throw Object.assign(
      new Error('أدخل توكن البوت من @BotFather لإتمام الربط.'),
      { statusCode: 400, code: 'BOT_TOKEN_REQUIRED' },
    );
  }

  let linkInfo = null;
  if (!currentStatus.linked) {
    linkInfo = await start({ userId: verifiedOwnerId, companyId, prisma });
  }

  return {
    ...currentStatus,
    ...(linkInfo
      ? {
          url: linkInfo.url,
          manualCommand: linkInfo.manualCommand,
          expiresInMinutes: linkInfo.expiresInMinutes,
        }
      : {}),
  };
}

async function start({ userId, companyId, prisma = getSharedPrismaClient() }) {
  const bot = await findActiveBot(companyId, prisma);
  if (!bot) {
    throw refuse(
      409,
      'محتاج تربط بوت تليجرام للشركة الأول من إعدادات تليجرام (/settings/telegram) باستخدام توكن من @BotFather.'
    );
  }
  const botUsername = await resolveBotUsername(bot, prisma);
  if (!botUsername) {
    throw refuse(
      409,
      'تعذر قراءة اسم مستخدم بوت تليجرام — تأكد إن التوكن صحيح والبوت نشط في إعدادات تليجرام (/settings/telegram).'
    );
  }

  const code = newCode();
  const expiresAt = new Date(Date.now() + CODE_MINUTES * 60 * 1000).toISOString();

  await mutateCompanyLinks(prisma, companyId, (links) => {
    links[userId] = {
      companyId,
      configId: bot.id,
      codeHash: hash(companyId, userId, code),
      codeExpiresAt: expiresAt,
      telegramId: null,
      username: null,
      linkedAt: null,
    };
    return { save: true };
  });

  return {
    url: `https://t.me/${encodeURIComponent(botUsername)}?start=link_${code}`,
    botUsername,
    code,
    manualCommand: `${LINK_TEXT} ${code}`,
    expiresInMinutes: CODE_MINUTES,
  };
}

async function unlink({ userId, companyId, prisma = getSharedPrismaClient() }) {
  await mutateCompanyLinks(prisma, companyId, (links) => {
    if (!links[userId]) return { save: false };
    delete links[userId];
    return { save: true };
  });
  return { unlinked: true };
}

/**
 * Confirm an inbound Telegram `/start link_<CODE>` or `ربط المساعد <CODE>`.
 * Returns true if linked, false if code invalid/expired or user is no longer an active owner.
 */
async function confirm({ companyId, configId, telegramId, username = null, text, prisma = getSharedPrismaClient() }) {
  const code = extractLinkCode(text);
  const tgId = String(telegramId || '').trim();
  if (!code || !tgId || !companyId) return false;

  const now = Date.now();
  let matchedUserId = null;

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  const initialLinks = getLinksMap(parseSettings(company?.settings));
  for (const [uid, entry] of Object.entries(initialLinks)) {
    if (!entry?.codeHash || entry.codeHash !== hash(companyId, uid, code)) continue;
    if (configId && entry.configId && entry.configId !== configId) continue;
    const exp = entry.codeExpiresAt ? new Date(entry.codeExpiresAt).getTime() : 0;
    if (!Number.isFinite(exp) || exp <= now) continue;
    matchedUserId = uid;
    break;
  }
  if (!matchedUserId) return false;

  const verifiedOwnerId = await verifyActiveOwner(prisma, matchedUserId, companyId);
  if (!verifiedOwnerId) return false;

  const outcome = await mutateCompanyLinks(prisma, companyId, (links) => {
    const current = links[verifiedOwnerId];
    if (!current || current.codeHash !== hash(companyId, verifiedOwnerId, code)) return { save: false, ok: false };
    const exp = current.codeExpiresAt ? new Date(current.codeExpiresAt).getTime() : 0;
    if (!Number.isFinite(exp) || exp <= Date.now()) return { save: false, ok: false };

    // One Telegram account -> one user in this company (newest proof wins)
    for (const [otherUid, otherEntry] of Object.entries(links)) {
      if (otherUid !== verifiedOwnerId && String(otherEntry?.telegramId || '') === tgId) {
        delete links[otherUid];
      }
    }

    const link = { configId: configId || current.configId || null, telegramId: tgId };
    links[verifiedOwnerId] = {
      companyId,
      ...link,
      signature: signLink(companyId, verifiedOwnerId, link),
      username: username ? String(username).replace(/^@/, '') : null,
      linkedAt: new Date().toISOString(),
      codeHash: null,
      codeExpiresAt: null,
    };
    return { save: true, ok: true };
  });

  return Boolean(outcome?.ok);
}

/**
 * Resolve the verified owner userId for an inbound Telegram message, while they still own the company.
 */
async function linkedOwner({ companyId, configId, telegramId, prisma = getSharedPrismaClient() }) {
  const tgId = String(telegramId || '').trim();
  if (!tgId || !companyId || !prisma?.company?.findUnique) return null;

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
  const links = getLinksMap(parseSettings(company?.settings));

  let candidateUserId = null;
  for (const [uid, entry] of Object.entries(links)) {
    if (!entry || String(entry.telegramId || '') !== tgId || !isGenuine(companyId, uid, entry)) continue;
    if (configId && entry.configId && entry.configId !== configId) continue;
    candidateUserId = uid;
    break;
  }
  if (!candidateUserId) return null;

  return verifyActiveOwner(prisma, candidateUserId, companyId);
}

/**
 * Pick the best active AI agent for an owner chatting over TELEGRAM_ADMIN.
 * Prefers an agent explicitly configured for `telegram_admin`, then `AGENCY_MANAGER`, then `EXECUTIVE_ASSISTANT`.
 */
async function resolveOwnerAgentId(companyId, prisma = getSharedPrismaClient()) {
  if (!companyId || typeof prisma?.$queryRaw !== 'function') return null;
  try {
    const rows = await prisma.$queryRaw`
      SELECT id, role, channels
      FROM ai.agents
      WHERE company_id = ${companyId} AND status = 'ACTIVE'
      ORDER BY created_at ASC
    `;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const hasChannel = (row, ch) => {
      const list = Array.isArray(row.channels) ? row.channels : [];
      return list.some((c) => String(c || '').toLowerCase() === ch);
    };
    const explicit = rows.find((r) => hasChannel(r, 'telegram_admin'));
    if (explicit?.id) return String(explicit.id);
    const agencyMgr = rows.find((r) => String(r.role || '').toUpperCase() === 'AGENCY_MANAGER');
    if (agencyMgr?.id) return String(agencyMgr.id);
    const execAsst = rows.find((r) => String(r.role || '').toUpperCase() === 'EXECUTIVE_ASSISTANT');
    if (execAsst?.id) return String(execAsst.id);
    return null;
  } catch {
    return null;
  }
}

const everyCompany = (work) => (args) =>
  typeof tenantContext?.bypass === 'function' ? tenantContext.bypass(() => work(args)) : work(args);

module.exports = {
  PRIVATE_REPLY_TEXT,
  LINK_TEXT,
  extractLinkCode,
  isLinkPayload,
  resolveOwnerAgentId,
  status: everyCompany(status),
  start: everyCompany(start),
  unlink: everyCompany(unlink),
  confirm: everyCompany(confirm),
  linkedOwner: everyCompany(linkedOwner),
  setupBotAndLink: everyCompany(setupBotAndLink),
  verifyActiveOwner: everyCompany(({ userId, companyId, prisma = getSharedPrismaClient() }) =>
    verifyActiveOwner(prisma, userId, companyId)
  ),
};
