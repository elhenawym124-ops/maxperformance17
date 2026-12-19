const express = require('express');
const router = express.Router();
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const verifyToken = require('../utils/verifyToken');
const {
  STRATEGIES,
  RESET_PERIODS,
  ON_EXHAUSTED,
  getPeriodKey,
  parseJsonObject,
  parseJsonArray,
  resolveCarrierForOrder,
} = require('../services/shipping/distributionEngine');
const {
  selectCarrierForOrder,
  getTodayCarrierCounts,
} = require('../services/shipping/carrierRoutingService');
const shippingProviderService = require('../services/shippingProviderService');

const asUpper = (value, allowed, fallback) => {
  const key = String(value || '').trim().toUpperCase();
  return allowed.includes(key) ? key : fallback;
};
const asInt = (value, fallback, min = 0) => {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.floor(number)) : fallback;
};

async function getCompanyTimeZone(prisma, companyId) {
  try {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
    return company?.timezone || 'Africa/Cairo';
  } catch (_) {
    return 'Africa/Cairo';
  }
}

async function getTenantCarriers(prisma, companyId) {
  return prisma.shippingCompany.findMany({
    where: { companyId },
    select: { id: true, name: true, providerKey: true, integrationMode: true, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
}

function normalizeMembers(rawMembers, carriersById, fallbackBatch = true) {
  const seen = new Set();
  const members = [];
  const input = Array.isArray(rawMembers) ? rawMembers : [];
  input.forEach((raw, index) => {
    const shippingCompanyId = String(raw?.shippingCompanyId || '').trim();
    if (!shippingCompanyId || seen.has(shippingCompanyId)) return;
    if (!carriersById.has(shippingCompanyId)) return;
    seen.add(shippingCompanyId);
    const quotaRaw = raw?.quota;
    const quota =
      quotaRaw === null || quotaRaw === undefined || String(quotaRaw).trim() === ''
        ? null
        : asInt(quotaRaw, 0, 0);
    const costRaw = raw?.cost;
    const cost =
      costRaw === null || costRaw === undefined || String(costRaw).trim() === '' || !Number.isFinite(Number(costRaw))
        ? null
        : Math.max(0, Number(costRaw));
    const etaRaw = raw?.etaDays;
    const etaDays =
      etaRaw === null || etaRaw === undefined || String(etaRaw).trim() === '' || !Number.isFinite(Number(etaRaw))
        ? null
        : Math.max(0, Math.floor(Number(etaRaw)));
    members.push({
      shippingCompanyId,
      isActive: raw?.isActive !== false,
      priority: asInt(raw?.priority, 100, 0),
      weight: Math.max(1, asInt(raw?.weight, 1, 1)),
      quota,
      cost,
      etaDays,
      batchOrder: asInt(raw?.batchOrder, fallbackBatch ? index : 0, 0),
    });
  });
  return members;
}

function normalizeGroupPayload(body, carriersById) {
  const name = String(body?.name || '').trim();
  if (!name) return { error: 'اسم مجموعة التوزيع مطلوب' };
  const strategy = asUpper(body?.strategy, STRATEGIES, 'PRIORITY');
  const resetPeriod = asUpper(body?.resetPeriod, RESET_PERIODS, 'NONE');
  const allowCarrierFallback = body?.allowCarrierFallback === true || String(body?.allowCarrierFallback || '').toLowerCase() === 'true';
  let onExhausted = asUpper(body?.onExhausted, ON_EXHAUSTED, 'NEXT_MEMBER');
  if (!allowCarrierFallback && onExhausted === 'FALLBACK_CARRIER') onExhausted = 'STOP_AND_ALERT';
  const scopeRaw = body?.scope;
  let scope = null;
  if (scopeRaw !== undefined && scopeRaw !== null && scopeRaw !== '') {
    const parsed = typeof scopeRaw === 'string' ? parseJsonObject(scopeRaw) : scopeRaw;
    if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
      scope = JSON.stringify(parsed);
    }
  }
  const rawFallback = body?.fallbackCarrierIds;
  const fallbackList = Array.isArray(rawFallback)
    ? rawFallback
    : typeof rawFallback === 'string' && rawFallback.trim().startsWith('[')
      ? parseJsonArray(rawFallback)
      : String(rawFallback || '').split(/[,،\n]+/);
  const fallbackCarrierIds = [...new Set(fallbackList.map((v) => String(v || '').trim()).filter((id) => carriersById.has(id)))];
  const members = normalizeMembers(body?.members, carriersById, true);
  if (members.length === 0) return { error: 'أضف شركة شحن واحدة على الأقل للمجموعة' };
  return {
    groupData: {
      name,
      description: body?.description ? String(body.description).trim() : null,
      isActive: body?.isActive !== false,
      priority: asInt(body?.priority, 100, 0),
      strategy,
      resetPeriod,
      onExhausted,
      allowCarrierFallback,
      scope,
      fallbackCarrierIds: fallbackCarrierIds.length ? JSON.stringify(fallbackCarrierIds) : null,
    },
    members,
  };
}

async function serializeGroup(prisma, group, carriersMap, timeZone) {
  const periodKey = getPeriodKey(group.resetPeriod, timeZone, new Date());
  const memberIds = (group.members || []).map((m) => m.id);
  let memberStates = [];
  let groupState = null;
  try {
    if (memberIds.length > 0) {
      memberStates = await prisma.shippingDistributionMemberState.findMany({
        where: { periodKey, memberId: { in: memberIds } },
      });
    }
    groupState = await prisma.shippingDistributionGroupState.findUnique({
      where: { groupId_periodKey: { groupId: group.id, periodKey } },
    });
  } catch (_) {}
  const stateByMember = new Map((memberStates || []).map((state) => [state.memberId, state]));
  const members = (group.members || [])
    .slice()
    .sort((a, b) => (a.batchOrder - b.batchOrder) || (a.priority - b.priority) || String(a.id).localeCompare(String(b.id)))
    .map((member) => {
      const carrier = carriersMap.get(member.shippingCompanyId) || null;
      const state = stateByMember.get(member.id) || null;
      return {
        id: member.id,
        shippingCompanyId: member.shippingCompanyId,
        carrierName: carrier?.name || null,
        carrierProviderKey: carrier?.providerKey || null,
        carrierActive: carrier?.isActive !== false && Boolean(carrier),
        isActive: member.isActive,
        priority: member.priority,
        weight: member.weight,
        quota: member.quota,
        cost: member.cost ?? null,
        etaDays: member.etaDays ?? null,
        batchOrder: member.batchOrder,
        usedCount: Number(state?.usedCount || 0),
        currentWeight: Number(state?.currentWeight || 0),
      };
    });
  return {
    id: group.id,
    name: group.name,
    description: group.description || null,
    isActive: group.isActive,
    priority: group.priority,
    strategy: group.strategy,
    resetPeriod: group.resetPeriod,
    onExhausted: group.onExhausted,
    allowCarrierFallback: Boolean(group.allowCarrierFallback),
    scope: parseJsonObject(group.scope),
    fallbackCarrierIds: parseJsonArray(group.fallbackCarrierIds).map(String),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    periodKey,
    cursor: Number(groupState?.cursor || 0),
    decisionSeq: Number(groupState?.decisionSeq || 0),
    members,
  };
}

async function loadTenantGroup(prisma, companyId, id) {
  return prisma.shippingDistributionGroup.findFirst({
    where: { id, companyId },
    include: { members: { orderBy: [{ batchOrder: 'asc' }, { priority: 'asc' }, { id: 'asc' }] } },
  });
}

router.get('/groups', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const [groups, carriers, timeZone] = await Promise.all([
      prisma.shippingDistributionGroup.findMany({
        where: { companyId },
        include: { members: { orderBy: [{ batchOrder: 'asc' }, { priority: 'asc' }, { id: 'asc' }] } },
        orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      getTenantCarriers(prisma, companyId),
      getCompanyTimeZone(prisma, companyId),
    ]);
    const carriersMap = new Map(carriers.map((carrier) => [carrier.id, carrier]));
    const data = [];
    for (const group of groups) {
      data.push(await serializeGroup(prisma, group, carriersMap, timeZone));
    }
    return res.json({
      success: true,
      data,
      carriers,
      meta: { timeZone, strategies: STRATEGIES, resetPeriods: RESET_PERIODS, onExhausted: ON_EXHAUSTED },
    });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] GET groups error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل مجموعات التوزيع' });
  }
});

router.post('/groups', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const carriers = await getTenantCarriers(prisma, companyId);
    const carriersById = new Map(carriers.map((carrier) => [carrier.id, carrier]));
    const normalized = normalizeGroupPayload(req.body || {}, carriersById);
    if (normalized.error) return res.status(400).json({ success: false, error: normalized.error });

    const created = await prisma.shippingDistributionGroup.create({
      data: {
        ...normalized.groupData,
        companyId,
        createdBy: req.user?.id || null,
        members: { create: normalized.members },
      },
      include: { members: { orderBy: [{ batchOrder: 'asc' }, { priority: 'asc' }, { id: 'asc' }] } },
    });
    const timeZone = await getCompanyTimeZone(prisma, companyId);
    return res.status(201).json({
      success: true,
      data: await serializeGroup(prisma, created, carriersById, timeZone),
    });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] POST group error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر إنشاء مجموعة التوزيع' });
  }
});

router.put('/groups/:id', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const existing = await loadTenantGroup(prisma, companyId, req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'مجموعة التوزيع غير موجودة' });
    const carriers = await getTenantCarriers(prisma, companyId);
    const carriersById = new Map(carriers.map((carrier) => [carrier.id, carrier]));
    const normalized = normalizeGroupPayload({ ...existing, ...req.body }, carriersById);
    if (normalized.error) return res.status(400).json({ success: false, error: normalized.error });

    await prisma.$transaction(async (tx) => {
      const oldMembers = await tx.shippingDistributionMember.findMany({ where: { groupId: existing.id } });
      const oldByCarrier = new Map(oldMembers.map((m) => [m.shippingCompanyId, m]));
      const incomingCarrierIds = new Set(normalized.members.map((m) => m.shippingCompanyId));
      for (const old of oldMembers) {
        if (!incomingCarrierIds.has(old.shippingCompanyId)) {
          await tx.shippingDistributionMember.delete({ where: { id: old.id } });
        }
      }
      for (const member of normalized.members) {
        const old = oldByCarrier.get(member.shippingCompanyId);
        if (old) {
          await tx.shippingDistributionMember.update({ where: { id: old.id }, data: member });
        } else {
          await tx.shippingDistributionMember.create({ data: { ...member, groupId: existing.id } });
        }
      }
      await tx.shippingDistributionGroup.update({ where: { id: existing.id }, data: normalized.groupData });
    });

    const updated = await loadTenantGroup(prisma, companyId, existing.id);
    const timeZone = await getCompanyTimeZone(prisma, companyId);
    return res.json({ success: true, data: await serializeGroup(prisma, updated, carriersById, timeZone) });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] PUT group error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحديث مجموعة التوزيع' });
  }
});

router.patch('/groups/:id/toggle', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const existing = await loadTenantGroup(prisma, companyId, req.params.id);
    if (!existing) return res.status(404).json({ success: false, error: 'مجموعة التوزيع غير موجودة' });
    const isActive = req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !existing.isActive;
    const updated = await prisma.shippingDistributionGroup.update({
      where: { id: existing.id },
      data: { isActive },
      include: { members: { orderBy: [{ batchOrder: 'asc' }, { priority: 'asc' }, { id: 'asc' }] } },
    });
    const carriers = await getTenantCarriers(prisma, companyId);
    const carriersMap = new Map(carriers.map((carrier) => [carrier.id, carrier]));
    const timeZone = await getCompanyTimeZone(prisma, companyId);
    return res.json({ success: true, data: await serializeGroup(prisma, updated, carriersMap, timeZone) });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] toggle group error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر تغيير حالة المجموعة' });
  }
});

router.delete('/groups/:id', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const existing = await prisma.shippingDistributionGroup.findFirst({ where: { id: req.params.id, companyId } });
    if (!existing) return res.status(404).json({ success: false, error: 'مجموعة التوزيع غير موجودة' });
    await prisma.shippingDistributionDecision.updateMany({
      where: { groupId: existing.id },
      data: { groupId: null },
    }).catch(() => {});
    await prisma.shippingDistributionGroup.delete({ where: { id: existing.id } });
    return res.json({ success: true });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] DELETE group error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر حذف مجموعة التوزيع' });
  }
});

router.post('/simulate', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const body = req.body || {};
    const total = Math.max(0, Number(body.total ?? body.codAmount ?? 0) || 0);
    const weightKg = Math.max(0, Number(body.weightKg ?? body.totalWeightKg ?? 0) || 0);
    const order = {
      id: 'simulation',
      orderNumber: 'SIMULATION',
      governorate: body.governorate ? String(body.governorate).trim() : null,
      city: body.city ? String(body.city).trim() : null,
      total,
      shipping: 0,
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      storeId: body.storeId ? String(body.storeId) : null,
      totalWeightKg: weightKg || undefined,
    };
    const timeZone = await getCompanyTimeZone(prisma, companyId);
    const result = await resolveCarrierForOrder({
      prisma,
      companyId,
      order,
      stage: null,
      dryRun: true,
      timeZone,
    });

    if (['NO_DISTRIBUTION_GROUP', 'MODEL_UNAVAILABLE'].includes(result?.reason)) {
      const activeCarriers = await prisma.shippingCompany.findMany({ where: { companyId, isActive: true } });
      const eligible = (activeCarriers || []).filter((carrier) => {
        const pKey = shippingProviderService.normalizeProviderKey(carrier.providerKey, carrier);
        const mode = shippingProviderService.normalizeIntegrationMode(carrier.integrationMode, pKey);
        return pKey !== 'MANUAL' && mode !== 'MANUAL';
      });
      if (eligible.length > 0) {
        const todayCounts = await getTodayCarrierCounts(prisma, companyId, eligible);
        const legacy = selectCarrierForOrder({ order, carriers: eligible, todayCounts });
        return res.json({
          success: true,
          data: {
            found: Boolean(legacy.carrier),
            carrier: legacy.carrier ? { id: legacy.carrier.id, name: legacy.carrier.name, providerKey: legacy.carrier.providerKey } : null,
            group: null,
            strategy: 'LEGACY_PRIORITY',
            reason: legacy.carrier ? 'LEGACY_RULES' : 'NO_ELIGIBLE_CARRIER',
            evaluation: legacy.evaluated,
          },
        });
      }
    }

    return res.json({
      success: true,
      data: {
        found: Boolean(result?.found),
        carrier: result?.carrier
          ? { id: result.carrier.id, name: result.carrier.name, providerKey: result.carrier.providerKey }
          : null,
        group: result?.group
          ? {
              id: result.group.id,
              name: result.group.name,
              strategy: result.strategy,
              resetPeriod: result.group.resetPeriod,
              onExhausted: result.group.onExhausted,
            }
          : null,
        memberId: result?.member?.id || null,
        fallback: Boolean(result?.fallback),
        strategy: result?.strategy || null,
        periodKey: result?.periodKey || null,
        sequence: result?.sequence || null,
        reason: result?.reason || null,
        counters: result?.counters || null,
        evaluation: result?.evaluation || [],
      },
    });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] simulate error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر محاكاة التوزيع' });
  }
});

router.get('/decisions', verifyToken.authenticateToken, async (req, res) => {
  try {
    const prisma = getSharedPrismaClient();
    const { companyId } = req.user;
    const take = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));
    const decisions = await prisma.shippingDistributionDecision.findMany({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take,
    });
    const carriers = await getTenantCarriers(prisma, companyId);
    const carriersMap = new Map(carriers.map((carrier) => [carrier.id, carrier]));
    return res.json({
      success: true,
      data: decisions.map((item) => ({
        id: item.id,
        groupId: item.groupId,
        memberId: item.memberId,
        carrierId: item.carrierId,
        carrierName: carriersMap.get(item.carrierId)?.name || item.carrierId,
        orderId: item.orderId,
        orderNumber: item.orderNumber,
        strategy: item.strategy,
        periodKey: item.periodKey,
        sequence: item.sequence,
        status: item.status,
        reason: item.reason,
        fallback: item.fallback,
        createdAt: item.createdAt,
        confirmedAt: item.confirmedAt,
        releasedAt: item.releasedAt,
      })),
    });
  } catch (error) {
    console.error('[DISTRIBUTION-ROUTES] GET decisions error:', error);
    return res.status(500).json({ success: false, error: error.message || 'تعذر تحميل سجل التوزيع' });
  }
});

module.exports = router;
