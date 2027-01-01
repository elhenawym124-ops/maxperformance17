'use strict';

const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getSharedPrismaClientAsync, executeWithRetry } = require('../sharedDatabase');
const { getJwtSecret, getJwtRefreshSecret } = require('../../utils/jwtSecret');
const { THEME_DEVELOPER_CLI_TOKEN_TYPE } = require('../../utils/themeDeveloperTokenScope');
const twoFactorService = require('../twoFactorService');
const themeNotificationService = require('./themeNotificationService');

const THEME_DEVELOPER_ROLE = 'THEME_DEVELOPER';
const MAX_CLI_TOKENS = 20;
const DEFAULT_CLI_TOKEN_DAYS = 90;
const MAX_CLI_TOKEN_DAYS = 365;
const THEME_CATEGORY = 'THEME';
const PLATFORM_FEE_RATE = 0.15;
const ESCROW_HOLD_DAYS = 14;
const MIN_PAYOUT_AMOUNT = 200;
const PAYOUT_METHODS = new Set(['BANK_TRANSFER', 'INSTAPAY', 'VODAFONE_CASH']);
const PAYOUT_REQUEST_STATUSES = new Set(['PENDING', 'APPROVED', 'PAID', 'REJECTED']);
const SUPPORT_TICKET_STATUSES = new Set(['OPEN', 'REPLIED', 'CLOSED']);
const ACTIVE_INSTALLATION_STATUSES = new Set(['ACTIVE', 'TRIAL']);
const DUMMY_PASSWORD_HASH = '$2b$10$wT8m9Z1N/7ZfK5Z1V9oZe.O3.8z1k0r7N1hG.4iO8q9r5m1k2t4mK';

let _themePayoutTablesEnsured = false;
const _backfilledThemePayoutUsers = new Set();

const hasRelationalPayoutModels = (prisma) =>
  Boolean(prisma?.themeDeveloperPayoutProfile?.findUnique && prisma?.themeDeveloperPayoutRequest?.findMany);

async function ensureThemePayoutTables(prisma) {
  if (_themePayoutTablesEnsured || typeof prisma?.$executeRawUnsafe !== 'function') return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "theme_developer_payout_profiles" (
        "id" TEXT PRIMARY KEY,
        "userId" TEXT NOT NULL UNIQUE,
        "method" TEXT NOT NULL DEFAULT 'INSTAPAY',
        "accountHolder" TEXT NOT NULL,
        "bankName" TEXT NOT NULL DEFAULT '',
        "accountNumber" TEXT NOT NULL,
        "taxId" TEXT NOT NULL DEFAULT '',
        "notes" TEXT NOT NULL DEFAULT '',
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "theme_developer_payout_requests" (
        "id" TEXT PRIMARY KEY,
        "developerUserId" TEXT NOT NULL,
        "amount" DOUBLE PRECISION NOT NULL,
        "currency" TEXT NOT NULL DEFAULT 'EGP',
        "method" TEXT NOT NULL DEFAULT 'INSTAPAY',
        "accountHolder" TEXT NOT NULL DEFAULT '',
        "bankName" TEXT NOT NULL DEFAULT '',
        "accountNumber" TEXT NOT NULL DEFAULT '',
        "status" TEXT NOT NULL DEFAULT 'PENDING',
        "transferReference" TEXT NOT NULL DEFAULT '',
        "notes" TEXT NOT NULL DEFAULT '',
        "adminNotes" TEXT NOT NULL DEFAULT '',
        "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "processedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "theme_developer_payout_requests_developerUserId_requestedAt_idx" ON "theme_developer_payout_requests"("developerUserId", "requestedAt")`);
    await prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS "theme_developer_payout_requests_status_idx" ON "theme_developer_payout_requests"("status")`);
    _themePayoutTablesEnsured = true;
  } catch (err) {
    console.warn('[THEME-DEV-PAYOUT] Auto-table ensure skipped:', err?.message || err);
  }
}

async function ensureUserPayoutBackfilled(prisma, userId, legacySettings) {
  if (!userId || !hasRelationalPayoutModels(prisma) || _backfilledThemePayoutUsers.has(userId)) return;
  _backfilledThemePayoutUsers.add(userId);
  try {
    await ensureThemePayoutTables(prisma);
    const parsed = parseUserSettingsJson(legacySettings);
    const legacyProfile = serializePayoutSettings(parsed);
    if (legacyProfile.configured) {
      const existingProfile = await prisma.themeDeveloperPayoutProfile.findUnique({ where: { userId } });
      if (!existingProfile) {
        await prisma.themeDeveloperPayoutProfile.upsert({
          where: { userId },
          update: {},
          create: {
            id: `tdp_${crypto.randomBytes(6).toString('hex')}`,
            userId,
            method: legacyProfile.method,
            accountHolder: legacyProfile.accountHolder,
            bankName: legacyProfile.bankName,
            accountNumber: legacyProfile.accountNumber,
            taxId: legacyProfile.taxId,
            notes: legacyProfile.notes,
          },
        });
      }
    }
    const legacyRequests = serializePayoutRequests(parsed);
    if (legacyRequests.length > 0) {
      for (const reqItem of legacyRequests) {
        await prisma.themeDeveloperPayoutRequest.upsert({
          where: { id: reqItem.id },
          update: {},
          create: {
            id: reqItem.id,
            developerUserId: userId,
            amount: reqItem.amount,
            currency: reqItem.currency || 'EGP',
            method: reqItem.method,
            accountHolder: reqItem.accountHolder,
            bankName: reqItem.bankName,
            accountNumber: reqItem.accountNumber,
            status: reqItem.status,
            transferReference: reqItem.transferReference,
            notes: reqItem.notes,
            adminNotes: reqItem.adminNotes,
            requestedAt: reqItem.requestedAt ? new Date(reqItem.requestedAt) : new Date(),
            processedAt: reqItem.processedAt ? new Date(reqItem.processedAt) : null,
          },
        });
      }
    }
  } catch (err) {
    _backfilledThemePayoutUsers.delete(userId);
    console.warn('[THEME-DEV-PAYOUT] Backfill skipped:', err?.message || err);
  }
}

const formatRelationalPayoutProfile = (row) => {
  if (!row) return null;
  return serializePayoutSettings({
    themeDeveloperPayout: {
      method: row.method,
      accountHolder: row.accountHolder,
      bankName: row.bankName,
      accountNumber: row.accountNumber,
      taxId: row.taxId,
      notes: row.notes,
      updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : (row.updatedAt || null),
    },
  });
};

const formatRelationalPayoutRequest = (row) => ({
  id: row.id,
  amount: roundMoney(toSafeNumber(row.amount, 0)),
  currency: normalizeText(row.currency) || 'EGP',
  method: PAYOUT_METHODS.has(String(row.method || '').toUpperCase()) ? String(row.method).toUpperCase() : 'INSTAPAY',
  accountHolder: normalizeText(row.accountHolder).slice(0, 120),
  bankName: normalizeText(row.bankName).slice(0, 120),
  accountNumber: normalizeText(row.accountNumber).slice(0, 80),
  status: PAYOUT_REQUEST_STATUSES.has(String(row.status || '').toUpperCase()) ? String(row.status).toUpperCase() : 'PENDING',
  transferReference: normalizeText(row.transferReference).slice(0, 120),
  notes: normalizeText(row.notes).slice(0, 400),
  adminNotes: normalizeText(row.adminNotes).slice(0, 400),
  requestedAt: row.requestedAt instanceof Date ? row.requestedAt.toISOString() : (row.requestedAt || null),
  processedAt: row.processedAt instanceof Date ? row.processedAt.toISOString() : (row.processedAt || null),
});

const normalizeText = (value) => (typeof value === 'string' ? value.trim() : '');
const normalizeEmail = (value) => normalizeText(value).toLowerCase();
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const toSafeNumber = (value, fallback = 0) => {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
};
const roundMoney = (value) => Math.round((toSafeNumber(value, 0) + Number.EPSILON) * 100) / 100;

const parseUserSettingsJson = (raw) => {
  if (!raw) return {};
  if (isRecord(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
};

const serializePayoutSettings = (settingsObj) => {
  const payout = isRecord(settingsObj?.themeDeveloperPayout)
    ? settingsObj.themeDeveloperPayout
    : null;
  if (!payout) {
    return {
      method: 'INSTAPAY',
      accountHolder: '',
      bankName: '',
      accountNumber: '',
      taxId: '',
      notes: '',
      configured: false,
      updatedAt: null,
    };
  }
  const method = PAYOUT_METHODS.has(String(payout.method || '').toUpperCase())
    ? String(payout.method).toUpperCase()
    : 'INSTAPAY';
  const accountHolder = normalizeText(payout.accountHolder).slice(0, 120);
  const accountNumber = normalizeText(payout.accountNumber).slice(0, 80);
  return {
    method,
    accountHolder,
    bankName: normalizeText(payout.bankName).slice(0, 120),
    accountNumber,
    taxId: normalizeText(payout.taxId).slice(0, 60),
    notes: normalizeText(payout.notes).slice(0, 400),
    configured: Boolean(accountHolder && accountNumber),
    updatedAt: payout.updatedAt || null,
  };
};

const serializePayoutRequests = (settingsObj) => {
  const list = Array.isArray(settingsObj?.themeDeveloperPayoutRequests)
    ? settingsObj.themeDeveloperPayoutRequests
    : [];
  return list
    .filter((entry) => isRecord(entry) && normalizeText(entry.id))
    .map((entry) => {
      const rawStatus = String(entry.status || 'PENDING').trim().toUpperCase();
      const status = PAYOUT_REQUEST_STATUSES.has(rawStatus) ? rawStatus : 'PENDING';
      const method = PAYOUT_METHODS.has(String(entry.method || '').toUpperCase())
        ? String(entry.method).toUpperCase()
        : 'INSTAPAY';
      return {
        id: normalizeText(entry.id),
        amount: roundMoney(toSafeNumber(entry.amount, 0)),
        currency: normalizeText(entry.currency) || 'EGP',
        method,
        accountHolder: normalizeText(entry.accountHolder).slice(0, 120),
        bankName: normalizeText(entry.bankName).slice(0, 120),
        accountNumber: normalizeText(entry.accountNumber).slice(0, 80),
        status,
        transferReference: normalizeText(entry.transferReference).slice(0, 120),
        notes: normalizeText(entry.notes).slice(0, 400),
        adminNotes: normalizeText(entry.adminNotes).slice(0, 400),
        requestedAt: entry.requestedAt || null,
        processedAt: entry.processedAt || null,
      };
    })
    .sort((a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime());
};

const serializeSupportTickets = (settingsObj) => {
  const list = Array.isArray(settingsObj?.themeDeveloperSupportTickets)
    ? settingsObj.themeDeveloperSupportTickets
    : [];
  return list
    .filter((entry) => isRecord(entry) && normalizeText(entry.id))
    .map((entry) => {
      const rawStatus = String(entry.status || 'OPEN').trim().toUpperCase();
      const status = SUPPORT_TICKET_STATUSES.has(rawStatus) ? rawStatus : 'OPEN';
      return {
        id: normalizeText(entry.id),
        slug: normalizeText(entry.slug),
        requesterName: normalizeText(entry.requesterName).slice(0, 120),
        requesterEmail: normalizeEmail(entry.requesterEmail).slice(0, 200),
        storeName: normalizeText(entry.storeName).slice(0, 120),
        subject: normalizeText(entry.subject).slice(0, 160),
        message: normalizeText(entry.message).slice(0, 2000),
        status,
        replyBody: normalizeText(entry.replyBody).slice(0, 2000),
        repliedAt: entry.repliedAt || null,
        createdAt: entry.createdAt || null,
      };
    })
    .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
};

const buildDeveloperAnalyticsReport = ({
  profile = null,
  releases = [],
  apps = [],
  companyApps = [],
  themeInstallations = [],
  payoutSettings = null,
  now = Date.now(),
} = {}) => {
  const appsById = new Map();
  const appsBySlug = new Map();
  for (const app of apps) {
    if (app?.id) appsById.set(app.id, app);
    if (app?.slug) appsBySlug.set(app.slug, app);
  }

  const releasesBySlug = new Map();
  for (const release of releases) {
    if (!release?.slug) continue;
    const list = releasesBySlug.get(release.slug) || [];
    list.push(release);
    releasesBySlug.set(release.slug, list);
  }

  const installCountsBySlug = new Map();
  for (const inst of themeInstallations) {
    const matchedRelease = releases.find((r) => r.id === inst.releaseId);
    const slug = matchedRelease?.slug || appsById.get(inst.appId)?.slug || '';
    if (!slug) continue;
    const bucket = installCountsBySlug.get(slug) || { total: 0, active: 0 };
    bucket.total += 1;
    if (ACTIVE_INSTALLATION_STATUSES.has(String(inst.status || '').toUpperCase())) {
      bucket.active += 1;
    }
    installCountsBySlug.set(slug, bucket);
  }

  const ledger = [];
  const purchasesBySlug = new Map();
  const installsFromCompanyAppBySlug = new Map();

  for (const ca of companyApps) {
    const app = appsById.get(ca.appId);
    const slug = app?.slug || '';
    if (!slug) continue;
    const appInstallBucket = installsFromCompanyAppBySlug.get(slug) || { total: 0, active: 0 };
    appInstallBucket.total += 1;
    if (ACTIVE_INSTALLATION_STATUSES.has(String(ca.status || '').toUpperCase())) {
      appInstallBucket.active += 1;
    }
    installsFromCompanyAppBySlug.set(slug, appInstallBucket);

    const caSettings = isRecord(ca.settings) ? ca.settings : {};
    const purchaseAmount = toSafeNumber(
      caSettings.purchaseAmount !== undefined ? caSettings.purchaseAmount : ca.totalSpent,
      0,
    );
    const purchasedAt = caSettings.purchasedAt || (purchaseAmount > 0 ? ca.createdAt : null);
    if (purchaseAmount > 0 && purchasedAt) {
      const platformFee = roundMoney(purchaseAmount * PLATFORM_FEE_RATE);
      const netAmount = roundMoney(purchaseAmount - platformFee);
      const ageDays = (Number(now) - new Date(purchasedAt).getTime()) / (24 * 60 * 60 * 1000);
      const escrowStatus = ageDays >= ESCROW_HOLD_DAYS ? 'AVAILABLE' : 'HOLD';

      const prev = purchasesBySlug.get(slug) || { count: 0, gross: 0, net: 0 };
      prev.count += 1;
      prev.gross = roundMoney(prev.gross + purchaseAmount);
      prev.net = roundMoney(prev.net + netAmount);
      purchasesBySlug.set(slug, prev);

      ledger.push({
        id: ca.id,
        themeSlug: slug,
        themeName: app?.name || slug,
        type: 'PURCHASE',
        grossAmount: roundMoney(purchaseAmount),
        platformFee,
        netAmount,
        currency: normalizeText(caSettings.purchaseCurrency) || 'EGP',
        payoutStatus: escrowStatus,
        createdAt: new Date(purchasedAt).toISOString(),
      });
    }
  }

  ledger.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  let grossRevenue = 0;
  let totalPurchases = 0;
  let totalInstalls = 0;
  let activeInstalls = 0;
  let weightedRatingSum = 0;
  let totalReviews = 0;

  const themes = Array.from(releasesBySlug.entries()).map(([slug, group]) => {
    const sorted = [...group].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime(),
    );
    const publishedVersion = sorted.find((r) => r.status === 'PUBLISHED') || sorted[0];
    const latest = sorted[0];
    const app = appsBySlug.get(slug) || null;
    const relBucket = installCountsBySlug.get(slug) || { total: 0, active: 0 };
    const caBucket = installsFromCompanyAppBySlug.get(slug) || { total: 0, active: 0 };
    const purchaseStats = purchasesBySlug.get(slug) || { count: 0, gross: 0, net: 0 };

    const installs = Math.max(
      toSafeNumber(app?.installCount, 0),
      relBucket.total,
      caBucket.total,
    );
    const active = Math.max(relBucket.active, caBucket.active);
    const themeReviews = Math.max(0, Math.floor(toSafeNumber(app?.reviewCount, 0)));
    const themeRating = roundMoney(toSafeNumber(app?.rating, 0));

    totalInstalls += installs;
    activeInstalls += active;
    totalPurchases += purchaseStats.count;
    grossRevenue = roundMoney(grossRevenue + purchaseStats.gross);
    if (themeReviews > 0 && themeRating > 0) {
      weightedRatingSum += themeRating * themeReviews;
      totalReviews += themeReviews;
    }

    const themeJson = isRecord(publishedVersion?.themeJson) ? publishedVersion.themeJson : {};
    const manifest = isRecord(publishedVersion?.manifest) ? publishedVersion.manifest : {};
    const manifestPricing = isRecord(manifest.pricing) ? manifest.pricing : null;
    const resolvedPrice = app
      ? roundMoney(toSafeNumber(app.monthlyPrice, 0))
      : roundMoney(toSafeNumber(manifestPricing?.monthlyPrice, 0));
    const resolvedPricingModel =
      resolvedPrice > 0 ||
      String(app?.pricingModel || manifestPricing?.pricingModel || 'FREE').toUpperCase() !== 'FREE'
        ? 'ONE_TIME'
        : 'FREE';
    const presetsCount = Array.isArray(themeJson.presets)
      ? themeJson.presets.length
      : Array.isArray(manifest.presets)
        ? manifest.presets.length
        : 0;

    return {
      slug,
      name: normalizeText(app?.name) || normalizeText(themeJson.name) || slug,
      latestVersion: latest?.version || '1.0.0',
      latestStatus: latest?.status || 'DRAFT',
      publishedVersion: publishedVersion?.status === 'PUBLISHED' ? publishedVersion.version : null,
      pricingModel: resolvedPricingModel,
      price: resolvedPrice,
      currency: 'EGP',
      rating: themeRating,
      reviewCount: themeReviews,
      installations: installs,
      activeInstallations: active,
      purchases: purchaseStats.count,
      grossRevenue: purchaseStats.gross,
      netEarnings: purchaseStats.net,
      presetsCount,
      previewImage: publishedVersion?.previewImage || latest?.previewImage || null,
      publishedAt: publishedVersion?.publishedAt || null,
      updatedAt: latest?.updatedAt || null,
    };
  });

  const platformFee = roundMoney(grossRevenue * PLATFORM_FEE_RATE);
  const netEarnings = roundMoney(grossRevenue - platformFee);
  const payoutRequests = serializePayoutRequests(payoutSettings);
  const pendingPayoutBalance = roundMoney(
    payoutRequests
      .filter((req) => req.status === 'PENDING' || req.status === 'APPROVED')
      .reduce((acc, req) => acc + req.amount, 0),
  );
  const totalPaidOut = roundMoney(
    payoutRequests
      .filter((req) => req.status === 'PAID')
      .reduce((acc, req) => acc + req.amount, 0),
  );
  const earnedAvailable = roundMoney(
    ledger
      .filter((entry) => entry.payoutStatus === 'AVAILABLE')
      .reduce((acc, entry) => acc + entry.netAmount, 0),
  );
  const availableBalance = Math.max(
    0,
    roundMoney(earnedAvailable - pendingPayoutBalance - totalPaidOut),
  );
  const pendingHoldBalance = roundMoney(
    ledger
      .filter((entry) => entry.payoutStatus === 'HOLD')
      .reduce((acc, entry) => acc + entry.netAmount, 0),
  );

  return {
    profile,
    summary: {
      totalThemes: themes.length,
      publishedThemes: themes.filter((t) => Boolean(t.publishedVersion)).length,
      totalReleases: releases.length,
      publishedReleases: releases.filter((r) => r.status === 'PUBLISHED').length,
      inReviewReleases: releases.filter((r) =>
        ['IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED'].includes(r.status),
      ).length,
      draftReleases: releases.filter((r) => r.status === 'DRAFT').length,
      rejectedReleases: releases.filter((r) => r.status === 'REJECTED').length,
      totalInstalls,
      activeInstalls,
      totalPurchases,
      grossRevenue,
      platformFee,
      netEarnings,
      availableBalance,
      pendingPayoutBalance,
      pendingHoldBalance,
      totalPaidOut,
      minPayoutAmount: MIN_PAYOUT_AMOUNT,
      platformFeeRate: PLATFORM_FEE_RATE,
      holdDays: ESCROW_HOLD_DAYS,
      averageRating: totalReviews > 0 ? roundMoney(weightedRatingSum / totalReviews) : 0,
      totalReviews,
      currency: 'EGP',
    },
    themes,
    recentLedger: ledger.slice(0, 30),
    payoutSettings: serializePayoutSettings(payoutSettings),
    payoutRequests,
  };
};
const normalizeSlug = (value) =>
  normalizeText(value)
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));

const runQuery = (operation) =>
  executeWithRetry(async () => {
    const prisma = await getSharedPrismaClientAsync();
    return operation(prisma);
  });

const serializeProfile = (profile) => ({
  id: profile.id,
  userId: profile.userId,
  slug: profile.slug,
  displayName: profile.displayName,
  bio: profile.bio || '',
  website: profile.website || '',
  supportEmail: profile.supportEmail || '',
  status: profile.status,
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt,
});

const serializeDeveloperUser = (user, company = null) => ({
  id: user.id,
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  role: user.role,
  companyId: user.companyId || null,
  company: company || null,
  companies: company ? [company] : [],
  hasMultipleCompanies: false,
  permissions: [],
});

const issueDeveloperTokens = (user) => {
  const token = jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtSecret(),
    { expiresIn: '8h' },
  );
  const refreshToken = jwt.sign(
    {
      userId: user.id,
      role: user.role,
      merchantId: user.merchantId || null,
      companyId: user.companyId || null,
    },
    getJwtRefreshSecret(),
    { expiresIn: '7d' },
  );
  return { token, refreshToken };
};

class ThemeDeveloperService {
  async list({ status = '' } = {}) {
    const profiles = await runQuery((prisma) =>
      prisma.themeDeveloper.findMany({
        where: status ? { status } : undefined,
        orderBy: { createdAt: 'desc' },
        take: 200,
      })
    );
    return profiles.map(serializeProfile);
  }

  async updateStatus(userId, status) {
    const normalizedUserId = normalizeText(userId);
    const normalizedStatus = normalizeText(status).toUpperCase();
    if (!normalizedUserId || !['PENDING', 'ACTIVE', 'SUSPENDED'].includes(normalizedStatus)) {
      const error = new Error('Invalid developer status update');
      error.code = 'DEVELOPER_STATUS_INVALID';
      throw error;
    }
    const existing = await runQuery((prisma) =>
      prisma.themeDeveloper.findUnique({
        where: { userId: normalizedUserId },
        select: { id: true },
      })
    );
    if (!existing) {
      const error = new Error('حساب المطوّر غير موجود');
      error.code = 'DEVELOPER_NOT_FOUND';
      throw error;
    }
    const profile = await runQuery((prisma) =>
      prisma.themeDeveloper.update({
        where: { userId: normalizedUserId },
        data: { status: normalizedStatus },
      })
    );
    const serialized = serializeProfile(profile);
    void themeNotificationService.notifyDeveloperStatus({
      developerUserId: normalizedUserId,
      displayName: serialized.displayName,
      status: serialized.status,
      supportEmail: serialized.supportEmail,
    });
    return serialized;
  }

  async getProfile(userId) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) return null;
    const profile = await runQuery((prisma) =>
      prisma.themeDeveloper.findUnique({ where: { userId: normalizedUserId } })
    );
    return profile ? serializeProfile(profile) : null;
  }

  async saveProfile(userId, payload = {}, { autoActivate = false } = {}) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      const error = new Error('Developer context is required');
      error.code = 'DEVELOPER_REQUIRED';
      throw error;
    }

    const displayName = normalizeText(payload.displayName).slice(0, 120);
    if (!displayName) {
      const error = new Error('Display name is required');
      error.code = 'DEVELOPER_NAME_REQUIRED';
      throw error;
    }

    return runQuery(async (prisma) => {
      const existing = await prisma.themeDeveloper.findUnique({
        where: { userId: normalizedUserId },
      });
      const slug = normalizeSlug(payload.slug)
        || existing?.slug
        || `developer-${normalizedUserId.slice(-8)}`;

      const slugOwner = await prisma.themeDeveloper.findUnique({ where: { slug } });
      if (slugOwner && slugOwner.userId !== normalizedUserId) {
        const error = new Error('Developer slug is already taken');
        error.code = 'DEVELOPER_SLUG_TAKEN';
        throw error;
      }

      const profile = await prisma.themeDeveloper.upsert({
        where: { userId: normalizedUserId },
        update: {
          displayName,
          slug,
          bio: normalizeText(payload.bio).slice(0, 600),
          website: normalizeText(payload.website).slice(0, 300),
          supportEmail: normalizeText(payload.supportEmail).slice(0, 200),
          ...(autoActivate ? { status: 'ACTIVE' } : {}),
        },
        create: {
          userId: normalizedUserId,
          slug,
          displayName,
          bio: normalizeText(payload.bio).slice(0, 600),
          website: normalizeText(payload.website).slice(0, 300),
          supportEmail: normalizeText(payload.supportEmail).slice(0, 200),
          status: autoActivate ? 'ACTIVE' : 'PENDING',
        },
      });

      return serializeProfile(profile);
    });
  }

  async registerAccount(payload = {}) {
    const firstName = normalizeText(payload.firstName).slice(0, 60);
    const lastName = normalizeText(payload.lastName).slice(0, 60);
    const email = normalizeEmail(payload.email).slice(0, 200);
    const password = typeof payload.password === 'string' ? payload.password : '';
    const displayName = (normalizeText(payload.displayName) || `${firstName} ${lastName}`.trim()).slice(0, 120);
    const requestedSlug = normalizeText(payload.slug);
    const supportEmail = (normalizeEmail(payload.supportEmail) || email).slice(0, 200);
    const website = normalizeText(payload.website).slice(0, 300);
    const bio = normalizeText(payload.bio).slice(0, 600);

    if (firstName.length < 2 || lastName.length < 2) {
      const error = new Error('الاسم الأول والأخير مطلوبان (حرفين على الأقل)');
      error.code = 'DEVELOPER_FULLNAME_REQUIRED';
      throw error;
    }
    if (!isValidEmail(email)) {
      const error = new Error('البريد الإلكتروني غير صحيح');
      error.code = 'DEVELOPER_EMAIL_INVALID';
      throw error;
    }
    if (password.length < 8) {
      const error = new Error('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      error.code = 'DEVELOPER_PASSWORD_TOO_SHORT';
      throw error;
    }
    if (!displayName) {
      const error = new Error('اسم المطور أو الاستوديو مطلوب');
      error.code = 'DEVELOPER_NAME_REQUIRED';
      throw error;
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const { user, profile } = await runQuery((prisma) =>
      prisma.$transaction(async (tx) => {
        const existingUser = await tx.user.findFirst({
          where: { email: { equals: email, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingUser) {
          const error = new Error('هذا البريد الإلكتروني مسجل بالفعل — يمكنك تسجيل الدخول مباشرة');
          error.code = 'DEVELOPER_EMAIL_TAKEN';
          throw error;
        }

        let slug = normalizeSlug(requestedSlug || displayName);
        if (!slug) {
          slug = `dev-${crypto.randomBytes(4).toString('hex')}`;
        }

        const slugOwner = await tx.themeDeveloper.findUnique({
          where: { slug },
          select: { id: true },
        });
        if (slugOwner) {
          if (requestedSlug) {
            const error = new Error('معرّف المطور (Slug) مستخدم بالفعل، اختر اسماً آخر');
            error.code = 'DEVELOPER_SLUG_TAKEN';
            throw error;
          }
          slug = `${slug.slice(0, 54)}-${crypto.randomBytes(4).toString('hex')}`;
        }

        const createdUser = await tx.user.create({
          data: {
            email,
            password: passwordHash,
            firstName,
            lastName,
            role: THEME_DEVELOPER_ROLE,
            companyId: null,
            isActive: true,
          },
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            role: true,
            companyId: true,
            merchantId: true,
          },
        });

        const createdProfile = await tx.themeDeveloper.create({
          data: {
            userId: createdUser.id,
            slug,
            displayName,
            bio,
            website,
            supportEmail,
            status: 'PENDING',
          },
        });

        return { user: createdUser, profile: createdProfile };
      }),
    );

    const tokens = issueDeveloperTokens(user);
    return {
      user: serializeDeveloperUser(user, null),
      profile: serializeProfile(profile),
      ...tokens,
    };
  }

  async loginAccount(payload = {}) {
    const email = normalizeEmail(payload.email);
    const password = typeof payload.password === 'string' ? payload.password : '';

    if (!isValidEmail(email) || !password) {
      const error = new Error('البريد الإلكتروني وكلمة المرور مطلوبان');
      error.code = 'DEVELOPER_CREDENTIALS_REQUIRED';
      throw error;
    }

    const user = await runQuery((prisma) =>
      prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        select: {
          id: true,
          email: true,
          password: true,
          firstName: true,
          lastName: true,
          role: true,
          merchantId: true,
          companyId: true,
          isActive: true,
          company: {
            select: {
              id: true,
              name: true,
              slug: true,
              logo: true,
              currency: true,
              isActive: true,
            },
          },
        },
      }),
    );

    if (!user) {
      await bcrypt.compare(password, DUMMY_PASSWORD_HASH).catch(() => {});
      const error = new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      error.code = 'DEVELOPER_INVALID_CREDENTIALS';
      throw error;
    }

    const validPassword = user.password
      ? await bcrypt.compare(password, user.password)
      : false;
    if (!validPassword) {
      const error = new Error('البريد الإلكتروني أو كلمة المرور غير صحيحة');
      error.code = 'DEVELOPER_INVALID_CREDENTIALS';
      throw error;
    }

    if (user.isActive === false) {
      const error = new Error('هذا الحساب غير مفعل');
      error.code = 'DEVELOPER_ACCOUNT_INACTIVE';
      throw error;
    }

    if (!user.companyId && !['THEME_DEVELOPER', 'SUPER_ADMIN'].includes(user.role)) {
      const error = new Error('الحساب غير مرتبط بشركة');
      error.code = 'DEVELOPER_COMPANY_REQUIRED';
      throw error;
    }

    if (user.company && user.company.isActive === false && user.role !== THEME_DEVELOPER_ROLE) {
      const error = new Error('حساب الشركة غير مفعل');
      error.code = 'DEVELOPER_COMPANY_INACTIVE';
      throw error;
    }

    if (await twoFactorService.isEnabled(user.id)) {
      const twoFactorCode = payload.twoFactorCode;
      if (!twoFactorCode) {
        const error = new Error('اكتب كود التحقق من تطبيق المصادقة');
        error.code = 'DEVELOPER_TWO_FACTOR_REQUIRED';
        throw error;
      }
      const twoFactorResult = await twoFactorService.verify(user.id, twoFactorCode);
      if (twoFactorResult.locked) {
        const error = new Error('تم قفل محاولات التحقق مؤقتاً، جرّب بعد 15 دقيقة');
        error.code = 'DEVELOPER_TWO_FACTOR_LOCKED';
        throw error;
      }
      if (!twoFactorResult.ok) {
        const error = new Error('كود التحقق غير صحيح');
        error.code = 'DEVELOPER_TWO_FACTOR_INVALID';
        throw error;
      }
    }

    try {
      await runQuery((prisma) =>
        prisma.user.update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        }),
      );
    } catch {
      // Best-effort timestamp update; login should never fail on audit update.
    }

    const profile = await this.getProfile(user.id);
    const tokens = issueDeveloperTokens(user);
    return {
      user: serializeDeveloperUser(user, user.company || null),
      profile,
      ...tokens,
    };
  }

  async getPayoutSettings(userId) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) return serializePayoutSettings(null);
    return runQuery(async (prisma) => {
      const user = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      });
      await ensureUserPayoutBackfilled(prisma, normalizedUserId, user?.settings);
      if (hasRelationalPayoutModels(prisma)) {
        const rel = await prisma.themeDeveloperPayoutProfile.findUnique({
          where: { userId: normalizedUserId },
        });
        if (rel) return formatRelationalPayoutProfile(rel);
      }
      return serializePayoutSettings(parseUserSettingsJson(user?.settings));
    });
  }

  async savePayoutSettings(userId, payload = {}) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      const error = new Error('Developer context is required');
      error.code = 'DEVELOPER_REQUIRED';
      throw error;
    }

    const method = normalizeText(payload.method).toUpperCase() || 'INSTAPAY';
    if (!PAYOUT_METHODS.has(method)) {
      const error = new Error('طريقة التحويل غير مدعومة (اختر InstaPay أو تحويل بنكي أو محفظة)');
      error.code = 'PAYOUT_METHOD_INVALID';
      throw error;
    }

    const accountHolder = normalizeText(payload.accountHolder).slice(0, 120);
    const accountNumber = normalizeText(payload.accountNumber).slice(0, 80);
    if (accountHolder.length < 2) {
      const error = new Error('اسم المستفيد مطلوب');
      error.code = 'PAYOUT_HOLDER_REQUIRED';
      throw error;
    }
    if (accountNumber.length < 4) {
      const error = new Error('رقم الحساب / الآيبان / حساب InstaPay غير صحيح');
      error.code = 'PAYOUT_ACCOUNT_REQUIRED';
      throw error;
    }

    const nextPayout = {
      method,
      accountHolder,
      bankName: normalizeText(payload.bankName).slice(0, 120),
      accountNumber,
      taxId: normalizeText(payload.taxId).slice(0, 60),
      notes: normalizeText(payload.notes).slice(0, 400),
      updatedAt: new Date().toISOString(),
    };

    const result = await runQuery(async (prisma) => {
      let savedProfile = null;
      if (hasRelationalPayoutModels(prisma)) {
        await ensureThemePayoutTables(prisma);
        savedProfile = await prisma.themeDeveloperPayoutProfile.upsert({
          where: { userId: normalizedUserId },
          create: {
            id: `tdp_${crypto.randomBytes(6).toString('hex')}`,
            userId: normalizedUserId,
            method: nextPayout.method,
            accountHolder: nextPayout.accountHolder,
            bankName: nextPayout.bankName,
            accountNumber: nextPayout.accountNumber,
            taxId: nextPayout.taxId,
            notes: nextPayout.notes,
          },
          update: {
            method: nextPayout.method,
            accountHolder: nextPayout.accountHolder,
            bankName: nextPayout.bankName,
            accountNumber: nextPayout.accountNumber,
            taxId: nextPayout.taxId,
            notes: nextPayout.notes,
          },
        });
      }

      const existing = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      });
      const currentSettings = parseUserSettingsJson(existing?.settings);
      const nextSettings = {
        ...currentSettings,
        themeDeveloperPayout: nextPayout,
      };
      const updatedUser = await prisma.user.update({
        where: { id: normalizedUserId },
        data: { settings: JSON.stringify(nextSettings) },
        select: { settings: true },
      });
      return savedProfile
        ? formatRelationalPayoutProfile(savedProfile)
        : serializePayoutSettings(parseUserSettingsJson(updatedUser?.settings));
    });

    return result;
  }

  async getDeveloperAnalytics(userId) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      return buildDeveloperAnalyticsReport({});
    }

    const [profile, userRow, releases] = await Promise.all([
      this.getProfile(normalizedUserId),
      runQuery((prisma) =>
        prisma.user.findUnique({
          where: { id: normalizedUserId },
          select: { settings: true },
        }),
      ),
      runQuery((prisma) =>
        prisma.themeRelease.findMany({
          where: { developerId: normalizedUserId },
          orderBy: { createdAt: 'desc' },
          take: 250,
          select: {
            id: true,
            appId: true,
            slug: true,
            version: true,
            status: true,
            previewImage: true,
            manifest: true,
            themeJson: true,
            publishedAt: true,
            createdAt: true,
            updatedAt: true,
          },
        }),
      ),
    ]);

    const slugs = Array.from(new Set(releases.map((r) => r.slug).filter(Boolean)));
    const appIdsFromReleases = Array.from(new Set(releases.map((r) => r.appId).filter(Boolean)));
    const releaseIds = releases.map((r) => r.id);

    let apps = [];
    if (slugs.length > 0 || appIdsFromReleases.length > 0) {
      apps = await runQuery((prisma) =>
        prisma.marketplaceApp.findMany({
          where: {
            category: THEME_CATEGORY,
            OR: [
              ...(slugs.length > 0 ? [{ slug: { in: slugs } }] : []),
              ...(appIdsFromReleases.length > 0 ? [{ id: { in: appIdsFromReleases } }] : []),
            ],
          },
          select: {
            id: true,
            slug: true,
            name: true,
            pricingModel: true,
            monthlyPrice: true,
            rating: true,
            reviewCount: true,
            installCount: true,
          },
        }),
      );
    }

    const matchedAppIds = apps.map((a) => a.id);
    const [companyApps, themeInstallations] = await Promise.all([
      matchedAppIds.length > 0
        ? runQuery((prisma) =>
            prisma.companyApp.findMany({
              where: { appId: { in: matchedAppIds } },
              select: {
                id: true,
                appId: true,
                status: true,
                totalSpent: true,
                settings: true,
                createdAt: true,
              },
              orderBy: { createdAt: 'desc' },
              take: 500,
            }),
          )
        : Promise.resolve([]),
      releaseIds.length > 0
        ? runQuery((prisma) =>
            prisma.themeInstallation.findMany({
              where: { releaseId: { in: releaseIds } },
              select: {
                id: true,
                appId: true,
                releaseId: true,
                status: true,
                installedAt: true,
              },
              take: 500,
            }),
          )
        : Promise.resolve([]),
    ]);

    const payoutSettingsPayload = await runQuery(async (prisma) => {
      const parsed = parseUserSettingsJson(userRow?.settings);
      await ensureUserPayoutBackfilled(prisma, normalizedUserId, parsed);
      if (hasRelationalPayoutModels(prisma)) {
        const [relProfile, relRequests] = await Promise.all([
          prisma.themeDeveloperPayoutProfile.findUnique({ where: { userId: normalizedUserId } }),
          prisma.themeDeveloperPayoutRequest.findMany({
            where: { developerUserId: normalizedUserId },
            orderBy: { requestedAt: 'desc' },
          }),
        ]);
        return {
          ...parsed,
          ...(relProfile ? { themeDeveloperPayout: formatRelationalPayoutProfile(relProfile) } : {}),
          ...(relRequests.length > 0 ? { themeDeveloperPayoutRequests: relRequests.map(formatRelationalPayoutRequest) } : {}),
        };
      }
      return parsed;
    });

    return buildDeveloperAnalyticsReport({
      profile,
      releases,
      apps,
      companyApps,
      themeInstallations,
      payoutSettings: payoutSettingsPayload,
    });
  }

  async requestPayout(userId, payload = {}) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      const error = new Error('Developer context is required');
      error.code = 'DEVELOPER_REQUIRED';
      throw error;
    }

    const report = await this.getDeveloperAnalytics(normalizedUserId);
    const { payoutSettings, summary } = report;
    if (!payoutSettings?.configured) {
      const error = new Error('أكمل بيانات استلام الأرباح (InstaPay أو الحساب البنكي) أولاً');
      error.code = 'PAYOUT_SETTINGS_REQUIRED';
      throw error;
    }

    const available = roundMoney(summary.availableBalance);
    const requestedAmount =
      payload.amount !== undefined && payload.amount !== null && payload.amount !== ''
        ? roundMoney(toSafeNumber(payload.amount, 0))
        : available;

    if (!Number.isFinite(requestedAmount) || requestedAmount < MIN_PAYOUT_AMOUNT) {
      const error = new Error(`الحد الأدنى لطلب السحب هو ${MIN_PAYOUT_AMOUNT} ج.م`);
      error.code = 'PAYOUT_BELOW_MINIMUM';
      throw error;
    }
    if (requestedAmount > available) {
      const error = new Error(`المبلغ المطلوب يتجاوز الرصيد المتاح للسحب (${available} ج.م)`);
      error.code = 'PAYOUT_INSUFFICIENT_BALANCE';
      throw error;
    }

    const nextRequest = {
      id: `pay_${crypto.randomBytes(6).toString('hex')}`,
      amount: requestedAmount,
      currency: 'EGP',
      method: payoutSettings.method,
      accountHolder: payoutSettings.accountHolder,
      bankName: payoutSettings.bankName,
      accountNumber: payoutSettings.accountNumber,
      status: 'PENDING',
      notes: normalizeText(payload.notes).slice(0, 400),
      adminNotes: '',
      transferReference: '',
      requestedAt: new Date().toISOString(),
      processedAt: null,
    };

    await runQuery(async (prisma) => {
      if (hasRelationalPayoutModels(prisma)) {
        await ensureThemePayoutTables(prisma);
        await prisma.themeDeveloperPayoutRequest.create({
          data: {
            id: nextRequest.id,
            developerUserId: normalizedUserId,
            amount: nextRequest.amount,
            currency: nextRequest.currency,
            method: nextRequest.method,
            accountHolder: nextRequest.accountHolder,
            bankName: nextRequest.bankName,
            accountNumber: nextRequest.accountNumber,
            status: nextRequest.status,
            notes: nextRequest.notes,
            adminNotes: '',
            transferReference: '',
            requestedAt: new Date(nextRequest.requestedAt),
          },
        });
      }
      const existing = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      });
      const currentSettings = parseUserSettingsJson(existing?.settings);
      const currentList = Array.isArray(currentSettings.themeDeveloperPayoutRequests)
        ? currentSettings.themeDeveloperPayoutRequests
        : [];
      const nextSettings = {
        ...currentSettings,
        themeDeveloperPayoutRequests: [nextRequest, ...currentList].slice(0, 100),
      };
      await prisma.user.update({
        where: { id: normalizedUserId },
        data: { settings: JSON.stringify(nextSettings) },
      });
    });

    return nextRequest;
  }

  async listAllPayoutRequestsForAdmin({ status = '' } = {}) {
    const developers = await this.list();
    if (developers.length === 0) return [];
    const devByUserId = new Map(developers.map((d) => [d.userId, d]));
    const userIds = developers.map((d) => d.userId).filter(Boolean);
    const normalizedFilter = normalizeText(status).toUpperCase();

    return runQuery(async (prisma) => {
      const users = await prisma.user.findMany({
        where: { id: { in: userIds } },
        select: { id: true, settings: true },
      });

      if (hasRelationalPayoutModels(prisma)) {
        await ensureThemePayoutTables(prisma);
        for (const u of users) {
          await ensureUserPayoutBackfilled(prisma, u.id, u.settings);
        }
        const rows = await prisma.themeDeveloperPayoutRequest.findMany({
          where: normalizedFilter ? { status: normalizedFilter } : undefined,
          orderBy: { requestedAt: 'desc' },
          take: 250,
        });
        return rows
          .filter((r) => devByUserId.has(r.developerUserId))
          .map((r) => {
            const dev = devByUserId.get(r.developerUserId);
            return {
              ...formatRelationalPayoutRequest(r),
              developerUserId: dev.userId,
              developerSlug: dev.slug,
              developerName: dev.displayName,
              developerSupportEmail: dev.supportEmail || '',
            };
          });
      }

      const flattened = [];
      for (const user of users) {
        const dev = devByUserId.get(user.id);
        if (!dev) continue;
        const requests = serializePayoutRequests(parseUserSettingsJson(user.settings));
        for (const reqItem of requests) {
          if (normalizedFilter && reqItem.status !== normalizedFilter) continue;
          flattened.push({
            ...reqItem,
            developerUserId: dev.userId,
            developerSlug: dev.slug,
            developerName: dev.displayName,
            developerSupportEmail: dev.supportEmail || '',
          });
        }
      }

      return flattened.sort(
        (a, b) => new Date(b.requestedAt || 0).getTime() - new Date(a.requestedAt || 0).getTime(),
      );
    });
  }

  async updatePayoutRequestStatusForAdmin({
    developerUserId,
    requestId,
    status,
    transferReference = '',
    adminNotes = '',
  }) {
    const normalizedUserId = normalizeText(developerUserId);
    const normalizedReqId = normalizeText(requestId);
    const nextStatus = normalizeText(status).toUpperCase();
    if (!normalizedUserId || !normalizedReqId || !['APPROVED', 'PAID', 'REJECTED'].includes(nextStatus)) {
      const error = new Error('بيانات تحديث طلب السحب غير صالحة');
      error.code = 'PAYOUT_UPDATE_INVALID';
      throw error;
    }

    return runQuery(async (prisma) => {
      const user = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      });
      if (!user) {
        const error = new Error('حساب المطور غير موجود');
        error.code = 'DEVELOPER_NOT_FOUND';
        throw error;
      }

      await ensureUserPayoutBackfilled(prisma, normalizedUserId, user.settings);

      const processedAtDate = new Date();
      let updatedItem = null;

      if (hasRelationalPayoutModels(prisma)) {
        const relRow = await prisma.themeDeveloperPayoutRequest.findUnique({
          where: { id: normalizedReqId },
        });
        if (relRow && relRow.developerUserId === normalizedUserId) {
          if (['PAID', 'REJECTED'].includes(String(relRow.status || '').toUpperCase())) {
            const error = new Error('تم حسم طلب السحب مسبقاً ولا يمكن تعديله');
            error.code = 'PAYOUT_REQUEST_LOCKED';
            throw error;
          }
          const updatedRel = await prisma.themeDeveloperPayoutRequest.update({
            where: { id: normalizedReqId },
            data: {
              status: nextStatus,
              transferReference:
                normalizeText(transferReference).slice(0, 120) || normalizeText(relRow.transferReference),
              adminNotes:
                normalizeText(adminNotes).slice(0, 400) || normalizeText(relRow.adminNotes),
              processedAt: processedAtDate,
            },
          });
          updatedItem = formatRelationalPayoutRequest(updatedRel);
        }
      }

      const currentSettings = parseUserSettingsJson(user.settings);
      const currentList = Array.isArray(currentSettings.themeDeveloperPayoutRequests)
        ? [...currentSettings.themeDeveloperPayoutRequests]
        : [];
      const index = currentList.findIndex((item) => normalizeText(item?.id) === normalizedReqId);

      if (!updatedItem && index === -1) {
        const error = new Error('طلب السحب غير موجود');
        error.code = 'PAYOUT_REQUEST_NOT_FOUND';
        throw error;
      }

      if (index !== -1) {
        const current = currentList[index];
        if (!updatedItem && ['PAID', 'REJECTED'].includes(String(current?.status || '').toUpperCase())) {
          const error = new Error('تم حسم طلب السحب مسبقاً ولا يمكن تعديله');
          error.code = 'PAYOUT_REQUEST_LOCKED';
          throw error;
        }
        updatedItem = updatedItem || {
          ...current,
          status: nextStatus,
          transferReference:
            normalizeText(transferReference).slice(0, 120) ||
            normalizeText(current.transferReference),
          adminNotes:
            normalizeText(adminNotes).slice(0, 400) || normalizeText(current.adminNotes),
          processedAt: processedAtDate.toISOString(),
        };
        currentList[index] = updatedItem;

        await prisma.user.update({
          where: { id: normalizedUserId },
          data: {
            settings: JSON.stringify({
              ...currentSettings,
              themeDeveloperPayoutRequests: currentList,
            }),
          },
        });
      }

      void themeNotificationService.notifyPayoutUpdate({
        developerUserId: normalizedUserId,
        payoutRequest: updatedItem,
      });

      return updatedItem;
    });
  }

  async createSupportTicket({
    slug,
    requesterName,
    requesterEmail,
    storeName = '',
    subject,
    message,
  } = {}) {
    const normalizedSlug = normalizeSlug(slug);
    const cleanName = normalizeText(requesterName).slice(0, 120);
    const cleanEmail = normalizeEmail(requesterEmail).slice(0, 200);
    const cleanStoreName = normalizeText(storeName).slice(0, 120);
    const cleanSubject = normalizeText(subject).slice(0, 160);
    const cleanMessage = normalizeText(message).slice(0, 2000);

    if (!normalizedSlug) {
      const error = new Error('معرّف القالب مطلوب');
      error.code = 'THEME_SLUG_REQUIRED';
      throw error;
    }
    if (cleanName.length < 2 || !isValidEmail(cleanEmail)) {
      const error = new Error('الاسم والبريد الإلكتروني مطلوبان بشكل صحيح');
      error.code = 'SUPPORT_REQUESTER_INVALID';
      throw error;
    }
    if (cleanSubject.length < 3 || cleanMessage.length < 10) {
      const error = new Error('أدخل عنواناً واضحاً وتفاصيل استفسارك (10 أحرف على الأقل)');
      error.code = 'SUPPORT_MESSAGE_TOO_SHORT';
      throw error;
    }

    return runQuery(async (prisma) => {
      const ownerRelease = await prisma.themeRelease.findFirst({
        where: { slug: normalizedSlug, status: 'PUBLISHED', developerId: { not: null } },
        orderBy: { publishedAt: 'desc' },
        select: { developerId: true },
      });
      if (!ownerRelease?.developerId) {
        const error = new Error('هذا القالب رسمي من MaxP — يمكنك مراسلة دعم المنصة مباشرة');
        error.code = 'THEME_SUPPORT_NO_DEVELOPER';
        throw error;
      }

      const [developer, devUser] = await Promise.all([
        prisma.themeDeveloper.findUnique({
          where: { userId: ownerRelease.developerId },
          select: { userId: true, displayName: true, supportEmail: true, status: true },
        }),
        prisma.user.findUnique({
          where: { id: ownerRelease.developerId },
          select: { id: true, settings: true },
        }),
      ]);
      if (!devUser) {
        const error = new Error('حساب المطوّر غير متاح حالياً');
        error.code = 'DEVELOPER_NOT_FOUND';
        throw error;
      }

      const ticket = {
        id: `tkt_${crypto.randomBytes(6).toString('hex')}`,
        slug: normalizedSlug,
        requesterName: cleanName,
        requesterEmail: cleanEmail,
        storeName: cleanStoreName,
        subject: cleanSubject,
        message: cleanMessage,
        status: 'OPEN',
        replyBody: '',
        repliedAt: null,
        createdAt: new Date().toISOString(),
      };

      const currentSettings = parseUserSettingsJson(devUser.settings);
      const currentTickets = Array.isArray(currentSettings.themeDeveloperSupportTickets)
        ? currentSettings.themeDeveloperSupportTickets
        : [];
      await prisma.user.update({
        where: { id: devUser.id },
        data: {
          settings: JSON.stringify({
            ...currentSettings,
            themeDeveloperSupportTickets: [ticket, ...currentTickets].slice(0, 150),
          }),
        },
      });

      void themeNotificationService.notifySupportTicket({ developer, ticket });
      return ticket;
    });
  }

  async listSupportTickets(developerUserId) {
    const normalizedUserId = normalizeText(developerUserId);
    if (!normalizedUserId) return [];
    const user = await runQuery((prisma) =>
      prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      }),
    );
    return serializeSupportTickets(parseUserSettingsJson(user?.settings));
  }

  async replyToSupportTicket({
    developerUserId,
    ticketId,
    replyBody = '',
    status = 'REPLIED',
    developerName = '',
  } = {}) {
    const normalizedUserId = normalizeText(developerUserId);
    const normalizedTicketId = normalizeText(ticketId);
    const cleanReply = normalizeText(replyBody).slice(0, 2000);
    const nextStatus = SUPPORT_TICKET_STATUSES.has(String(status || '').toUpperCase())
      ? String(status).toUpperCase()
      : 'REPLIED';

    if (!normalizedUserId || !normalizedTicketId) {
      const error = new Error('بيانات تذكرة الدعم غير مكتملة');
      error.code = 'SUPPORT_TICKET_INVALID';
      throw error;
    }
    if (nextStatus !== 'CLOSED' && cleanReply.length < 2) {
      const error = new Error('نص الرد على التذكرة مطلوب');
      error.code = 'SUPPORT_REPLY_REQUIRED';
      throw error;
    }

    return runQuery(async (prisma) => {
      const user = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { id: true, settings: true },
      });
      if (!user) {
        const error = new Error('حساب المطوّر غير موجود');
        error.code = 'DEVELOPER_NOT_FOUND';
        throw error;
      }

      const currentSettings = parseUserSettingsJson(user.settings);
      const currentTickets = Array.isArray(currentSettings.themeDeveloperSupportTickets)
        ? [...currentSettings.themeDeveloperSupportTickets]
        : [];
      const idx = currentTickets.findIndex((t) => normalizeText(t?.id) === normalizedTicketId);
      if (idx === -1) {
        const error = new Error('التذكرة غير موجودة');
        error.code = 'SUPPORT_TICKET_NOT_FOUND';
        throw error;
      }

      const updatedTicket = {
        ...currentTickets[idx],
        status: nextStatus,
        ...(cleanReply
          ? { replyBody: cleanReply, repliedAt: new Date().toISOString() }
          : {}),
      };
      currentTickets[idx] = updatedTicket;

      await prisma.user.update({
        where: { id: user.id },
        data: {
          settings: JSON.stringify({
            ...currentSettings,
            themeDeveloperSupportTickets: currentTickets,
          }),
        },
      });

      if (cleanReply) {
        void themeNotificationService.notifyTicketReply({
          ticket: updatedTicket,
          developerName,
          replyBody: cleanReply,
        });
      }

      return serializeSupportTickets({ themeDeveloperSupportTickets: [updatedTicket] })[0];
    });
  }

  async getPublicDeveloperPortfolio(slug) {
    const normalizedSlug = normalizeSlug(slug);
    if (!normalizedSlug) return null;

    const developer = await runQuery((prisma) =>
      prisma.themeDeveloper.findUnique({
        where: { slug: normalizedSlug },
      }),
    );
    if (!developer || developer.status !== 'ACTIVE') {
      return null;
    }

    const { storefrontThemeCatalogService } = require('../storefrontThemeCatalogService');
    const catalog = await storefrontThemeCatalogService.getCompanyCatalog({
      companyId: '',
      currentThemeId: '',
      includeUnavailable: false,
    });
    const themes = catalog.filter(
      (item) => item?.developer?.slug === developer.slug,
    );

    const totalInstalls = themes.reduce(
      (sum, item) => sum + Math.max(0, Number(item.usageStats?.installCount ?? item.installCount ?? 0)),
      0,
    );
    const totalReviews = themes.reduce(
      (sum, item) => sum + Math.max(0, Number(item.reviewCount ?? 0)),
      0,
    );
    const weightedRating = themes.reduce(
      (sum, item) => sum + Math.max(0, Number(item.rating ?? 0)) * Math.max(0, Number(item.reviewCount ?? 0)),
      0,
    );

    return {
      developer: {
        slug: developer.slug,
        displayName: developer.displayName,
        bio: developer.bio || '',
        website: developer.website || '',
        supportEmail: developer.supportEmail || '',
        joinedAt: developer.createdAt,
      },
      stats: {
        themesCount: themes.length,
        totalInstalls,
        totalReviews,
        averageRating: totalReviews > 0 ? roundMoney(weightedRating / totalReviews) : 0,
      },
      themes,
    };
  }

  async listCliTokens(userId) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) return [];
    const user = await runQuery((prisma) =>
      prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { settings: true },
      }),
    );
    const settingsObj = parseUserSettingsJson(user?.settings);
    const rawList = Array.isArray(settingsObj.themeDeveloperCliTokens)
      ? settingsObj.themeDeveloperCliTokens
      : [];
    const nowMs = Date.now();
    return rawList
      .filter((entry) => {
        if (!entry || !normalizeText(entry.id) || entry.revokedAt) return false;
        if (entry.expiresAt) {
          const expMs = new Date(entry.expiresAt).getTime();
          if (Number.isFinite(expMs) && expMs <= nowMs) return false;
        }
        return true;
      })
      .map((entry) => ({
        id: normalizeText(entry.id),
        name: normalizeText(entry.name) || 'CLI / GitHub Actions',
        tokenPrefix: normalizeText(entry.tokenPrefix),
        createdAt: entry.createdAt || null,
        expiresAt: entry.expiresAt || null,
        lastUsedAt: entry.lastUsedAt || null,
      }))
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }

  async createCliToken(userId, payload = {}) {
    const normalizedUserId = normalizeText(userId);
    if (!normalizedUserId) {
      const error = new Error('Developer context is required');
      error.code = 'DEVELOPER_REQUIRED';
      throw error;
    }

    const tokenName = (normalizeText(payload.name) || 'CLI / GitHub Actions').slice(0, 80);
    const rawDays = payload.expiresInDays !== undefined && payload.expiresInDays !== null
      ? Number.parseInt(String(payload.expiresInDays), 10)
      : DEFAULT_CLI_TOKEN_DAYS;
    if (!Number.isFinite(rawDays) || rawDays < 1 || rawDays > MAX_CLI_TOKEN_DAYS) {
      const error = new Error(`مدة صلاحية التوكن يجب أن تكون بين 1 و ${MAX_CLI_TOKEN_DAYS} يوماً`);
      error.code = 'CLI_TOKEN_EXPIRY_INVALID';
      throw error;
    }

    return runQuery(async (prisma) => {
      const user = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: {
          id: true,
          email: true,
          role: true,
          merchantId: true,
          companyId: true,
          isActive: true,
          settings: true,
        },
      });
      if (!user || user.isActive === false) {
        const error = new Error('الحساب غير نشط أو غير موجود');
        error.code = 'DEVELOPER_ACCOUNT_INACTIVE';
        throw error;
      }

      const settingsObj = parseUserSettingsJson(user.settings);
      const nowMs = Date.now();
      const existingActive = (Array.isArray(settingsObj.themeDeveloperCliTokens)
        ? settingsObj.themeDeveloperCliTokens
        : []
      ).filter((entry) => {
        if (!entry || !normalizeText(entry.id) || entry.revokedAt) return false;
        if (entry.expiresAt) {
          const expMs = new Date(entry.expiresAt).getTime();
          if (Number.isFinite(expMs) && expMs <= nowMs) return false;
        }
        return true;
      });

      if (existingActive.length >= MAX_CLI_TOKENS) {
        const error = new Error(`تم الوصول للحد الأقصى للتوكنات النشطة (${MAX_CLI_TOKENS}) — احذف توكناً قديماً أولاً`);
        error.code = 'CLI_TOKEN_LIMIT_REACHED';
        throw error;
      }

      const jti = `tdv_${crypto.randomBytes(8).toString('hex')}`;
      const createdAt = new Date(nowMs);
      const expiresAt = new Date(nowMs + rawDays * 86400_000);
      const token = jwt.sign(
        {
          userId: user.id,
          email: user.email,
          role: user.role,
          merchantId: user.merchantId || null,
          companyId: user.companyId || null,
          tokenType: THEME_DEVELOPER_CLI_TOKEN_TYPE,
          jti,
        },
        getJwtSecret(),
        { expiresIn: `${rawDays}d` },
      );

      const tokenPrefix = token.length > 24
        ? `${token.slice(0, 14)}...${token.slice(-6)}`
        : `${token.slice(0, 8)}...`;

      const record = {
        id: jti,
        name: tokenName,
        tokenPrefix,
        createdAt: createdAt.toISOString(),
        expiresAt: expiresAt.toISOString(),
        lastUsedAt: null,
      };

      const nextSettings = {
        ...settingsObj,
        themeDeveloperCliTokens: [record, ...existingActive].slice(0, MAX_CLI_TOKENS),
      };
      await prisma.user.update({
        where: { id: user.id },
        data: { settings: JSON.stringify(nextSettings) },
      });

      return { token, tokenRecord: record };
    });
  }

  async revokeCliToken(userId, tokenId) {
    const normalizedUserId = normalizeText(userId);
    const normalizedTokenId = normalizeText(tokenId);
    if (!normalizedUserId || !normalizedTokenId) {
      const error = new Error('معرّف التوكن مطلوب');
      error.code = 'CLI_TOKEN_INVALID';
      throw error;
    }

    return runQuery(async (prisma) => {
      const user = await prisma.user.findUnique({
        where: { id: normalizedUserId },
        select: { id: true, settings: true },
      });
      if (!user) {
        const error = new Error('حساب المطور غير موجود');
        error.code = 'DEVELOPER_NOT_FOUND';
        throw error;
      }

      const settingsObj = parseUserSettingsJson(user.settings);
      const existingList = Array.isArray(settingsObj.themeDeveloperCliTokens)
        ? settingsObj.themeDeveloperCliTokens
        : [];
      const exists = existingList.some((entry) => normalizeText(entry?.id) === normalizedTokenId);
      if (!exists) {
        const error = new Error('التوكن غير موجود');
        error.code = 'CLI_TOKEN_NOT_FOUND';
        throw error;
      }

      const nextList = existingList.filter(
        (entry) => normalizeText(entry?.id) !== normalizedTokenId,
      );
      await prisma.user.update({
        where: { id: user.id },
        data: {
          settings: JSON.stringify({
            ...settingsObj,
            themeDeveloperCliTokens: nextList,
          }),
        },
      });

      return { id: normalizedTokenId, revoked: true };
    });
  }
}

const themeDeveloperService = new ThemeDeveloperService();

module.exports = {
  themeDeveloperService,
  ThemeDeveloperService,
  THEME_DEVELOPER_ROLE,
  buildDeveloperAnalyticsReport,
  serializePayoutSettings,
  serializePayoutRequests,
  serializeSupportTickets,
  PLATFORM_FEE_RATE,
  ESCROW_HOLD_DAYS,
  MIN_PAYOUT_AMOUNT,
};
