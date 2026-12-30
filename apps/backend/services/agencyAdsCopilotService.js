/**
 * 🎯 Cross-Client Agency Ads Copilot Service
 *
 * Works seamlessly across BOTH client types in an agency's portfolio:
 *  - On-Platform clients (`linkedCompanyId`): full store attribution + Meta Ads
 *  - Off-Platform clients (`adAccountId` only): Meta Ads via agency's Business Manager token
 *
 * Capabilities:
 *  1. Build prioritized multi-client Ads Digest formatted for WhatsApp Admin (`WHATSAPP_ADMIN`)
 *  2. Store numbered pending actions (2-hour TTL) so the media buyer can reply "نفّذ 1 و 2"
 *  3. Enforce strict Cross-Tenant RBAC (UserCompany check) + Spend Safety Guard (±25% cap)
 *  4. Schedule automated Morning/Evening Digest via `ai_agent_schedules`
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const agencyBlueprintService = require('./agencyBlueprintService');
const agencyMetaSync = require('./agencyMetaSyncService');
const agencyPartnershipService = require('./agencyPartnershipService');
const FacebookAdsService = require('./facebookAdsService');

const DEFAULT_MAX_BUDGET_CHANGE_PCT = 25;
const PENDING_ACTION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours

function parseJsonSafe(raw, fallback = {}) {
  if (!raw) return fallback;
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

/**
 * Pure Spend Safety Guardrail: blocks unsafe budget jumps unless explicitly confirmed.
 */
function validateSpendSafetyGuard({
  actionType,
  currentDailyBudget = 0,
  newDailyBudget = 0,
  maxBudgetChangePercent = DEFAULT_MAX_BUDGET_CHANGE_PCT,
  confirmedByAdmin = false,
}) {
  const action = String(actionType || '').toUpperCase();
  if (!['PAUSE', 'ACTIVATE', 'UPDATE_BUDGET'].includes(action)) {
    return {
      allowed: false,
      code: 'INVALID_ACTION_TYPE',
      reasonAr: 'نوع الإجراء الإعلاني غير مدعوم',
    };
  }

  if (action === 'UPDATE_BUDGET') {
    const nextBudget = Number(newDailyBudget);
    const curBudget = Number(currentDailyBudget);
    if (!Number.isFinite(nextBudget) || nextBudget <= 0) {
      return {
        allowed: false,
        code: 'INVALID_BUDGET',
        reasonAr: 'الميزانية الجديدة يجب أن تكون رقماً موجباً',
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

/**
 * Pure portfolio evaluator: turns client list into prioritized numbered recommendations
 * + a ready-to-send Arabic WhatsApp Digest.
 */
function buildDigestFromClients(clients = [], { days = 7, currency = 'EGP' } = {}) {
  const cutoffIso = new Date(Date.now() - Math.max(Number(days) || 7, 1) * 86400000)
    .toISOString()
    .slice(0, 10);

  const clientSummaries = [];
  const actions = [];

  for (const client of clients) {
    if (String(client.status || '').toLowerCase() === 'paused' || String(client.status || '').toLowerCase() === 'completed') {
      continue;
    }

    const dailyLogs = Array.isArray(client.dailyLogs) ? client.dailyLogs : [];
    const windowLogs = dailyLogs.filter((l) => !l.date || String(l.date) >= cutoffIso);

    const spend = windowLogs.reduce((s, r) => s + (Number(r.adSpend) || 0), 0) || Number(client.currentSpend) || 0;
    const orders = windowLogs.reduce((s, r) => s + (Number(r.ordersCount) || 0), 0) || Number(client.monthlyOrders) || 0;
    const revenue = windowLogs.reduce((s, r) => s + (Number(r.salesRevenue) || 0), 0) || Number(client.monthlySales) || 0;

    // Pick live top active campaign metadata if hydrated from Meta so quick-reply "نفّذ 1 و 2" runs in 1 step
    const liveCampaigns = Array.isArray(client.liveCampaigns) ? client.liveCampaigns : [];
    const bleedingCampaign =
      liveCampaigns.find((c) => (Number(c.spend) || 0) >= 300 && (Number(c.purchases) || 0) === 0) ||
      liveCampaigns[0] ||
      null;
    const winningCampaign =
      liveCampaigns.find((c) => (Number(c.purchases) || 0) >= 2 && (Number(c.spend) || 0) > 0) ||
      liveCampaigns[0] ||
      null;

    const cpa = orders > 0 ? Math.round((spend / orders) * 100) / 100 : null;
    const roas = spend > 0 && revenue > 0 ? Math.round((revenue / spend) * 100) / 100 : null;
    const targetCpa = Number(client.baselineMetrics?.baselineCpa) || Number(client.targets?.cpa) || Number(client.targetCpa) || 0;
    const targetRoas = Number(client.targets?.roas) || Number(client.targetRoas) || 3.0;
    const monthlyBudget = Number(client.monthlyBudget) || 0;
    const remainingBudget =
      client.liveCapLeft !== undefined && client.liveCapLeft !== null
        ? Number(client.liveCapLeft)
        : monthlyBudget > 0
          ? Math.max(0, monthlyBudget - (Number(client.currentSpend) || spend))
          : null;

    let priority = 'WATCH';
    let recommendation = null;

    if (spend >= 500 && orders === 0) {
      priority = 'KILL';
      const cLabel = bleedingCampaign?.name ? ` — حملة "${bleedingCampaign.name}"` : '';
      recommendation = {
        severity: 'CRITICAL',
        icon: '🔴',
        actionType: 'PAUSE',
        clientId: client.id,
        clientName: client.name,
        linkedCompanyId: client.linkedCompanyId || null,
        isOffPlatform: !client.linkedCompanyId,
        adAccountId: client.adAccountId || null,
        campaignId: bleedingCampaign?.id || null,
        campaignName: bleedingCampaign?.name || null,
        currentDailyBudget: Number(bleedingCampaign?.dailyBudget) || 0,
        summaryAr: `${client.name}${cLabel} — إنفاق ${Math.round(spend)} ${currency} بدون أي مشتريات مسجلة → مقترح: إيقاف فوري ومراجعة التتبع`,
      };
    } else if (targetCpa > 0 && cpa !== null && cpa > targetCpa * 1.35) {
      priority = 'KILL';
      const cLabel = bleedingCampaign?.name ? ` — حملة "${bleedingCampaign.name}"` : '';
      recommendation = {
        severity: 'HIGH',
        icon: '🔴',
        actionType: 'PAUSE',
        clientId: client.id,
        clientName: client.name,
        linkedCompanyId: client.linkedCompanyId || null,
        isOffPlatform: !client.linkedCompanyId,
        adAccountId: client.adAccountId || null,
        campaignId: bleedingCampaign?.id || null,
        campaignName: bleedingCampaign?.name || null,
        currentDailyBudget: Number(bleedingCampaign?.dailyBudget) || 0,
        summaryAr: `${client.name}${cLabel} — الـ CPA وصل ${cpa} ${currency} (أعلى من الهدف ${targetCpa}) → مقترح: إيقاف أو تقليل الميزانية`,
      };
    } else if (roas !== null && roas >= targetRoas * 1.25 && orders >= 3) {
      priority = 'SCALE';
      const cLabel = winningCampaign?.name ? ` — حملة "${winningCampaign.name}"` : '';
      const curDaily = Number(winningCampaign?.dailyBudget) || 0;
      const budgetNote = curDaily > 0 ? ` (من ${curDaily} إلى ${Math.round(curDaily * 1.2)} ${currency})` : '';
      recommendation = {
        severity: 'OPPORTUNITY',
        icon: '🟢',
        actionType: 'UPDATE_BUDGET',
        suggestedBudgetChangePct: 20,
        clientId: client.id,
        clientName: client.name,
        linkedCompanyId: client.linkedCompanyId || null,
        isOffPlatform: !client.linkedCompanyId,
        adAccountId: client.adAccountId || null,
        campaignId: winningCampaign?.id || null,
        campaignName: winningCampaign?.name || null,
        currentDailyBudget: curDaily,
        summaryAr: `${client.name}${cLabel} — ROAS ممتاز ${roas}x (${orders} طلب) → مقترح: زيادة الميزانية +20%${budgetNote}`,
      };
    } else if (monthlyBudget > 0 && remainingBudget !== null && remainingBudget / monthlyBudget <= 0.15) {
      priority = 'BUDGET_ALERT';
      recommendation = {
        severity: 'MEDIUM',
        icon: '🟡',
        actionType: 'ALERT',
        clientId: client.id,
        clientName: client.name,
        linkedCompanyId: client.linkedCompanyId || null,
        isOffPlatform: !client.linkedCompanyId,
        adAccountId: client.adAccountId || null,
        summaryAr: `${client.name} — متبقي ${Math.round(remainingBudget)} ${currency} فقط من الميزانية الشهرية (${Math.round((remainingBudget / monthlyBudget) * 100)}%)`,
      };
    }

    clientSummaries.push({
      clientId: client.id,
      clientName: client.name,
      mode: client.linkedCompanyId ? 'ON_PLATFORM' : 'OFF_PLATFORM',
      adAccountId: client.adAccountId || null,
      spend: Math.round(spend * 100) / 100,
      orders,
      revenue: Math.round(revenue * 100) / 100,
      cpa,
      roas,
      priority,
    });

    if (recommendation) {
      actions.push(recommendation);
    }
  }

  // Sort actions: CRITICAL -> HIGH -> MEDIUM -> OPPORTUNITY
  const rank = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, OPPORTUNITY: 3 };
  actions.sort((a, b) => (rank[a.severity] ?? 9) - (rank[b.severity] ?? 9));

  const numberedActions = actions.map((act, idx) => ({
    index: idx + 1,
    actionId: `act_${Date.now()}_${idx + 1}`,
    ...act,
  }));

  const lines = [`📊 ملخص حملات وكالتك (آخر ${days} أيام — ${clientSummaries.length} عميل نشط):`];
  if (numberedActions.length === 0) {
    lines.push('✅ جميع الحسابات مستقرة حالياً ولا توجد تنبيهات عاجلة.');
  } else {
    for (const act of numberedActions) {
      lines.push(`[${act.index}] ${act.icon} ${act.summaryAr}`);
    }
    lines.push('---');
    lines.push('رد بأرقام الإجراءات لتنفيذها فوراً (مثال: "نفّذ 1 و 2") أو اسألني عن تفاصيل أي عميل.');
  }

  return {
    days,
    totalClientsEvaluated: clientSummaries.length,
    clientSummaries,
    actions: numberedActions,
    whatsappDigestText: lines.join('\n'),
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Auto-discover additional companies the media buyer manages via `UserCompany`
 * (aligned with /advertising/all-companies) so the Ads Copilot sees ALL their companies
 * even before they manually create Agency Hub records.
 */
async function discoverUserCompanyClients({
  agencyCompanyId,
  userId = null,
  existingClients = [],
  prisma = getSharedPrismaClient(),
}) {
  if (!prisma?.userCompany?.findMany) return [];
  const existingCompanyIds = new Set(
    existingClients.map((c) => c.linkedCompanyId).filter(Boolean)
  );
  const existingAdAccounts = new Set(
    existingClients.map((c) => agencyMetaSync.normalizeAdAccountId(c.adAccountId)).filter(Boolean)
  );

  try {
    let targetUserIds = userId && userId !== 'ai-service' ? [userId] : [];
    if (targetUserIds.length === 0 && prisma.user?.findMany) {
      const admins = await prisma.user.findMany({
        where: { companyId: agencyCompanyId, role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] } },
        select: { id: true },
        take: 5,
      });
      targetUserIds = admins.map((u) => u.id);
    }
    if (targetUserIds.length === 0) return [];

    const memberships = await prisma.userCompany.findMany({
      where: {
        userId: { in: targetUserIds },
        isActive: true,
        role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
      },
      include: {
        company: {
          select: {
            id: true,
            name: true,
            isActive: true,
            facebookAdsAccessToken: true,
            facebookUserAccessToken: true,
          },
        },
      },
      take: 25,
    });

    const discovered = [];
    for (const m of memberships) {
      const comp = m.company;
      if (!comp || !comp.isActive || existingCompanyIds.has(comp.id)) continue;

      let adAccountId = '';
      if (prisma.facebookAdAccount?.findFirst) {
        try {
          const acc = await prisma.facebookAdAccount.findFirst({
            where: { companyId: comp.id, isActive: true },
            select: { accountId: true },
          });
          if (acc?.accountId) adAccountId = acc.accountId;
        } catch {
          // optional
        }
      }

      const normAcc = agencyMetaSync.normalizeAdAccountId(adAccountId);
      if (normAcc && existingAdAccounts.has(normAcc)) continue;
      if (!adAccountId && !agencyMetaSync.pickCompanyAdsToken(comp)) continue;

      existingCompanyIds.add(comp.id);
      if (normAcc) existingAdAccounts.add(normAcc);
      discovered.push({
        id: `uc_${comp.id}`,
        name: comp.name,
        status: 'active',
        linkedCompanyId: comp.id,
        adAccountId,
        isOffPlatform: false,
        source: 'USER_COMPANY_AUTO',
        dailyLogs: [],
        _companyToken: agencyMetaSync.pickCompanyAdsToken(comp),
      });
    }
    return discovered;
  } catch (err) {
    console.warn('[AGENCY-COPILOT] UserCompany discovery skipped:', err.message);
    return [];
  }
}

/**
 * Hydrate live active Meta campaign IDs, daily budgets, and 7d spend/purchases
 * so numbered digest actions carry real campaignId + currentDailyBudget for 1-reply execution.
 */
async function hydrateClientLiveCampaigns(client, fallbackToken, days = 7) {
  const token = client._companyToken || fallbackToken;
  const actId = client.adAccountId ? agencyMetaSync.normalizeAdAccountId(client.adAccountId) : '';
  if (!token || !actId) return client;

  try {
    const ads = new FacebookAdsService(token, actId);
    if (typeof ads.getCampaigns !== 'function') return client;

    const since = new Date(Date.now() - Math.max(Number(days) || 7, 1) * 86400000).toISOString().slice(0, 10);
    const until = new Date().toISOString().slice(0, 10);

    const [campRes, insightsRes] = await Promise.all([
      ads.getCampaigns(actId, ['id', 'name', 'effective_status', 'daily_budget'], {
        effectiveStatus: ['ACTIVE'],
      }).catch(() => ({ success: false, data: [] })),
      typeof ads.getCampaignInsightsSummary === 'function'
        ? ads.getCampaignInsightsSummary(actId, { since, until }).catch(() => ({ success: false, data: [] }))
        : Promise.resolve({ success: false, data: [] }),
    ]);

    const insightsByCampaign = new Map();
    let liveSpend = 0;
    let livePurchases = 0;
    let liveRevenue = 0;
    for (const row of (insightsRes?.success && Array.isArray(insightsRes.data) ? insightsRes.data : [])) {
      const spend = Number(row.spend || 0);
      const metric = agencyMetaSync.extractPurchaseMetric(row.actions, row.action_values);
      const purchases = metric.ordersCount || Number(row.purchases || 0);
      const revenue = metric.salesRevenue || Number(row.purchase_value || 0);
      liveSpend += spend;
      livePurchases += purchases;
      liveRevenue += revenue;
      if (row.campaign_id) {
        insightsByCampaign.set(String(row.campaign_id), { spend, purchases, revenue });
      }
    }

    const liveCampaigns = (campRes?.success && Array.isArray(campRes.data) ? campRes.data : []).map((c) => {
      const ins = insightsByCampaign.get(String(c.id)) || { spend: 0, purchases: 0, revenue: 0 };
      return {
        id: String(c.id),
        name: c.name || String(c.id),
        dailyBudget: c.daily_budget ? Math.round((Number(c.daily_budget) / 100) * 100) / 100 : 0,
        spend: Math.round(ins.spend * 100) / 100,
        purchases: ins.purchases,
        revenue: Math.round(ins.revenue * 100) / 100,
      };
    });
    liveCampaigns.sort((a, b) => b.spend - a.spend);

    return {
      ...client,
      liveCampaigns,
      ...(liveSpend > 0 ? { currentSpend: liveSpend, monthlyOrders: livePurchases, monthlySales: liveRevenue } : {}),
    };
  } catch (err) {
    console.warn(`[AGENCY-COPILOT] Live campaign hydration skipped for ${client.name}:`, err.message);
    return client;
  }
}

/**
 * Build live portfolio digest for an agency company (Agency Hub clients + UserCompany workspaces)
 * with live Meta campaign IDs & persist pending actions (2h TTL)
 */
async function buildPortfolioAdsDigest({
  agencyCompanyId,
  userId = null,
  days = 7,
  hydrateLiveMeta = true,
  prisma = getSharedPrismaClient(),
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
  const settings = parseJsonSafe(company?.settings, {});
  const agencyData = parseJsonSafe(settings.agencyData, {});
  const storedClients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
  const discoveredClients = await discoverUserCompanyClients({
    agencyCompanyId,
    userId,
    existingClients: storedClients,
    prisma,
  });

  const agencyToken = agencyMetaSync.pickCompanyAdsToken(company);
  let combinedClients = [...storedClients, ...discoveredClients];

  if (combinedClients.length > 0) {
    combinedClients = await Promise.all(
      combinedClients.slice(0, 15).map(async (c) => {
        if (!c?.linkedCompanyId || (c.adAccountId && c._companyToken)) return c;
        const access = await agencyPartnershipService
          .resolvePartnerClientAccess(prisma, {
            agencyCompanyId,
            client: c,
            requiredModule: 'ads',
            minLevel: 'REPORT_ONLY',
          })
          .catch(() => null);
        if (!access?.allowed) return c;
        const assets = await agencyPartnershipService
          .fetchPartnerMetaAssets(prisma, access.clientCompanyId)
          .catch(() => null);
        if (!assets) return c;
        return {
          ...c,
          adAccountId: c.adAccountId || assets.primaryAdAccountId || '',
          _companyToken: c._companyToken || assets.metaToken || null,
        };
      }),
    );
  }

  if (hydrateLiveMeta && combinedClients.length > 0) {
    combinedClients = await Promise.all(
      combinedClients.slice(0, 15).map((c) => hydrateClientLiveCampaigns(c, agencyToken, days))
    );
  }

  const digest = buildDigestFromClients(combinedClients, {
    days,
    currency: company?.currency || 'EGP',
  });

  // Persist numbered actions with 2h TTL for WhatsApp quick-reply execution (row-locked)
  await agencyBlueprintService.saveAgencyData(prisma, agencyCompanyId, {
    pendingCopilotActions: {
      expiresAt: new Date(Date.now() + PENDING_ACTION_TTL_MS).toISOString(),
      actions: digest.actions.map((a) => ({ ...a, executedAt: null })),
    },
  });

  return digest;
}

/**
 * Retrieve active (non-expired) pending numbered actions for WhatsApp quick-reply ("نفّذ 1 و 2")
 */
async function getPendingCopilotActions({ agencyCompanyId, prisma = getSharedPrismaClient() }) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: { settings: true },
  });
  const settings = parseJsonSafe(company?.settings, {});
  const agencyData = parseJsonSafe(settings.agencyData, {});
  const pending = agencyData.pendingCopilotActions || null;

  if (!pending || !Array.isArray(pending.actions)) {
    return { expired: false, expiresAt: null, actions: [] };
  }
  const isExpired = pending.expiresAt && new Date(pending.expiresAt).getTime() <= Date.now();
  if (isExpired) {
    return { expired: true, expiresAt: pending.expiresAt, actions: [] };
  }
  return {
    expired: false,
    expiresAt: pending.expiresAt,
    actions: pending.actions,
  };
}

/**
 * Execute numbered pending actions from a WhatsApp Admin reply (e.g. "نفّذ 1 و 2" or "نفّذ الكل").
 */
async function executePendingActions({
  agencyCompanyId,
  indices = [],
  runAll = false,
  campaignOverrides = {},
  confirmedByAdmin = false,
  userId,
  userRole,
  prisma = getSharedPrismaClient(),
}) {
  const pendingState = await getPendingCopilotActions({ agencyCompanyId, prisma });
  if (pendingState.expired) {
    return {
      success: false,
      code: 'PENDING_ACTIONS_EXPIRED',
      messageAr: 'انتهت صلاحية قائمة الإجراءات السابقة (مرّ أكثر من ساعتين). اطلب ملخصاً جديداً أولاً.',
      results: [],
    };
  }
  if (!pendingState.actions.length) {
    return {
      success: false,
      code: 'NO_PENDING_ACTIONS',
      messageAr: 'لا توجد إجراءات معلقة حالياً. اطلب ملخص الحملات أولاً.',
      results: [],
    };
  }

  const requestedSet = new Set(
    (Array.isArray(indices) ? indices : [])
      .map((n) => Number(n))
      .filter((n) => Number.isInteger(n) && n > 0)
  );

  const selected = runAll
    ? pendingState.actions.filter((a) => !a.executedAt && a.actionType !== 'ALERT')
    : pendingState.actions.filter((a) => requestedSet.has(Number(a.index)));

  if (selected.length === 0) {
    return {
      success: false,
      code: 'NO_MATCHING_INDICES',
      messageAr: 'لم يتم العثور على أرقام الإجراءات المطلوبة ضمن الملخص الحالي.',
      results: [],
    };
  }

  const results = [];
  const executedIndexes = new Set();

  for (const act of selected) {
    if (act.executedAt) {
      results.push({
        index: act.index,
        clientName: act.clientName,
        success: false,
        skipped: true,
        reasonAr: 'تم تنفيذ هذا الإجراء مسبقاً',
      });
      continue;
    }
    if (act.actionType === 'ALERT') {
      results.push({
        index: act.index,
        clientName: act.clientName,
        success: true,
        skipped: true,
        reasonAr: 'هذا البند تنبيه رصيد فقط ولا يتطلب تعديلاً على الحملة',
      });
      continue;
    }

    const override = campaignOverrides[String(act.index)] || campaignOverrides[act.clientId] || {};
    const campaignId = override.campaignId || act.campaignId || null;
    if (!campaignId) {
      results.push({
        index: act.index,
        clientName: act.clientName,
        success: false,
        needsCampaignId: true,
        reasonAr: `الإجراء #${act.index} (${act.clientName}) يحتاج تحديد رقم الحملة (campaignId) قبل التنفيذ على ميتا.`,
      });
      continue;
    }

    const curBudget = Number(override.currentDailyBudget || act.currentDailyBudget || 0);
    const nextBudget =
      override.newDailyBudget !== undefined
        ? Number(override.newDailyBudget)
        : act.actionType === 'UPDATE_BUDGET' && curBudget > 0
          ? Math.round(curBudget * (1 + (Number(act.suggestedBudgetChangePct) || 20) / 100))
          : 0;

    try {
      const execRes = await executeClientAdAction({
        agencyCompanyId,
        clientId: act.clientId,
        userId,
        userRole,
        actionType: act.actionType,
        campaignId,
        currentDailyBudget: curBudget,
        newDailyBudget: nextBudget,
        confirmedByAdmin,
        prisma,
      });
      if (execRes.success) {
        executedIndexes.add(act.index);
      }
      results.push({
        index: act.index,
        clientName: act.clientName,
        actionType: act.actionType,
        ...execRes,
      });
    } catch (err) {
      results.push({
        index: act.index,
        clientName: act.clientName,
        actionType: act.actionType,
        success: false,
        reasonAr: err.message,
      });
    }
  }

  // Mark executed items atomically so duplicate replies cannot double-execute
  if (executedIndexes.size > 0) {
    const nowIso = new Date().toISOString();
    const updatedActions = pendingState.actions.map((a) =>
      executedIndexes.has(a.index) ? { ...a, executedAt: nowIso } : a
    );
    await agencyBlueprintService.saveAgencyData(prisma, agencyCompanyId, {
      pendingCopilotActions: {
        expiresAt: pendingState.expiresAt,
        actions: updatedActions,
      },
    });
  }

  const succeededCount = results.filter((r) => r.success && !r.skipped).length;
  const receiptLines = [`📋 نتيجة تنفيذ إجراءات الوكالة (${succeededCount}/${results.length}):`];
  for (const r of results) {
    const mark = r.success ? (r.skipped ? 'ℹ️' : '✅') : '⚠️';
    receiptLines.push(
      `${mark} [${r.index}] ${r.clientName}: ${r.reasonAr || (r.success ? 'تم التنفيذ بنجاح' : 'تعذر التنفيذ')}`
    );
  }

  return {
    success: succeededCount > 0 || results.every((r) => r.skipped),
    executedCount: succeededCount,
    results,
    whatsappReceiptText: receiptLines.join('\n'),
  };
}

/**
 * Resolve WhatsApp Admin phones for a company and dispatch a WhatsApp alert/digest.
 * Uses `agentAlertTemplate.deliverAgentAlert` so Meta Cloud API recipients outside the
 * 24-hour window receive an approved template button instead of a rejected free-text send,
 * while open-window and Baileys sessions deliver full text immediately.
 */
async function sendMessageToCompanyAdmins({
  companyId,
  title = 'تنبيه المساعد الذكي للوكالة',
  text,
  prisma = getSharedPrismaClient(),
}) {
  if (!companyId || !text) return { delivered: 0, recipients: [] };

  const adminUsers = await prisma.user.findMany({
    where: {
      companyId,
      role: { in: ['OWNER', 'COMPANY_ADMIN', 'MANAGER'] },
      phone: { not: null },
    },
    select: { id: true, firstName: true, lastName: true, phone: true },
    take: 10,
  });

  const seenPhones = new Set();
  const recipientObjs = [];
  for (const u of adminUsers) {
    const digits = String(u.phone || '').replace(/\D/g, '');
    if (!digits) continue;
    const phone = digits.startsWith('0') ? `20${digits.slice(1)}` : digits;
    if (seenPhones.has(phone)) continue;
    seenPhones.add(phone);
    recipientObjs.push({
      phone,
      name: [u.firstName, u.lastName].filter(Boolean).join(' ') || 'Admin',
    });
  }

  const phones = recipientObjs.map((r) => r.phone);
  if (phones.length === 0) {
    return { delivered: 0, recipients: [], skippedReason: 'NO_ADMIN_PHONES' };
  }

  // Primary path: Meta 24h-window-safe template/text router (origin/main agentAlertTemplate)
  try {
    const { deliverAgentAlert } = require('./whatsapp/agentAlertTemplate');
    if (typeof deliverAgentAlert === 'function') {
      const alertRes = await deliverAgentAlert({
        companyId,
        title,
        content: text,
        recipients: recipientObjs,
        prisma,
      });
      if (alertRes && (alertRes.sent > 0 || alertRes.results?.length > 0)) {
        return {
          delivered: Number(alertRes.sent) || 0,
          recipients: phones,
          sessionId: alertRes.sessionId || null,
          via: 'agentAlertTemplate',
          results: alertRes.results || [],
        };
      }
    }
  } catch (templateErr) {
    console.warn('[AGENCY-COPILOT] deliverAgentAlert fallback to direct sendText:', templateErr.message);
  }

  // Fallback path: direct connected WhatsApp session (Baileys or open window)
  const session = await prisma.whatsAppSession.findFirst({
    where: { companyId, status: 'CONNECTED' },
    orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    select: { id: true },
  });

  if (!session) {
    return { delivered: 0, recipients: phones, skippedReason: 'NO_CONNECTED_WA_SESSION' };
  }

  const WhatsAppMessageHandler = require('./whatsapp/WhatsAppMessageHandler');
  let delivered = 0;
  const failures = [];
  for (const phone of phones) {
    try {
      const jid = `${phone}@s.whatsapp.net`;
      await WhatsAppMessageHandler.sendText(session.id, jid, text, { isAIResponse: true });
      delivered += 1;
    } catch (err) {
      failures.push({ phone, error: err.message });
    }
  }

  return { delivered, recipients: phones, sessionId: session.id, via: 'direct', failures };
}

/**
 * Build the Agency Portfolio Ads Digest AND deliver it to the agency's WhatsApp Admin phones.
 */
async function deliverPortfolioDigestToAdmins({
  agencyCompanyId,
  userId = null,
  days = 7,
  prisma = getSharedPrismaClient(),
}) {
  const digest = await buildPortfolioAdsDigest({ agencyCompanyId, userId, days, prisma });
  const delivery = await sendMessageToCompanyAdmins({
    companyId: agencyCompanyId,
    title: `ملخص حملات الوكالة (${digest.totalClientsEvaluated} عميل)`,
    text: digest.whatsappDigestText,
    prisma,
  });
  return { digest, delivery };
}

/**
 * Execute an ad action on a specific client inside the agency's portfolio with strict tenant & spend guards.
 */
async function executeClientAdAction({
  agencyCompanyId,
  clientId,
  userId,
  userRole,
  actionType,
  campaignId,
  currentDailyBudget = 0,
  newDailyBudget = 0,
  confirmedByAdmin = false,
  prisma = getSharedPrismaClient(),
}) {
  const company = await prisma.company.findUnique({
    where: { id: agencyCompanyId },
    select: {
      settings: true,
      facebookAdsAccessToken: true,
      facebookUserAccessToken: true,
    },
  });

  const settings = parseJsonSafe(company?.settings, {});
  const agencyData = parseJsonSafe(settings.agencyData, {});
  const clients = Array.isArray(agencyData.clients) ? agencyData.clients : [];
  let client = clients.find((c) => c.id === clientId);

  // Support auto-discovered UserCompany workspaces (id format: uc_<companyId>)
  if (!client && String(clientId || '').startsWith('uc_')) {
    const targetCompId = String(clientId).slice(3);
    await agencyBlueprintService.assertCompanyAccess({
      userId,
      userRole,
      agencyCompanyId,
      targetCompanyId: targetCompId,
      prisma,
    });
    const targetComp = await prisma.company.findUnique({
      where: { id: targetCompId },
      select: { id: true, name: true },
    });
    if (targetComp) {
      let adAccountId = '';
      if (prisma.facebookAdAccount?.findFirst) {
        const acc = await prisma.facebookAdAccount.findFirst({
          where: { companyId: targetComp.id, isActive: true },
          select: { accountId: true },
        }).catch(() => null);
        adAccountId = acc?.accountId || '';
      }
      client = {
        id: clientId,
        name: targetComp.name,
        linkedCompanyId: targetComp.id,
        adAccountId,
      };
    }
  }

  if (!client) {
    const err = new Error('هذا العميل غير مسجل ضمن بورتفوليو وكالتك');
    err.statusCode = 403;
    throw err;
  }

  // Tenant isolation check for On-Platform clients
  if (client.linkedCompanyId) {
    await agencyBlueprintService.assertCompanyAccess({
      userId,
      userRole,
      agencyCompanyId,
      targetCompanyId: client.linkedCompanyId,
      prisma,
    });
  } else if (!client.adAccountId) {
    const err = new Error('العميل غير مرتبط بحساب إعلاني على ميتا');
    err.statusCode = 400;
    throw err;
  }

  // Spend Safety Guardrail
  const guard = validateSpendSafetyGuard({
    actionType,
    currentDailyBudget,
    newDailyBudget,
    confirmedByAdmin,
  });
  if (!guard.allowed) {
    return {
      success: false,
      blockedByGuard: true,
      ...guard,
    };
  }

  if (!campaignId) {
    const err = new Error('معرّف الحملة الإعلانية (campaignId) مطلوب للتنفيذ');
    err.statusCode = 400;
    throw err;
  }

  // Pick Meta token: linked company token first (if On-Platform), fallback to agency BM token
  let token = agencyMetaSync.pickCompanyAdsToken(company);
  if (client.linkedCompanyId) {
    const linkedComp = await prisma.company.findUnique({
      where: { id: client.linkedCompanyId },
      select: { facebookAdsAccessToken: true, facebookUserAccessToken: true },
    });
    token = agencyMetaSync.pickCompanyAdsToken(linkedComp) || token;
  }

  if (!token) {
    const err = new Error('لا يوجد توكن Meta Ads نشط لتنفيذ الإجراء — جدّد الربط من إعدادات فيسبوك');
    err.statusCode = 400;
    throw err;
  }

  const actId = client.adAccountId ? agencyMetaSync.normalizeAdAccountId(client.adAccountId) : undefined;
  const fbService = new FacebookAdsService(token, actId);
  const action = String(actionType).toUpperCase();
  let metaResult = null;

  if (action === 'PAUSE' || action === 'ACTIVATE') {
    const status = action === 'PAUSE' ? 'PAUSED' : 'ACTIVE';
    if (typeof fbService.updateCampaign === 'function') {
      metaResult = await fbService.updateCampaign(campaignId, { status });
    } else if (typeof fbService.updateCampaignStatus === 'function') {
      metaResult = await fbService.updateCampaignStatus(campaignId, status);
    }
  } else if (action === 'UPDATE_BUDGET') {
    const dailyBudgetMinor = Math.round(Number(newDailyBudget) * 100);
    if (typeof fbService.updateCampaign === 'function') {
      metaResult = await fbService.updateCampaign(campaignId, { daily_budget: dailyBudgetMinor });
    }
  }

  // Audit Log
  const auditEntry = {
    id: `aud_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    clientId: client.id,
    clientName: client.name,
    linkedCompanyId: client.linkedCompanyId || null,
    campaignId,
    actionType: action,
    newDailyBudget: action === 'UPDATE_BUDGET' ? Number(newDailyBudget) : null,
    executedByUserId: userId,
    confirmedByAdmin: Boolean(confirmedByAdmin),
    executedAt: new Date().toISOString(),
  };

  const prevLogs = Array.isArray(agencyData.copilotAuditLog) ? agencyData.copilotAuditLog : [];
  await agencyBlueprintService.saveAgencyData(prisma, agencyCompanyId, {
    copilotAuditLog: [auditEntry, ...prevLogs].slice(0, 200),
  });

  return {
    success: true,
    auditEntry,
    metaResult,
  };
}

/**
 * Schedule or disable the daily Agency Portfolio Digest inside `ai_agent_schedules`
 */
async function toggleAgencyDigestSchedule({
  agencyCompanyId,
  enabled = true,
  targetTime = '09:30',
  days = 7,
  prisma = getSharedPrismaClient(),
}) {
  const taskType = 'AGENCY_PORTFOLIO_ADS_DIGEST';
  const contextPayload = {
    days: Math.max(Number(days) || 7, 1),
    delivery: 'WHATSAPP_ADMIN',
  };

  const existing = await prisma.$queryRaw`
    SELECT id FROM ai_agent_schedules
    WHERE "companyId" = ${agencyCompanyId} AND "taskType" = ${taskType}
    LIMIT 1
  `;

  let scheduleId = Array.isArray(existing) && existing[0]?.id ? existing[0].id : null;
  if (scheduleId) {
    await prisma.$executeRaw`
      UPDATE ai_agent_schedules
      SET enabled = ${Boolean(enabled)},
          "scheduleType" = 'DAILY',
          "targetTime" = ${targetTime},
          context = ${JSON.stringify(contextPayload)}::jsonb,
          "updatedAt" = NOW()
      WHERE id = ${scheduleId}
    `;
  } else {
    let resolvedAgentId = 'system_agency_copilot';
    try {
      const agentRows = await prisma.$queryRaw`
        SELECT id FROM ai.agents
        WHERE company_id = ${agencyCompanyId} AND status != 'ARCHIVED'
        ORDER BY CASE WHEN UPPER(role) IN ('MEDIA_BUYER', 'EXECUTIVE_ASSISTANT') THEN 0 ELSE 1 END, created_at ASC
        LIMIT 1
      `;
      if (Array.isArray(agentRows) && agentRows[0]?.id) {
        resolvedAgentId = agentRows[0].id;
      }
    } catch {
      // fallback to system_agency_copilot
    }
    scheduleId = `agdig_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const nextRunAt = new Date(Date.now() + 60 * 60 * 1000);
    await prisma.$executeRaw`
      INSERT INTO ai_agent_schedules (
        id, "companyId", "agentId", "taskType", "scheduleType", "intervalMinutes",
        "targetTime", timezone, context, enabled, "nextRunAt", "createdAt", "updatedAt"
      ) VALUES (
        ${scheduleId}, ${agencyCompanyId}, ${resolvedAgentId}, ${taskType}, 'DAILY', 1440,
        ${targetTime}, 'Africa/Cairo', ${JSON.stringify(contextPayload)}::jsonb,
        ${Boolean(enabled)}, ${nextRunAt}, NOW(), NOW()
      )
    `;
  }

  return { scheduleId, enabled: Boolean(enabled), targetTime, days };
}

module.exports = {
  DEFAULT_MAX_BUDGET_CHANGE_PCT,
  validateSpendSafetyGuard,
  buildDigestFromClients,
  buildPortfolioAdsDigest,
  getPendingCopilotActions,
  executePendingActions,
  sendMessageToCompanyAdmins,
  deliverPortfolioDigestToAdmins,
  executeClientAdAction,
  toggleAgencyDigestSchedule,
};
