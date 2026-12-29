/**
 * Meta keeps one grant per person and app. A new login that picks fewer pages
 * replaces the old one, so pages of other companies lose access without a word.
 * This finds those pages, marks them and tells their company once per loss.
 *
 * "Access lost" = status 'connected' with `disconnectedAt` set. Every relink
 * path already clears `disconnectedAt`, so the mark disappears by itself.
 */
const tenantContext = require('./tenantContext');
const { getSharedPrismaClient } = require('./sharedDatabase');
const systemIncidentAlertService = require('./systemIncidentAlertService');
const { resolveSystemUserPageToken } = require('./facebookSystemUserTokenService');
const { validateFacebookPageAccessToken } = require('../utils/facebookPageTokenUtils');

const CONCURRENCY = 5;
const LOST_RECHECK_PER_RUN = 10;
const RECENT_DAYS = 7;
/** Written once every page has been looked at. Until then losses are marked silently. */
const BASELINE_KEY = 'facebook_page_access_baseline';
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);
const TEMPORARY_CODES = new Set([1, 2, 341, 368]);
const PAGE_SELECT = {
  id: true,
  pageId: true,
  pageName: true,
  pageAccessToken: true,
  companyId: true,
  disconnectedAt: true,
  updatedAt: true,
};

let lostCursor = 0;

/** 'ok' | 'lost' | 'rate_limited' | 'temporary' | 'other' */
function classifyPageAccess(validation) {
  if (validation?.isValid) return 'ok';
  if (validation?.reason === 'INVALID_PAGE_ACCESS_TOKEN') return 'lost';
  if (validation?.reason !== 'FACEBOOK_API_ERROR') return 'other';

  const code = Number(validation.error?.code);
  const message = validation.error?.message || '';
  if (/has not authorized application/i.test(message)) return 'lost';
  if (RATE_LIMIT_CODES.has(code) || code >= 80000) return 'rate_limited';
  // No numeric code: a timeout, a dropped connection or a gateway page, not an answer from Meta.
  if (!Number.isFinite(code) || code === 0 || TEMPORARY_CODES.has(code)) return 'temporary';
  if ((code === 10 || (code >= 200 && code < 300)) && /pages_/i.test(message)) return 'lost';
  return 'other';
}

/**
 * The token is part of the condition: a page relinked during the check is left alone,
 * and of two processes only one gets count 1, so a loss is reported once.
 */
async function setLostMark(prisma, page, lost) {
  const { count } = await prisma.facebookPage.updateMany({
    where: {
      id: page.id,
      companyId: page.companyId,
      status: 'connected',
      pageAccessToken: page.pageAccessToken,
      disconnectedAt: lost ? null : { not: null },
    },
    // updatedAt is shown to the merchant as the last activity.
    data: { disconnectedAt: lost ? new Date() : null, updatedAt: page.updatedAt },
  });
  return count === 1;
}

async function alertCompany(companyId, pages) {
  const names = pages.map((page) => `«${page.pageName}»`);
  const shown = names.slice(0, 5).join('، ') + (names.length > 5 ? ` و${names.length - 5} أخرى` : '');
  await systemIncidentAlertService.dispatchIncident({
    companyId,
    incidentType: systemIncidentAlertService.INCIDENT_TYPES.FACEBOOK_PAGE_DISCONNECTED,
    title:
      pages.length === 1
        ? `توقفت رسائل صفحة ${names[0]}`
        : `توقفت رسائل ${pages.length} من صفحات فيسبوك`,
    message: `فيسبوك أوقف وصول المنصة إلى ${shown}. أعد الربط بحساب فيسبوك الذي يدير الصفحة.`,
    severity: systemIncidentAlertService.SEVERITIES.CRITICAL,
    entityId: `facebook_page_access:${pages.map((page) => page.pageId).join(',')}`,
    url: '/settings/facebook-oauth',
    force: true,
    skipWhatsApp: true,
  });
}

async function checkPages(prisma, pages, { silent }) {
  const result = { checked: 0, lost: 0, recovered: 0, unanswered: 0, alerted: 0 };
  const newlyLost = new Map();
  const queue = [...pages];
  let rateLimited = false;

  const checkOne = async (page) => {
    let outcome = classifyPageAccess(
      await validateFacebookPageAccessToken({
        pageId: page.pageId,
        pageAccessToken: page.pageAccessToken,
        timeoutMs: 8000,
      }),
    );
    if (outcome === 'rate_limited') rateLimited = true;
    if (outcome === 'rate_limited' || outcome === 'temporary') {
      result.unanswered += 1;
      return;
    }
    result.checked += 1;
    // Messages of this page run on the company's system user token instead.
    if (outcome === 'lost' && (await resolveSystemUserPageToken(page))) outcome = 'ok';

    if (outcome === 'ok' && page.disconnectedAt) {
      if (await setLostMark(prisma, page, false)) result.recovered += 1;
    }
    if (outcome !== 'lost' || page.disconnectedAt) return;
    if (!(await setLostMark(prisma, page, true))) return;
    result.lost += 1;
    newlyLost.set(page.companyId, [...(newlyLost.get(page.companyId) || []), page]);
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length > 0 && !rateLimited) {
        const page = queue.shift();
        try {
          await checkOne(page);
        } catch (error) {
          result.unanswered += 1;
          console.error(`❌ [FB-PAGE-ACCESS] Check failed for page ${page.pageId}:`, error.message);
        }
      }
    }),
  );
  result.unanswered += queue.length;

  if (!silent) {
    for (const [companyId, lostPages] of newlyLost) {
      try {
        await alertCompany(companyId, lostPages);
        result.alerted += 1;
      } catch (error) {
        console.error('❌ [FB-PAGE-ACCESS] Could not raise the alert:', error.message);
      }
    }
  }
  return result;
}

const isBaselineDone = async (prisma) =>
  Boolean(
    await prisma.systemSettings.findUnique({
      where: { systemName: BASELINE_KEY },
      select: { id: true },
    }),
  );

async function getRecentActivity(prisma) {
  try {
    const rows = await prisma.$queryRaw`
      SELECT substring("metadata" from '"pageId"[[:space:]]*:[[:space:]]*"([0-9]+)"') AS "pageId",
             max("lastMessageAt") AS "lastAt"
      FROM "conversations"
      WHERE "lastMessageAt" > ${new Date(Date.now() - RECENT_DAYS * 24 * 60 * 60 * 1000)}
        AND "channel" IN ('FACEBOOK', 'INSTAGRAM')
      GROUP BY 1`;
    return new Map(rows.map((row) => [row.pageId, new Date(row.lastAt).getTime()]));
  } catch (error) {
    console.warn('⚠️ [FB-PAGE-ACCESS] Checking without activity order:', error.message);
    return new Map();
  }
}

/** Scheduled run: every page that still works, busiest first, plus a few lost ones in turn. */
async function runPageAccessCheck() {
  return tenantContext.bypass(async () => {
    const prisma = getSharedPrismaClient();
    const silent = !(await isBaselineDone(prisma));
    const pages = await prisma.facebookPage.findMany({
      where: { status: 'connected', pageAccessToken: { not: '' }, company: { isActive: true } },
      select: PAGE_SELECT,
      orderBy: { id: 'asc' },
    });
    const activity = await getRecentActivity(prisma);
    const working = pages
      .filter((page) => !page.disconnectedAt)
      .sort((a, b) => (activity.get(b.pageId) || 0) - (activity.get(a.pageId) || 0));
    const lost = pages.filter((page) => page.disconnectedAt);
    if (lostCursor >= lost.length) lostCursor = 0;
    const lostTurn = lost.slice(lostCursor, lostCursor + LOST_RECHECK_PER_RUN);
    lostCursor += LOST_RECHECK_PER_RUN;

    const result = await checkPages(prisma, [...working, ...lostTurn], { silent });
    if (silent && result.unanswered === 0) {
      await prisma.systemSettings.upsert({
        where: { systemName: BASELINE_KEY },
        update: {},
        create: {
          systemName: BASELINE_KEY,
          displayName: 'Facebook page access: first check done',
          category: 'facebook',
        },
      });
    }
    return { ...result, silent };
  });
}

/** After a login: every other page that depends on the same Facebook person. Never throws. */
async function checkPagesOfFacebookUser(facebookUserId, { exceptPageIds = [] } = {}) {
  if (!facebookUserId) return null;
  try {
    return await tenantContext.bypass(async () => {
      const prisma = getSharedPrismaClient();
      const pages = await prisma.facebookPage.findMany({
        where: {
          status: 'connected',
          disconnectedAt: null,
          pageAccessToken: { not: '' },
          pageId: { notIn: exceptPageIds },
          company: { isActive: true },
          facebookAccount: { facebookUserId },
        },
        select: PAGE_SELECT,
      });
      return checkPages(prisma, pages, { silent: !(await isBaselineDone(prisma)) });
    });
  } catch (error) {
    console.error('❌ [FB-PAGE-ACCESS] Check after login failed:', error.message);
    return null;
  }
}

/**
 * Other companies with working pages behind the same Facebook person.
 * Before a login the person is not known yet: take the ones already linked to this
 * company, and the ones this user linked elsewhere (a company's very first login).
 */
async function listCompaniesSharingLogin({ companyId, userId, facebookUserId, includeAds = false }) {
  // Without the bypass the tenant filter replaces `companyId: { not }` with this company.
  return tenantContext.bypass(async () => {
    const prisma = getSharedPrismaClient();
    let facebookUserIds = [facebookUserId];
    if (!facebookUserId) {
      // A person who left this company must not reveal the companies they serve now.
      const linked = {
        where: { OR: [{ companyId, status: 'connected' }, ...(userId ? [{ connectedByUserId: userId }] : [])] },
        select: { facebookUserId: true },
      };
      const logins = await Promise.all([
        prisma.facebookAccountConnection.findMany(linked),
        prisma.facebookAdsConnectionSource.findMany(linked),
      ]);
      facebookUserIds = [...new Set(logins.flat().map((login) => login.facebookUserId))];
    }
    if (facebookUserIds.length === 0) return [];

    const company = { select: { name: true } };
    const pages = await prisma.facebookPage.findMany({
      where: {
        status: 'connected',
        disconnectedAt: null,
        companyId: { not: companyId },
        company: { isActive: true },
        facebookAccount: { facebookUserId: { in: facebookUserIds } },
      },
      select: { pageName: true, companyId: true, company },
      orderBy: { pageName: 'asc' },
    });
    const adSources = includeAds
      ? await prisma.facebookAdsConnectionSource.findMany({
          where: {
            status: 'connected',
            companyId: { not: companyId },
            company: { isActive: true },
            facebookUserId: { in: facebookUserIds },
          },
          select: { companyId: true, company },
        })
      : [];

    const affected = new Map();
    for (const row of [...pages, ...adSources]) {
      const entry = affected.get(row.companyId) || { companyName: row.company?.name || '', pages: [] };
      if (row.pageName) entry.pages.push(row.pageName);
      affected.set(row.companyId, entry);
    }
    return [...affected.values()];
  });
}

module.exports = {
  checkPagesOfFacebookUser,
  classifyPageAccess,
  listCompaniesSharingLogin,
  runPageAccessCheck,
};
