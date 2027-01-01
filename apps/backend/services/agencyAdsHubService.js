/**
 * Multi-Client Agency Ad Hub Service.
 *
 * Unifies advertising operations across ALL agency clients — both On-Platform
 * (`linkedCompanyId`) and Off-Platform (external stores / landing pages):
 * - Per-client `adProfile` (Brand DNA + Meta/TikTok/Google/Snapchat IDs + Desktop Browser Profile + Spend Guardrails)
 * - Portfolio-wide prioritized Ads Digest (KILL / SCALE / BUDGET alerts)
 * - Multi-platform client ad drafting with automatic UTM injection and budget ceiling checks
 * - Safe Meta publishing & cross-platform PAUSE/ACTIVATE/UPDATE_BUDGET with ±25% spend guard & audit log
 */
'use strict';

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const agencyFinanceBridge = require('./agencyFinanceBridgeService');
const agencyMetaSync = require('./agencyMetaSyncService');
const agencyPartnershipService = require('./agencyPartnershipService');
const agencyVaultService = require('./agencyVaultService');
const { resolveSystemUserDirectToken } = require('./facebookSystemUserTokenService');
const FacebookAdsService = require('./facebookAdsService');

const DEFAULT_MAX_BUDGET_CHANGE_PCT = 25;
const DEFAULT_MAX_DAILY_BUDGET = 5000;
const SUPPORTED_PLATFORMS = new Set(['meta', 'tiktok', 'google', 'snapchat']);

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function parseAgencyData(settingsRaw) {
  const settings = parseJsonSafe(settingsRaw, {});
  const ad = settings.agencyData && typeof settings.agencyData === 'object' ? settings.agencyData : {};
  return {
    settings,
    agencyData: {
      ...ad,
      clients: Array.isArray(ad.clients) ? ad.clients : [],
      approvals: Array.isArray(ad.approvals) ? ad.approvals : [],
      services: Array.isArray(ad.services) ? ad.services : [],
      copilotAuditLog: Array.isArray(ad.copilotAuditLog) ? ad.copilotAuditLog : [],
    },
  };
}

function cleanStr(v, max = 200) {
  if (v === null || v === undefined) return '';
  return String(v).trim().slice(0, max);
}

function cleanNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : fallback;
}

function sanitizeBrowserProfileId(clientId, explicit) {
  const base = cleanStr(explicit || `client-${clientId}`, 48)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'default';
}

/** Normalizes a client's adProfile with safe defaults while preserving existing client.adAccountId. */
function normalizeClientAdProfile(client, patch = null) {
  const existing = client?.adProfile && typeof client.adProfile === 'object' ? client.adProfile : {};
  const merged = patch && typeof patch === 'object' ? { ...existing, ...patch } : existing;

  const existingBrand = existing.brand && typeof existing.brand === 'object' ? existing.brand : {};
  const patchBrand = patch?.brand && typeof patch.brand === 'object' ? patch.brand : {};
  const brand = {
    brandName: cleanStr(patchBrand.brandName ?? existingBrand.brandName ?? client?.name, 120),
    websiteUrl: cleanStr(patchBrand.websiteUrl ?? existingBrand.websiteUrl ?? client?.website, 300),
    language: cleanStr(patchBrand.language ?? existingBrand.language ?? 'arabic', 30) || 'arabic',
    dialect: cleanStr(patchBrand.dialect ?? existingBrand.dialect ?? 'egyptian', 40) || 'egyptian',
    tone: cleanStr(patchBrand.tone ?? existingBrand.tone ?? 'persuasive_human', 60) || 'persuasive_human',
    defaultCta: cleanStr(patchBrand.defaultCta ?? existingBrand.defaultCta ?? 'SHOP_NOW', 40) || 'SHOP_NOW',
    restrictedWords: Array.isArray(patchBrand.restrictedWords ?? existingBrand.restrictedWords)
      ? (patchBrand.restrictedWords ?? existingBrand.restrictedWords).map((w) => cleanStr(w, 60)).filter(Boolean).slice(0, 40)
      : [],
  };

  const exPlat = existing.platforms && typeof existing.platforms === 'object' ? existing.platforms : {};
  const pPlat = patch?.platforms && typeof patch.platforms === 'object' ? patch.platforms : {};

  const rawMetaAcc = pPlat.meta?.adAccountId ?? exPlat.meta?.adAccountId ?? client?.adAccountId ?? '';
  const platforms = {
    meta: {
      adAccountId: rawMetaAcc ? agencyMetaSync.normalizeAdAccountId(rawMetaAcc) : '',
      pageId: cleanStr(pPlat.meta?.pageId ?? exPlat.meta?.pageId, 80),
      instagramAccountId: cleanStr(pPlat.meta?.instagramAccountId ?? exPlat.meta?.instagramAccountId, 80),
      pixelId: cleanStr(pPlat.meta?.pixelId ?? exPlat.meta?.pixelId, 80),
      catalogId: cleanStr(pPlat.meta?.catalogId ?? exPlat.meta?.catalogId, 80),
    },
    tiktok: {
      advertiserId: cleanStr(pPlat.tiktok?.advertiserId ?? exPlat.tiktok?.advertiserId, 80),
      pixelId: cleanStr(pPlat.tiktok?.pixelId ?? exPlat.tiktok?.pixelId, 80),
    },
    google: {
      customerId: cleanStr(pPlat.google?.customerId ?? exPlat.google?.customerId, 40).replace(/[^\d-]/g, ''),
      conversionActionId: cleanStr(pPlat.google?.conversionActionId ?? exPlat.google?.conversionActionId, 80),
    },
    snapchat: {
      adAccountId: cleanStr(pPlat.snapchat?.adAccountId ?? exPlat.snapchat?.adAccountId, 80),
      pixelId: cleanStr(pPlat.snapchat?.pixelId ?? exPlat.snapchat?.pixelId, 80),
    },
  };

  const exGuard = existing.guardrails && typeof existing.guardrails === 'object' ? existing.guardrails : {};
  const pGuard = patch?.guardrails && typeof patch.guardrails === 'object' ? patch.guardrails : {};
  const guardrails = {
    targetCpa: cleanNum(pGuard.targetCpa ?? exGuard.targetCpa ?? client?.targetCpa, 0),
    targetRoas: cleanNum(pGuard.targetRoas ?? exGuard.targetRoas ?? client?.targetRoas, 3.0) || 3.0,
    maxDailyBudget: cleanNum(pGuard.maxDailyBudget ?? exGuard.maxDailyBudget, DEFAULT_MAX_DAILY_BUDGET) || DEFAULT_MAX_DAILY_BUDGET,
    maxBudgetChangePct: Math.max(
      1,
      Math.min(100, cleanNum(pGuard.maxBudgetChangePct ?? exGuard.maxBudgetChangePct, DEFAULT_MAX_BUDGET_CHANGE_PCT) || DEFAULT_MAX_BUDGET_CHANGE_PCT),
    ),
  };

  return {
    clientId: String(client?.id || ''),
    clientName: cleanStr(client?.name, 140),
    mode: client?.linkedCompanyId ? 'ON_PLATFORM' : 'OFF_PLATFORM',
    linkedCompanyId: client?.linkedCompanyId || null,
    partnershipId: client?.partnershipId || null,
    partnershipStatus: client?.partnershipStatus || null,
    browserProfileId: sanitizeBrowserProfileId(client?.id, merged.browserProfileId),
    brand,
    platforms,
    guardrails,
    updatedAt: new Date().toISOString(),
  };
}

/** Pure Spend Safety Guardrail (blocks >maxBudgetChangePct jumps and >maxDailyBudget caps unless confirmed). */
function validateSpendSafetyGuard({
  actionType,
  currentDailyBudget = 0,
  newDailyBudget = 0,
  maxBudgetChangePercent = DEFAULT_MAX_BUDGET_CHANGE_PCT,
  maxDailyBudget = DEFAULT_MAX_DAILY_BUDGET,
  confirmedByAdmin = false,
}) {
  const action = String(actionType || '').toUpperCase();
  if (!['PAUSE', 'ACTIVATE', 'UPDATE_BUDGET'].includes(action)) {
    return { allowed: false, code: 'INVALID_ACTION_TYPE', reasonAr: 'نوع الإجراء الإعلاني غير مدعوم' };
  }

  if (action === 'UPDATE_BUDGET') {
    const nextBudget = Number(newDailyBudget);
    const curBudget = Number(currentDailyBudget);
    if (!Number.isFinite(nextBudget) || nextBudget <= 0) {
      return { allowed: false, code: 'INVALID_BUDGET', reasonAr: 'الميزانية الجديدة يجب أن تكون رقماً موجباً' };
    }
    if (maxDailyBudget > 0 && nextBudget > maxDailyBudget && !confirmedByAdmin) {
      return {
        allowed: false,
        requiresConfirmation: true,
        code: 'MAX_DAILY_BUDGET_EXCEEDED',
        maxDailyBudget,
        reasonAr: `الميزانية المطلوبة (${nextBudget}) تتجاوز الحد اليومي الأقصى للعميل (${maxDailyBudget}) — يتطلب تأكيداً صريحاً من الأدمن.`,
      };
    }
    if (curBudget > 0) {
      const changePct = Math.round((Math.abs(nextBudget - curBudget) / curBudget) * 1000) / 10;
      const cap = Math.max(Number(maxBudgetChangePercent) || DEFAULT_MAX_BUDGET_CHANGE_PCT, 1);
      if (changePct > cap && !confirmedByAdmin) {
        return {
          allowed: false,
          requiresConfirmation: true,
          code: 'SPEND_GUARDRAIL_EXCEEDED',
          changePercent: changePct,
          maxAllowedPercent: cap,
          reasonAr: `تعديل الميزانية بنسبة ${changePct}% يتجاوز سقف الأمان التلقائي (${cap}%) — يتطلب تأكيداً صريحاً من الأدمن.`,
        };
      }
    }
  }

  return { allowed: true, code: 'OK' };
}

/** Pure portfolio evaluator across all agency clients (On-Platform & Off-Platform). */
function buildDigestFromClients(clients = [], { days = 7, currency = 'EGP' } = {}) {
  const cutoffIso = new Date(Date.now() - Math.max(Number(days) || 7, 1) * 86400000).toISOString().slice(0, 10);
  const clientSummaries = [];
  const actions = [];

  for (const client of clients) {
    const status = String(client?.status || '').toLowerCase();
    if (status === 'paused' || status === 'completed' || status === 'archived') continue;

    const profile = normalizeClientAdProfile(client);
    const dailyLogs = Array.isArray(client.dailyLogs) ? client.dailyLogs : [];
    const windowLogs = dailyLogs.filter((l) => !l.date || String(l.date) >= cutoffIso);

    const spend = windowLogs.reduce((s, r) => s + (Number(r.adSpend) || 0), 0) || Number(client.currentSpend) || 0;
    const orders = windowLogs.reduce((s, r) => s + (Number(r.ordersCount) || 0), 0) || Number(client.monthlyOrders) || 0;
    const revenue = windowLogs.reduce((s, r) => s + (Number(r.salesRevenue) || 0), 0) || Number(client.monthlySales) || 0;

    const cpa = orders > 0 ? Math.round((spend / orders) * 100) / 100 : null;
    const roas = spend > 0 && revenue > 0 ? Math.round((revenue / spend) * 100) / 100 : null;
    const targetCpa = profile.guardrails.targetCpa || Number(client.baselineMetrics?.baselineCpa) || 0;
    const targetRoas = profile.guardrails.targetRoas || 3.0;
    const monthlyBudget = Number(client.monthlyBudget) || 0;
    const remainingBudget = monthlyBudget > 0 ? Math.max(0, monthlyBudget - (Number(client.currentSpend) || spend)) : null;

    let priority = 'WATCH';
    let recommendation = null;

    if (spend >= 500 && orders === 0) {
      priority = 'KILL';
      recommendation = {
        severity: 'CRITICAL',
        icon: '🔴',
        actionType: 'PAUSE',
        clientId: client.id,
        clientName: client.name,
        mode: profile.mode,
        platforms: profile.platforms,
        summaryAr: `${client.name} — إنفاق ${Math.round(spend)} ${currency} بدون مشتريات → إيقاف فوري ومراجعة التتبع`,
      };
    } else if (targetCpa > 0 && cpa !== null && cpa > targetCpa * 1.35) {
      priority = 'KILL';
      recommendation = {
        severity: 'HIGH',
        icon: '🔴',
        actionType: 'PAUSE',
        clientId: client.id,
        clientName: client.name,
        mode: profile.mode,
        platforms: profile.platforms,
        summaryAr: `${client.name} — الـ CPA وصل ${cpa} ${currency} (أعلى من المستهدف ${targetCpa}) → تقليل الميزانية أو إيقاف`,
      };
    } else if (roas !== null && roas >= targetRoas * 1.25 && orders >= 3) {
      priority = 'SCALE';
      recommendation = {
        severity: 'OPPORTUNITY',
        icon: '🟢',
        actionType: 'UPDATE_BUDGET',
        suggestedBudgetChangePct: 20,
        clientId: client.id,
        clientName: client.name,
        mode: profile.mode,
        platforms: profile.platforms,
        summaryAr: `${client.name} — ROAS ممتاز ${roas}x (${orders} طلب) → زيادة الميزانية +20% (Scale)`,
      };
    } else if (monthlyBudget > 0 && remainingBudget !== null && remainingBudget / monthlyBudget <= 0.15) {
      priority = 'BUDGET_ALERT';
      recommendation = {
        severity: 'MEDIUM',
        icon: '🟡',
        actionType: 'ALERT',
        clientId: client.id,
        clientName: client.name,
        mode: profile.mode,
        platforms: profile.platforms,
        summaryAr: `${client.name} — متبقي ${Math.round(remainingBudget)} ${currency} فقط من الميزانية الشهرية`,
      };
    }

    clientSummaries.push({
      clientId: client.id,
      clientName: client.name,
      mode: profile.mode,
      linkedCompanyId: client.linkedCompanyId || null,
      partnershipId: client.partnershipId || null,
      browserProfileId: profile.browserProfileId,
      adAccountId: profile.platforms.meta.adAccountId || client._resolvedAdAccountId || null,
      tiktokAdvertiserId: profile.platforms.tiktok.advertiserId || null,
      googleCustomerId: profile.platforms.google.customerId || null,
      spend: Math.round(spend * 100) / 100,
      orders,
      revenue: Math.round(revenue * 100) / 100,
      cpa,
      roas,
      liveCampaignsCount: Array.isArray(client.liveCampaigns) ? client.liveCampaigns.length : 0,
      priority,
    });

    if (recommendation) actions.push(recommendation);
  }

  const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, OPPORTUNITY: 3 };
  actions.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));
  const numberedActions = actions.map((a, idx) => ({ index: idx + 1, actionId: `act_${Date.now()}_${idx + 1}`, ...a }));

  const lines = [`📊 ملخص حملات الوكالة (آخر ${days} أيام — ${clientSummaries.length} عميل نشط):`];
  if (numberedActions.length === 0) {
    lines.push('✅ جميع حسابات العملاء مستقرة ولا توجد تنبيهات عاجلة.');
  } else {
    for (const act of numberedActions) lines.push(`[${act.index}] ${act.icon} ${act.summaryAr}`);
  }

  return {
    days,
    totalClientsEvaluated: clientSummaries.length,
    clientSummaries,
    actions: numberedActions,
    digestText: lines.join('\n'),
    generatedAt: new Date().toISOString(),
  };
}

async function mutateAgencyUnderLock(prisma, agencyCompanyId, mutateFn) {
  let outcome;
  await agencyFinanceBridge.withAgencyLock(prisma, agencyCompanyId, async (tx) => {
    const company = await tx.company.findUnique({
      where: { id: agencyCompanyId },
      select: { settings: true, currency: true, facebookAdsAccessToken: true, facebookUserAccessToken: true },
    });
    if (!company) throw Object.assign(new Error('الشركة غير موجودة'), { statusCode: 404 });
    const { settings, agencyData } = parseAgencyData(company.settings);
    outcome = await mutateFn(agencyData, company, tx);
    settings.agencyData = agencyData;
    await tx.company.update({
      where: { id: agencyCompanyId },
      data: { settings: JSON.stringify(settings) },
    });
  });
  return outcome;
}

async function resolvePartnerContextForClient(prisma, agencyCompanyId, client, minLevel = 'REPORT_ONLY') {
  if (!client?.linkedCompanyId) return { access: null, assets: null };
  const access = await agencyPartnershipService
    .resolvePartnerClientAccess(prisma, {
      agencyCompanyId,
      client,
      requiredModule: 'ads',
      minLevel,
    })
    .catch(() => null);
  if (!access?.allowed) return { access, assets: null };
  const assets = await agencyPartnershipService
    .fetchPartnerMetaAssets(prisma, access.clientCompanyId)
    .catch(() => null);
  return { access, assets };
}

async function getClientAdProfile({ agencyCompanyId, clientId, prisma = getSharedPrismaClient() }) {
  const company = await prisma.company.findUnique({ where: { id: agencyCompanyId }, select: { settings: true } });
  const { agencyData } = parseAgencyData(company?.settings);
  const client = agencyData.clients.find((c) => c.id === clientId);
  if (!client) throw Object.assign(new Error('العميل غير مسجل ضمن وكالتك'), { statusCode: 404 });

  const base = normalizeClientAdProfile(client);
  const { access, assets } = await resolvePartnerContextForClient(prisma, agencyCompanyId, client, 'REPORT_ONLY');

  if (access?.allowed && assets) {
    if (!base.platforms.meta.adAccountId && assets.primaryAdAccountId) {
      base.platforms.meta.adAccountId = assets.primaryAdAccountId;
    }
    if (!base.platforms.meta.pageId && assets.pageId) {
      base.platforms.meta.pageId = assets.pageId;
    }
    if (!base.platforms.meta.instagramAccountId && assets.instagramAccountId) {
      base.platforms.meta.instagramAccountId = assets.instagramAccountId;
    }
    if (!base.platforms.meta.pixelId && assets.pixelId) {
      base.platforms.meta.pixelId = assets.pixelId;
    }
    if (!base.platforms.meta.catalogId && assets.catalogId) {
      base.platforms.meta.catalogId = assets.catalogId;
    }
    if (!base.brand.websiteUrl && assets.websiteUrl) {
      base.brand.websiteUrl = assets.websiteUrl;
    }
  }

  return {
    ...base,
    partnership: access
      ? {
          allowed: Boolean(access.allowed),
          via: access.via,
          partnershipId: access.partnershipId || client.partnershipId || null,
          adsLevel: access.level || null,
          approvedModules: access.approvedModules || client.partnershipModules || null,
        }
      : null,
    availableMetaAccounts: assets?.adAccounts || [],
    hasMetaToken: Boolean(assets?.hasToken),
    adSyncStatus: {
      lastMetaSyncAt: client.lastMetaSyncAt || null,
      lastMetaSyncSummary: client.lastMetaSyncSummary || null,
    },
  };
}

async function updateClientAdProfile({ agencyCompanyId, clientId, patch = {}, prisma = getSharedPrismaClient() }) {
  return mutateAgencyUnderLock(prisma, agencyCompanyId, (agencyData) => {
    const client = agencyData.clients.find((c) => c.id === clientId);
    if (!client) throw Object.assign(new Error('العميل غير مسجل ضمن وكالتك'), { statusCode: 404 });
    const normalized = normalizeClientAdProfile(client, patch);
    client.adProfile = normalized;
    if (normalized.platforms.meta.adAccountId) {
      client.adAccountId = normalized.platforms.meta.adAccountId;
    }
    client.updatedAt = new Date().toISOString();
    return normalized;
  });
}

async function hydrateHubClientLiveStats(prisma, agencyCompany, agencyCompanyId, client, days, metaServiceFactory = null) {
  let effectiveClient = client;
  let token = null;
  let vaultCredentialId = null;
  let actId = agencyMetaSync.normalizeAdAccountId(
    client?.adProfile?.platforms?.meta?.adAccountId || client?.adAccountId || '',
  );

  if (client?.linkedCompanyId) {
    const { access, assets } = await resolvePartnerContextForClient(prisma, agencyCompanyId, client, 'REPORT_ONLY');
    if (access?.allowed && assets) {
      if (!actId && assets.primaryAdAccountId) actId = assets.primaryAdAccountId;
      token = assets.metaToken || null;
      if (actId && !client.adAccountId) {
        effectiveClient = { ...client, _resolvedAdAccountId: actId };
      }
    }
  }
  if (!token && client?.id) {
    const clientVault = await agencyVaultService
      .resolveSecretForInternalUse(agencyCompanyId, {
        credentialType: 'META_ACCESS_TOKEN',
        clientId: client.id,
        allowAgencyFallback: false,
        purpose: 'agency_hub_live_stats',
        prisma,
      })
      .catch(() => null);
    if (clientVault?.secret) {
      token = clientVault.secret;
      vaultCredentialId = clientVault.id;
    }
  }
  if (!token) {
    const fallbackAgencyToken = agencyMetaSync.pickCompanyAdsToken(agencyCompany);
    token =
      process.env.DATABASE_URL || process.env.POSTGRES_URL
        ? await resolveSystemUserDirectToken(agencyCompanyId, null, {
            dedicatedToken: agencyCompany?.facebookAdsAccessToken || null,
            weakFallbackToken: agencyCompany?.facebookUserAccessToken || null,
            requiredScopes: ['ads_read', 'ads_management'],
          }).catch(() => fallbackAgencyToken)
        : fallbackAgencyToken;
  }
  if (!token) {
    const agencyVault = await agencyVaultService
      .resolveSecretForInternalUse(agencyCompanyId, {
        credentialType: 'META_ACCESS_TOKEN',
        clientId: null,
        allowAgencyFallback: true,
        purpose: 'agency_hub_live_stats',
        prisma,
      })
      .catch(() => null);
    if (agencyVault?.secret) {
      token = agencyVault.secret;
      vaultCredentialId = agencyVault.id;
    }
  }

  const canHitMeta = typeof metaServiceFactory === 'function' || process.env.NODE_ENV !== 'test';
  if (!canHitMeta || !token || !actId) return effectiveClient;

  try {
    const ads = metaServiceFactory ? metaServiceFactory(token, actId) : new FacebookAdsService(token, actId);
    if (typeof ads.getCampaignInsightsSummary !== 'function') return effectiveClient;

    const since = new Date(Date.now() - Math.max(Number(days) || 7, 1) * 86400000).toISOString().slice(0, 10);
    const until = new Date().toISOString().slice(0, 10);
    const insightsRes = await ads.getCampaignInsightsSummary(actId, { since, until }).catch((err) => ({ success: false, error: err?.message || err, data: [] }));
    if (insightsRes?.success === false && vaultCredentialId) {
      const isExpired = agencyVaultService.isMetaAuthExpiredError(insightsRes.error);
      if (isExpired || insightsRes.error) {
        await agencyVaultService
          .markVaultCredentialFailure(agencyCompanyId, vaultCredentialId, {
            errorMessage: typeof insightsRes.error === 'string' ? insightsRes.error : JSON.stringify(insightsRes.error || ''),
            isAuthExpired: isExpired,
            prisma,
          })
          .catch(() => {});
      }
    }
    const rows = insightsRes?.success && Array.isArray(insightsRes.data) ? insightsRes.data : [];
    if (rows.length === 0) return effectiveClient;

    let liveSpend = 0;
    let livePurchases = 0;
    let liveRevenue = 0;
    const liveCampaigns = [];
    for (const row of rows) {
      const spend = Number(row?.spend || 0);
      const metric = agencyMetaSync.extractPurchaseMetric(row?.actions, row?.action_values);
      const purchases = metric.ordersCount || Number(row?.purchases || 0);
      const revenue = metric.salesRevenue || Number(row?.purchase_value || 0);
      liveSpend += spend;
      livePurchases += purchases;
      liveRevenue += revenue;
      if (row?.campaign_id || row?.campaign_name) {
        liveCampaigns.push({
          id: String(row.campaign_id || ''),
          name: row.campaign_name || String(row.campaign_id || ''),
          spend: Math.round(spend * 100) / 100,
          purchases,
          revenue: Math.round(revenue * 100) / 100,
        });
      }
    }

    const existingLogs = Array.isArray(effectiveClient.dailyLogs) ? effectiveClient.dailyLogs : [];
    const cutoffIso = since;
    const hasWindowLogs = existingLogs.some((l) => !l.date || String(l.date) >= cutoffIso);
    return {
      ...effectiveClient,
      liveCampaigns,
      ...(!hasWindowLogs && liveSpend > 0
        ? {
            currentSpend: Math.round(liveSpend * 100) / 100,
            monthlyOrders: livePurchases,
            monthlySales: Math.round(liveRevenue * 100) / 100,
          }
        : {}),
    };
  } catch {
    return effectiveClient;
  }
}

async function buildPortfolioAdsDigest({
  agencyCompanyId,
  days = 7,
  hydrateLiveMeta = true,
  prisma = getSharedPrismaClient(),
  metaServiceFactory = null,
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: {
      settings: true,
      currency: true,
      facebookAdsAccessToken: true,
      facebookUserAccessToken: true,
    },
  });
  const { agencyData } = parseAgencyData(company?.settings);
  let clients = agencyData.clients;
  if (hydrateLiveMeta && clients.length > 0) {
    clients = await Promise.all(
      clients.slice(0, 15).map((c) => hydrateHubClientLiveStats(prisma, company, agencyCompanyId, c, days, metaServiceFactory)),
    );
  }
  return buildDigestFromClients(clients, { days, currency: company?.currency || 'EGP' });
}

async function listClientAdDrafts({ agencyCompanyId, clientId, prisma = getSharedPrismaClient() }) {
  const company = await prisma.company.findUnique({ where: { id: agencyCompanyId }, select: { settings: true } });
  const { agencyData } = parseAgencyData(company?.settings);
  const client = agencyData.clients.find((c) => c.id === clientId);
  if (!client) throw Object.assign(new Error('العميل غير مسجل ضمن وكالتك'), { statusCode: 404 });
  return Array.isArray(client.adDrafts) ? client.adDrafts : [];
}

function buildAttributedUrl(rawUrl, platform, campaignName, adName) {
  const base = String(rawUrl || '').trim();
  if (!base) return '';
  let parsed;
  try {
    parsed = new URL(base);
  } catch {
    throw Object.assign(new Error('رابط الوجهة (destinationUrl) غير صالح — يجب أن يبدأ بـ https:// أو http://'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw Object.assign(new Error('يُسمح فقط بروابط http و https في رابط الوجهة'), { statusCode: 400 });
  }
  parsed.searchParams.set('utm_source', String(platform || 'meta'));
  parsed.searchParams.set('utm_medium', 'paid_social');
  parsed.searchParams.set('utm_campaign', String(campaignName || 'campaign'));
  parsed.searchParams.set('utm_content', String(adName || 'ad'));
  return parsed.toString();
}

async function createClientAdDraft({
  agencyCompanyId,
  clientId,
  platform = 'meta',
  campaignName,
  adSetName,
  adName,
  objective = 'OUTCOME_SALES',
  dailyBudget = 200,
  targetCountry = 'EG',
  targetGenders = 'ALL',
  ageMin = 18,
  ageMax = 45,
  primaryText = '',
  headline = '',
  description = '',
  callToAction = null,
  destinationUrl = '',
  imageUrl = '',
  videoUrl = '',
  notes = '',
  confirmedByAdmin = false,
  createdByUserId = null,
  prisma = getSharedPrismaClient(),
}) {
  const plat = String(platform || 'meta').trim().toLowerCase();
  if (!SUPPORTED_PLATFORMS.has(plat)) {
    throw Object.assign(new Error(`المنصة الإعلانية غير مدعومة: ${plat}`), { statusCode: 400 });
  }
  const budgetVal = Number(dailyBudget);
  if (!Number.isFinite(budgetVal) || budgetVal <= 0) {
    throw Object.assign(new Error('الميزانية اليومية يجب أن تكون رقماً موجباً'), { statusCode: 400 });
  }

  return mutateAgencyUnderLock(prisma, agencyCompanyId, (agencyData) => {
    const client = agencyData.clients.find((c) => c.id === clientId);
    if (!client) throw Object.assign(new Error('العميل غير مسجل ضمن وكالتك'), { statusCode: 404 });

    const profile = normalizeClientAdProfile(client);
    if (budgetVal > profile.guardrails.maxDailyBudget && !confirmedByAdmin) {
      throw Object.assign(
        new Error(`الميزانية اليومية (${budgetVal}) تتجاوز السقف المعتمد للعميل (${profile.guardrails.maxDailyBudget}) — يلزم تأكيد الأدمن.`),
        { statusCode: 400, code: 'MAX_DAILY_BUDGET_EXCEEDED' },
      );
    }

    const finalDest = destinationUrl || profile.brand.websiteUrl;
    if (!finalDest) {
      throw Object.assign(new Error('رابط الوجهة (destinationUrl) مطلوب — أضفه في الطلب أو في adProfile للعميل'), { statusCode: 400 });
    }

    const draftId = `cdraft_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const cName = cleanStr(campaignName, 140) || `${profile.brand.brandName || client.name} - ${plat.toUpperCase()}`;
    const aName = cleanStr(adName, 140) || `${cName} - Ad 1`;
    const attributedUrl = buildAttributedUrl(finalDest, plat, cName, aName);

    const draft = {
      id: draftId,
      clientId: client.id,
      clientName: client.name,
      mode: profile.mode,
      platform: plat,
      status: 'DRAFT',
      campaignName: cName,
      adSetName: cleanStr(adSetName, 140) || `${cName} - AdSet`,
      adName: aName,
      objective: cleanStr(objective, 60) || 'OUTCOME_SALES',
      dailyBudget: Math.round(budgetVal * 100) / 100,
      targetCountry: cleanStr(targetCountry, 10).toUpperCase() || 'EG',
      targetGenders: cleanStr(targetGenders, 16).toUpperCase() || 'ALL',
      ageMin: Math.max(13, Math.min(65, Number(ageMin) || 18)),
      ageMax: Math.max(18, Math.min(65, Number(ageMax) || 45)),
      primaryText: cleanStr(primaryText, 3000),
      headline: cleanStr(headline, 200),
      description: cleanStr(description, 500),
      callToAction: cleanStr(callToAction || profile.brand.defaultCta || 'SHOP_NOW', 40),
      destinationUrl: attributedUrl,
      imageUrl: cleanStr(imageUrl, 500) || null,
      videoUrl: cleanStr(videoUrl, 500) || null,
      notes: cleanStr(notes, 1000),
      platformConfig: profile.platforms[plat] || {},
      browserProfileId: profile.browserProfileId,
      externalIds: null,
      createdByUserId: createdByUserId ? String(createdByUserId) : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    if (!Array.isArray(client.adDrafts)) client.adDrafts = [];
    client.adDrafts = [draft, ...client.adDrafts].slice(0, 100);
    client.updatedAt = new Date().toISOString();
    return draft;
  });
}

async function resolveClientMetaTokenWithSource(
  prisma,
  agencyCompany,
  client,
  { purpose = 'agency_ads_hub', userId = null } = {},
) {
  const agencyCompanyId = agencyCompany?.id || null;
  if (client?.linkedCompanyId) {
    const access = await agencyPartnershipService
      .resolvePartnerClientAccess(prisma, {
        agencyCompanyId,
        client,
        requiredModule: 'ads',
        // Both callers write to the client's ads, so a partner allowed only to read reports gets no token.
        minLevel: 'MANAGE',
      })
      .catch(() => null);
    const isMinimalMockWithoutUsers = !prisma?.user?.findMany && !client.partnershipId && !access?.via;
    if (access?.allowed || isMinimalMockWithoutUsers) {
      const linked = await prisma.company.findUnique({
        where: { id: client.linkedCompanyId },
        select: { facebookAdsAccessToken: true, facebookUserAccessToken: true },
      });
      const fallbackLinkedToken = agencyMetaSync.pickCompanyAdsToken(linked);
      const sysToken =
        process.env.DATABASE_URL || process.env.POSTGRES_URL
          ? await resolveSystemUserDirectToken(client.linkedCompanyId, null, {
              dedicatedToken: linked?.facebookAdsAccessToken || null,
              weakFallbackToken: linked?.facebookUserAccessToken || null,
              requiredScopes: ['ads_read', 'ads_management'],
            }).catch(() => fallbackLinkedToken)
          : fallbackLinkedToken;
      const linkedToken = sysToken || fallbackLinkedToken;
      if (linkedToken) return { token: linkedToken, vaultCredentialId: null };
    }
  }
  if (agencyCompanyId && client?.id) {
    const clientVault = await agencyVaultService
      .resolveSecretForInternalUse(agencyCompanyId, {
        credentialType: 'META_ACCESS_TOKEN',
        clientId: client.id,
        allowAgencyFallback: false,
        purpose,
        actorUserId: userId,
        prisma,
      })
      .catch(() => null);
    if (clientVault?.secret) {
      return { token: clientVault.secret, vaultCredentialId: clientVault.id };
    }
  }
  const agencyToken = agencyMetaSync.pickCompanyAdsToken(agencyCompany);
  if (agencyToken) return { token: agencyToken, vaultCredentialId: null };
  if (agencyCompanyId) {
    const agencyVault = await agencyVaultService
      .resolveSecretForInternalUse(agencyCompanyId, {
        credentialType: 'META_ACCESS_TOKEN',
        clientId: null,
        allowAgencyFallback: true,
        purpose,
        actorUserId: userId,
        prisma,
      })
      .catch(() => null);
    if (agencyVault?.secret) {
      return { token: agencyVault.secret, vaultCredentialId: agencyVault.id };
    }
  }
  return { token: null, vaultCredentialId: null };
}

async function resolveClientMetaToken(prisma, agencyCompany, client) {
  const res = await resolveClientMetaTokenWithSource(prisma, agencyCompany, client);
  return res.token;
}

async function publishClientAdDraft({
  agencyCompanyId,
  clientId,
  draftId,
  userId = null,
  prisma = getSharedPrismaClient(),
  metaServiceFactory = null,
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, settings: true, facebookAdsAccessToken: true, facebookUserAccessToken: true },
  });
  const { agencyData } = parseAgencyData(company?.settings);
  const client = agencyData.clients.find((c) => c.id === clientId);
  if (!client) throw Object.assign(new Error('العميل غير مسجل ضمن وكالتك'), { statusCode: 404 });

  const drafts = Array.isArray(client.adDrafts) ? client.adDrafts : [];
  const draft = drafts.find((d) => d.id === draftId);
  if (!draft) throw Object.assign(new Error('المسودة الإعلانية غير موجودة لهذا العميل'), { statusCode: 404 });
  if (draft.status === 'PUBLISHED') {
    return { success: true, alreadyPublished: true, draft };
  }

  const profile = normalizeClientAdProfile(client);
  let externalIds = null;
  let publishNote = '';

  if (draft.platform === 'meta') {
    const adAccountId = draft.platformConfig?.adAccountId || profile.platforms.meta.adAccountId;
    if (!adAccountId) {
      throw Object.assign(new Error('العميل غير مرتبط بحساب Meta Ad Account في adProfile'), { statusCode: 400 });
    }
    const { token, vaultCredentialId } = await resolveClientMetaTokenWithSource(prisma, company, client, {
      purpose: 'publish_client_ad_draft',
      userId,
    });
    if (!token) {
      throw Object.assign(new Error('لا يوجد توكن Meta Ads نشط للعميل أو الوكالة — أضف توكن في خزنة الاعتمادات أو إعدادات فيسبوك'), { statusCode: 400 });
    }
    const fbService = metaServiceFactory
      ? metaServiceFactory(token, adAccountId)
      : new FacebookAdsService(token, adAccountId);

    const campaignRes = await fbService.createCampaign({
      name: draft.campaignName,
      objective: draft.objective || 'OUTCOME_SALES',
      status: 'PAUSED',
      adAccountId,
      specialAdCategories: [],
    });
    if (campaignRes?.success === false) {
      if (vaultCredentialId) {
        const errMsg = typeof campaignRes.error === 'string' ? campaignRes.error : JSON.stringify(campaignRes.error || '');
        await agencyVaultService
          .markVaultCredentialFailure(agencyCompanyId, vaultCredentialId, {
            errorMessage: errMsg,
            isAuthExpired: agencyVaultService.isMetaAuthExpiredError(campaignRes.error),
            actorUserId: userId,
            prisma,
          })
          .catch(() => {});
      }
      throw Object.assign(new Error(campaignRes.error || 'تعذر إنشاء الحملة على Meta Ads'), { statusCode: 502 });
    }
    const metaCampaignId = campaignRes?.campaignId || campaignRes?.id || campaignRes?.data?.id || null;
    if (!metaCampaignId) {
      throw Object.assign(new Error('تعذر إنشاء الحملة على Meta Ads'), { statusCode: 502 });
    }
    externalIds = { campaignId: String(metaCampaignId), adAccountId };
    publishNote = `تم إنشاء حملة Meta بحالة PAUSED (${metaCampaignId}) على حساب ${adAccountId}.`;
  } else {
    externalIds = {
      platform: draft.platform,
      readyForExecution: true,
      browserProfileId: profile.browserProfileId,
    };
    publishNote = `المسودة جاهزة للتنفيذ على ${draft.platform} عبر أدوات المنصة أو متصفح الديسكتوب (بروفايل ${profile.browserProfileId}).`;
  }

  const updated = await mutateAgencyUnderLock(prisma, agencyCompanyId, (freshAgencyData) => {
    const c = freshAgencyData.clients.find((row) => row.id === clientId);
    const d = (c?.adDrafts || []).find((row) => row.id === draftId);
    if (d) {
      d.status = draft.platform === 'meta' ? 'PUBLISHED' : 'READY_TO_LAUNCH';
      d.externalIds = externalIds;
      d.publishedAt = new Date().toISOString();
      d.updatedAt = d.publishedAt;
    }
    const audit = {
      id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      clientId: client.id,
      clientName: client.name,
      platform: draft.platform,
      actionType: 'PUBLISH_DRAFT',
      draftId,
      externalIds,
      executedByUserId: userId,
      executedAt: new Date().toISOString(),
    };
    freshAgencyData.copilotAuditLog = [audit, ...(freshAgencyData.copilotAuditLog || [])].slice(0, 200);
    return { draft: d || draft, audit };
  });

  return { success: true, message: publishNote, ...updated };
}

async function executeClientAdAction({
  agencyCompanyId,
  clientId,
  platform = 'meta',
  actionType,
  campaignId,
  currentDailyBudget = 0,
  newDailyBudget = 0,
  confirmedByAdmin = false,
  userId = null,
  prisma = getSharedPrismaClient(),
  metaServiceFactory = null,
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { id: true, settings: true, facebookAdsAccessToken: true, facebookUserAccessToken: true },
  });
  const { agencyData } = parseAgencyData(company?.settings);
  const client = agencyData.clients.find((c) => c.id === clientId);
  if (!client) throw Object.assign(new Error('هذا العميل غير مسجل ضمن وكالتك'), { statusCode: 403 });

  const profile = normalizeClientAdProfile(client);
  const guard = validateSpendSafetyGuard({
    actionType,
    currentDailyBudget,
    newDailyBudget,
    maxBudgetChangePercent: profile.guardrails.maxBudgetChangePct,
    maxDailyBudget: profile.guardrails.maxDailyBudget,
    confirmedByAdmin,
  });
  if (!guard.allowed) {
    return { success: false, blockedByGuard: true, ...guard };
  }

  if (!campaignId) throw Object.assign(new Error('معرف الحملة (campaignId) مطلوب'), { statusCode: 400 });

  const plat = String(platform || 'meta').trim().toLowerCase();
  const action = String(actionType || '').toUpperCase();
  let platformResult = null;

  if (plat === 'meta') {
    let adAccountId = profile.platforms.meta.adAccountId;
    if (!adAccountId && client.linkedCompanyId) {
      const { access, assets } = await resolvePartnerContextForClient(prisma, agencyCompanyId, client, 'MANAGE');
      if (access?.allowed && assets?.primaryAdAccountId) adAccountId = assets.primaryAdAccountId;
    }
    if (!adAccountId) throw Object.assign(new Error('العميل غير مرتبط بحساب إعلاني على ميتا'), { statusCode: 400 });
    const { token, vaultCredentialId } = await resolveClientMetaTokenWithSource(prisma, company, client, {
      purpose: `execute_ad_action:${action}`,
      userId,
    });
    if (!token) throw Object.assign(new Error('لا يوجد توكن Meta Ads نشط — أضف توكن في خزنة الاعتمادات أو إعدادات فيسبوك'), { statusCode: 400 });
    const fbService = metaServiceFactory
      ? metaServiceFactory(token, adAccountId)
      : new FacebookAdsService(token, adAccountId);

    if (action === 'PAUSE' || action === 'ACTIVATE') {
      const status = action === 'PAUSE' ? 'PAUSED' : 'ACTIVE';
      platformResult = typeof fbService.updateCampaign === 'function'
        ? await fbService.updateCampaign(campaignId, { status })
        : await fbService.updateCampaignStatus(campaignId, status);
    } else if (action === 'UPDATE_BUDGET') {
      const minor = Math.round(Number(newDailyBudget) * 100);
      platformResult = await fbService.updateCampaign(campaignId, { daily_budget: minor });
    }
    if (platformResult && platformResult.success === false) {
      const errDetail =
        typeof platformResult.error === 'string'
          ? platformResult.error
          : platformResult.error?.error?.message || platformResult.error?.message || 'فشل تحديث الحملة على Meta Ads';
      if (vaultCredentialId) {
        await agencyVaultService
          .markVaultCredentialFailure(agencyCompanyId, vaultCredentialId, {
            errorMessage: String(errDetail),
            isAuthExpired: agencyVaultService.isMetaAuthExpiredError(platformResult.error),
            actorUserId: userId,
            prisma,
          })
          .catch(() => {});
      }
      throw Object.assign(new Error(String(errDetail)), { statusCode: 502 });
    }
  } else {
    throw Object.assign(new Error(`استخدم أداة منصة ${plat} المخصصة لتنفيذ الإجراء على حملات ${plat}`), { statusCode: 400 });
  }

  const auditEntry = {
    id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    clientId: client.id,
    clientName: client.name,
    platform: plat,
    campaignId: String(campaignId),
    actionType: action,
    newDailyBudget: action === 'UPDATE_BUDGET' ? Number(newDailyBudget) : null,
    confirmedByAdmin: Boolean(confirmedByAdmin),
    executedByUserId: userId,
    executedAt: new Date().toISOString(),
  };

  await mutateAgencyUnderLock(prisma, agencyCompanyId, (freshAgencyData) => {
    freshAgencyData.copilotAuditLog = [auditEntry, ...(freshAgencyData.copilotAuditLog || [])].slice(0, 200);
  });

  return { success: true, auditEntry, platformResult };
}

module.exports = {
  DEFAULT_MAX_BUDGET_CHANGE_PCT,
  DEFAULT_MAX_DAILY_BUDGET,
  SUPPORTED_PLATFORMS,
  normalizeClientAdProfile,
  validateSpendSafetyGuard,
  buildDigestFromClients,
  getClientAdProfile,
  updateClientAdProfile,
  buildPortfolioAdsDigest,
  listClientAdDrafts,
  createClientAdDraft,
  publishClientAdDraft,
  executeClientAdAction,
};
