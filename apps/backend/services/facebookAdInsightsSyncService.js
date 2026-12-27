/**
 * Keeps facebook_ad_insights filled: one row per ad per day, for the last 30 days.
 * The media buyer agent and the dashboard's decisions read these rows and nothing else.
 */
const { getSharedPrismaClient } = require('./sharedDatabase');
const { readSettings } = require('../utils/facebookAdAccountVisibility');
const { describeSyncProblem } = require('../utils/facebookAdSyncProblem');
const { buildInsightPersistenceData } = require('../controller/facebookAds/_shared/insightsHelpers');

const WINDOW_DAYS = 30;
const CREATE_CHUNK = 1000;

const dayIn = (timeZone, date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);

/** The last 30 days as the ad account counts them: Meta reports in the account's own timezone. */
function lastDays(timezone, now = new Date()) {
  let until;
  try {
    until = dayIn(timezone || 'Africa/Cairo', now);
  } catch {
    until = dayIn('Africa/Cairo', now);
  }
  const since = new Date(until);
  since.setUTCDate(since.getUTCDate() - (WINDOW_DAYS - 1));
  return { since: since.toISOString().slice(0, 10), until };
}

/**
 * Replaces the saved days of these ads with what Meta reports now. Replacing also clears rows an older
 * version saved with the total of a whole period on its first day, which counted the same spend again.
 */
async function replaceDailyInsights(prisma, { adIds, rows, since, until }) {
  if (!adIds.length) return 0;
  const data = rows.map(({ adId, insight }) => ({
    adId,
    date: new Date(insight.date_start),
    ...buildInsightPersistenceData(insight),
  }));
  await prisma.$transaction(async (tx) => {
    await tx.facebookAdInsight.deleteMany({
      where: { adId: { in: adIds }, date: { gte: new Date(since), lte: new Date(until) } },
    });
    for (let i = 0; i < data.length; i += CREATE_CHUNK) {
      await tx.facebookAdInsight.createMany({ data: data.slice(i, i + CREATE_CHUNK), skipDuplicates: true });
    }
  }, { timeout: 60000 });
  return data.length;
}

/** Notes a time on the ad account, without overwriting a change someone else made to its settings meanwhile. */
async function noteOnAccount(prisma, accountRowId, note) {
  const account = await prisma.facebookAdAccount.findUnique({ where: { id: accountRowId }, select: { settings: true } });
  if (!account) return;
  await prisma.facebookAdAccount.updateMany({
    where: { id: accountRowId, settings: account.settings },
    data: { settings: JSON.stringify({ ...readSettings(account.settings), ...note }) },
  });
}

/** Keeps why an account could not be synced. The next sync that works clears it. */
async function noteSyncProblem(companyId, accountId, error) {
  const number = String(accountId || '').replace(/^act_/, '');
  if (!number) return;
  const prisma = getSharedPrismaClient();
  const account = await prisma.facebookAdAccount.findFirst({
    where: { companyId, accountId: { in: [number, `act_${number}`] } },
    select: { id: true },
  });
  if (account) await noteOnAccount(prisma, account.id, { syncProblem: describeSyncProblem(error) });
}

/** Saves the last 30 days of every ad in the account. Ads not saved here yet are left out: sync the structure first. */
async function syncAccountInsights({ companyId, adAccount, adsService, now = new Date() }) {
  const prisma = getSharedPrismaClient();
  const range = lastDays(adAccount.timezone, now);
  const accountId = String(adAccount.accountId).replace(/^act_/, '');
  const result = await adsService.getDailyAdInsights(`act_${accountId}`, range);
  if (!result.success) return result;

  const metaAdIds = [...new Set(result.data.map((insight) => insight.ad_id))];
  const savedAds = await prisma.facebookAd.findMany({
    where: { companyId, facebookAdId: { in: metaAdIds } },
    select: { id: true, facebookAdId: true },
  });
  // An ad saved twice keeps its numbers on one row, or they would count twice.
  const adIdByMetaId = new Map(savedAds.map((ad) => [ad.facebookAdId, ad.id]));
  const saved = await replaceDailyInsights(prisma, {
    adIds: savedAds.map((ad) => ad.id),
    rows: result.data
      .filter((insight) => adIdByMetaId.has(insight.ad_id))
      .map((insight) => ({ adId: adIdByMetaId.get(insight.ad_id), insight })),
    ...range,
  });
  await noteOnAccount(prisma, adAccount.id, { insightsSyncedAt: now.toISOString(), syncProblem: undefined });
  const unknownAds = metaAdIds.length - adIdByMetaId.size;
  if (unknownAds) console.warn(`⚠️ [ADS-INSIGHTS] ${companyId}: ${unknownAds} ads with numbers are not saved here`);
  return { success: true, saved, unknownAds, ...range };
}

/** A new sync day starts at 5:00 in Cairo, so the numbers are ready before the morning reviews. */
const syncDay = (date) => dayIn('Africa/Cairo', new Date(new Date(date).getTime() - 5 * 60 * 60 * 1000));

const HEALTH_NOTIFY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/**
 * Periodic health audit after daily account sync: persists latest health summary on
 * the account and creates at most one deduplicated in-app notification per 24h when
 * actionable issues exist (sync error, missing scopes, 0 campaigns, or unsaved active accounts).
 */
async function auditAndNotifyAccountHealth(prisma, account, now = new Date()) {
  if (!prisma?.company?.findUnique) return;
  try {
    const { collectAdsConnectionHealth } = require('../controller/facebookAds/accounts');
    const health = await collectAdsConnectionHealth(account.companyId);
    const actionable = (health.alerts || []).filter(
      (a) => a.severity === 'high' || a.code === 'ACTIVE_ACCOUNT_NO_CAMPAIGNS' || (a.code === 'UNSAVED_AD_ACCOUNTS' && a.activeUnsavedCount > 0),
    );

    const freshRow = await prisma.facebookAdAccount.findUnique({
      where: { id: account.id },
      select: { settings: true },
    });
    const currentSettings = readSettings(freshRow?.settings);
    const lastNotifiedAt = currentSettings.healthNotifiedAt ? new Date(currentSettings.healthNotifiedAt).getTime() : 0;
    const shouldNotify =
      actionable.length > 0 &&
      (!lastNotifiedAt || now.getTime() - lastNotifiedAt >= HEALTH_NOTIFY_COOLDOWN_MS);

    await noteOnAccount(prisma, account.id, {
      healthCheckedAt: now.toISOString(),
      healthAlertsCount: actionable.length,
      ...(shouldNotify ? { healthNotifiedAt: now.toISOString() } : {}),
    });

    if (shouldNotify && prisma.notification && typeof prisma.notification.create === 'function') {
      const summaryLines = actionable.slice(0, 3).map((a) => `• ${a.message}`).join('\n');
      await prisma.notification.create({
        data: {
          companyId: account.companyId,
          type: 'FACEBOOK_ADS_HEALTH',
          title: 'تنبيه صحة ربط إعلانات Meta',
          message: summaryLines,
          data: {
            accountId: account.accountId,
            alerts: actionable.slice(0, 5),
            checkedAt: now.toISOString(),
          },
        },
      });
    }
  } catch (healthErr) {
    console.warn(`⚠️ [ADS-HEALTH] ${account.companyId}: ${String(healthErr.message).slice(0, 160)}`);
  }
}

/** Every company's active ad account that was not tried yet today: campaigns, ads, then their numbers. */
async function syncDueAccounts({ limit = 25, now = new Date() } = {}) {
  const prisma = getSharedPrismaClient();
  const accounts = await prisma.facebookAdAccount.findMany({
    where: { isActive: true, company: { isActive: true } },
    select: { id: true, companyId: true, accountId: true, settings: true },
  });
  const due = accounts
    .filter(({ settings }) => {
      const { hidden, insightsTriedAt } = readSettings(settings);
      return hidden !== true && !(insightsTriedAt && syncDay(insightsTriedAt) === syncDay(now));
    })
    .slice(0, limit);

  const { syncFromFacebook } = require('../controller/facebookAds/sync');
  const tenantContext = require('./tenantContext');
  const outcome = { due: due.length, synced: 0, failed: 0 };
  for (const account of due) {
    try {
      // Noted before the work, so an account that keeps failing is tried once a day and not every tick.
      await noteOnAccount(prisma, account.id, { insightsTriedAt: now.toISOString() });
      const res = { status() { return this; }, json(body) { this.body = body; return this; } };
      await tenantContext.run(account.companyId, async () => {
        try {
          await syncFromFacebook({ user: { companyId: account.companyId }, body: { adAccountId: account.accountId } }, res);
        } finally {
          await auditAndNotifyAccountHealth(prisma, account, now);
        }
      });
      if (!res.body?.meta?.insights?.success) throw new Error(JSON.stringify(res.body?.meta?.insights?.error || res.body?.error || 'no answer'));
      outcome.synced += 1;
    } catch (error) {
      outcome.failed += 1;
      console.warn(`⚠️ [ADS-INSIGHTS] ${account.companyId} ${account.accountId}: ${String(error.message).slice(0, 200)}`);
    }
  }
  return outcome;
}

module.exports = { lastDays, noteSyncProblem, replaceDailyInsights, syncAccountInsights, syncDueAccounts, auditAndNotifyAccountHealth };
