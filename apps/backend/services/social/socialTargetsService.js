/**
 * Aggregates the already-connected destinations of a company.
 * Read-only: it never creates connections, it only reflects what the
 * existing integrations (facebookPage / tiktokAccount / youTubeAccount /
 * telegramConfig / whatsAppSession) already have.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');

const PLATFORM_LABELS = {
  FACEBOOK: 'فيسبوك',
  INSTAGRAM: 'انستجرام',
  TIKTOK: 'تيك توك',
  YOUTUBE: 'يوتيوب',
  TELEGRAM: 'تلجرام',
  WHATSAPP: 'واتساب',
};

function block(platform, targets, reason = null) {
  return {
    platform,
    label: PLATFORM_LABELS[platform] || platform,
    available: targets.length > 0,
    reason: targets.length ? null : reason,
    targets,
  };
}

async function safe(promise, fallback) {
  try {
    return await promise;
  } catch (error) {
    console.warn('[SOCIAL-TARGETS]', error?.message || error);
    return fallback;
  }
}

async function listFacebook(db, companyId) {
  const pages = await safe(
    db.facebookPage.findMany({ where: { companyId }, orderBy: { connectedAt: 'asc' } }),
    []
  );
  return pages
    .filter((page) => page.pageId)
    .map((page) => ({
      ref: page.pageId,
      name: page.pageName || page.pageId,
      detail: page.instagramAccountName ? `IG: ${page.instagramAccountName}` : page.status || null,
    }));
}

async function listInstagram(db, companyId) {
  const pages = await safe(
    db.facebookPage.findMany({
      where: { companyId, instagramAccountId: { not: null } },
      orderBy: { connectedAt: 'asc' },
    }),
    []
  );
  return pages
    .filter((page) => page.instagramAccountId)
    .map((page) => ({
      ref: page.instagramAccountId,
      name: page.instagramAccountName || page.instagramAccountId,
      detail: page.pageName || null,
    }));
}

async function listTikTok(db, companyId) {
  const accounts = await safe(db.tikTokAccount.findMany({ where: { companyId } }), []);
  return accounts
    .filter((account) => account.openId)
    .map((account) => ({
      ref: account.openId,
      name: account.displayName || account.openId,
      detail: account.status || null,
    }));
}

async function listYouTube(db, companyId) {
  const accounts = await safe(db.youTubeAccount.findMany({ where: { companyId } }), []);
  return accounts
    .filter((account) => account.channelId)
    .map((account) => ({
      ref: account.channelId,
      name: account.channelTitle || account.channelId,
      detail: account.status || null,
    }));
}

async function listTelegram(db, companyId) {
  const [configs, groups] = await Promise.all([
    safe(db.telegramConfig.findMany({ where: { companyId, isActive: true, type: 'BOT' } }), []),
    safe(db.telegramGroup.findMany({ where: { companyId }, orderBy: { updatedAt: 'desc' } }), []),
  ]);

  const botConfig = configs.find((config) => config.botToken) || null;
  if (!botConfig) return [];

  return groups
    .filter((group) => group.telegramId)
    .map((group) => ({
      ref: `${botConfig.id}|${group.telegramId}`,
      name: group.title || group.telegramId,
      detail: group.type === 'CHANNEL' ? 'قناة' : group.type === 'GROUP' ? 'جروب' : group.type,
    }));
}

async function listWhatsApp(db, companyId) {
  const sessions = await safe(
    db.whatsAppSession.findMany({
      where: { companyId, status: 'CONNECTED' },
      orderBy: { isDefault: 'desc' },
    }),
    []
  );
  if (!sessions.length) return [];

  const sessionIds = sessions.map((session) => session.id);
  const groups = await safe(
    db.whatsAppContact.findMany({
      where: { sessionId: { in: sessionIds }, isGroup: true },
      orderBy: { lastMessageAt: 'desc' },
      take: 300,
    }),
    []
  );

  const targets = [];
  for (const session of sessions) {
    targets.push({
      ref: `${session.id}|${String(session.phoneNumber || '').replace(/\D/g, '')}@s.whatsapp.net`,
      name: `${session.name || 'واتساب'} (${session.phoneNumber || '—'})`,
      detail: 'رقم الشركة',
    });
  }
  for (const group of groups) {
    const session = sessions.find((item) => item.id === group.sessionId);
    targets.push({
      ref: `${group.sessionId}|${group.jid}`,
      name: group.name || group.jid,
      detail: `${session?.name || 'واتساب'} · جروب`,
    });
  }
  return targets;
}

const DEFAULT_REASONS = {
  FACEBOOK: 'لا توجد صفحة فيسبوك مربوطة',
  INSTAGRAM: 'لا يوجد حساب انستجرام احترافي مرتبط',
  TIKTOK: 'لا يوجد حساب تيك توك مرتبط',
  YOUTUBE: 'لا توجد قناة يوتيوب مربوطة',
  TELEGRAM: 'لا توجد قنوات أو جروبات تلجرام مسجلة',
  WHATSAPP: 'لا يوجد رقم واتساب متصل أو جروب متاح',
};

async function listTargets(companyId) {
  const db = getSharedPrismaClient();
  const [facebook, instagram, tiktok, youtube, telegram, whatsapp] = await Promise.all([
    listFacebook(db, companyId),
    listInstagram(db, companyId),
    listTikTok(db, companyId),
    listYouTube(db, companyId),
    listTelegram(db, companyId),
    listWhatsApp(db, companyId),
  ]);

  return [
    block('FACEBOOK', facebook, DEFAULT_REASONS.FACEBOOK),
    block('INSTAGRAM', instagram, DEFAULT_REASONS.INSTAGRAM),
    block('TIKTOK', tiktok, DEFAULT_REASONS.TIKTOK),
    block('YOUTUBE', youtube, DEFAULT_REASONS.YOUTUBE),
    block('TELEGRAM', telegram, DEFAULT_REASONS.TELEGRAM),
    block('WHATSAPP', whatsapp, DEFAULT_REASONS.WHATSAPP),
  ];
}

module.exports = { listTargets, PLATFORM_LABELS };
