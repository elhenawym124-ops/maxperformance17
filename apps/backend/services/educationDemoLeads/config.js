// Distribution settings normalization, persistence and updates.
const sharedDatabase = require('../sharedDatabase');
const { STRATEGIES, FALLBACK_MODES, DEFAULT_TIMEZONE } = require('./constants');
const { normalizeWorkingDays, normalizeHHMM } = require('./time');
const { listEligibleStaff } = require('./staff');
const { queueAudit, runEffects } = require('./sideEffects');

function parseCompanySettings(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeStrategy(value) {
  const upper = String(value || '').trim().toUpperCase();
  return STRATEGIES.includes(upper) ? upper : 'ROUND_ROBIN';
}

function normalizeFallbackMode(value) {
  const upper = String(value || '').trim().toUpperCase();
  return FALLBACK_MODES.includes(upper) ? upper : 'UNASSIGNED_ALERT';
}

function toNonNegativeInt(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

function toNullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeIdList(value) {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((id) => String(id || '').trim()).filter(Boolean)));
}

function normalizeStringList(value) {
  if (value === null || value === undefined) return [];
  const arr = Array.isArray(value) ? value : String(value).split(',');
  return Array.from(new Set(arr.map((v) => String(v || '').trim()).filter(Boolean)));
}


function normalizeWorkingHours(raw, source = {}) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const enabled = cfg.enabled !== undefined
    ? Boolean(cfg.enabled)
    : (source.workingHoursEnabled !== undefined ? Boolean(source.workingHoursEnabled) : false);
  const days = normalizeWorkingDays(
    cfg.days ?? cfg.workingDays ?? source.workingDays
  );
  return {
    enabled,
    timezone: String(cfg.timezone || source.workingHoursTimezone || DEFAULT_TIMEZONE).trim() || DEFAULT_TIMEZONE,
    days,
    start: normalizeHHMM(cfg.start ?? cfg.workingHoursStart ?? source.workingHoursStart, '09:00'),
    end: normalizeHHMM(cfg.end ?? cfg.workingHoursEnd ?? source.workingHoursEnd, '18:00'),
  };
}

function normalizeCallCycle(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  return {
    maxCallsNoAnswer: toNonNegativeInt(cfg.maxCallsNoAnswer, 3),
    intervalMinutes: toNonNegativeInt(cfg.intervalMinutes, 30),
    requireCancelReason: Boolean(cfg.requireCancelReason),
  };
}

function normalizeSla(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};
  const enabled = Boolean(cfg.enabled);
  let enabledAt = null;
  if (enabled && cfg.enabledAt) {
    const parsed = new Date(cfg.enabledAt);
    if (!Number.isNaN(parsed.getTime())) enabledAt = parsed.toISOString();
  }
  return {
    enabled,
    enabledAt,
    firstContactMinutes: toNonNegativeInt(cfg.firstContactMinutes, 15),
    autoReassignMinutes: toNonNegativeInt(cfg.autoReassignMinutes, 30),
    maxAutoReassigns: toNonNegativeInt(cfg.maxAutoReassigns, 2),
    notifySupervisorOnBreach: cfg.notifySupervisorOnBreach !== false,
  };
}

function normalizeNumericMap(raw, { positive = false } = {}) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, value] of Object.entries(raw)) {
    const cleanKey = String(key || '').trim();
    if (!cleanKey) continue;
    const n = Number(value);
    if (!Number.isFinite(n)) continue;
    if (positive && n <= 0) continue;
    if (!positive && (n < 0 || !Number.isInteger(n))) continue;
    out[cleanKey] = positive ? n : n;
  }
  return out;
}

function normalizeRules(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map((item, index) => {
    const cfg = item && typeof item === 'object' ? item : {};
    const matchRaw = cfg.match && typeof cfg.match === 'object' ? cfg.match : {};
    const branchIds = normalizeIdList(
      matchRaw.branchIds ?? matchRaw.branches ?? matchRaw.branchId ?? cfg.branchIds ?? cfg.branches ?? cfg.branchId
    );
    const locationTypes = normalizeStringList(
      matchRaw.locationTypes ?? matchRaw.locationType ?? matchRaw.location ?? cfg.locationTypes ?? cfg.locationType
    ).map((v) => v.toUpperCase());
    const sourceChannels = normalizeStringList(
      matchRaw.sourceChannels ?? matchRaw.sourceChannel ?? matchRaw.channels ?? matchRaw.channel ??
      cfg.sourceChannels ?? cfg.sourceChannel ?? cfg.channels ?? cfg.channel
    ).map((v) => v.toUpperCase());
    const ageMin = toNullableNumber(matchRaw.ageMin ?? matchRaw.minAge ?? cfg.ageMin ?? cfg.minAge);
    const ageMax = toNullableNumber(matchRaw.ageMax ?? matchRaw.maxAge ?? cfg.ageMax ?? cfg.maxAge);
    const rawStrategy = cfg.strategy === null || cfg.strategy === undefined || cfg.strategy === ''
      ? null
      : normalizeStrategy(cfg.strategy);
    return {
      id: String(cfg.id || `rule_${index + 1}`).trim(),
      name: String(cfg.name || cfg.label || `Rule ${index + 1}`).trim(),
      priority: Number.isFinite(Number(cfg.priority)) ? Number(cfg.priority) : index,
      enabled: cfg.enabled !== false,
      match: {
        branchIds,
        locationTypes,
        sourceChannels,
        ageMin,
        ageMax,
      },
      strategy: rawStrategy,
      assigneeUserIds: normalizeIdList(cfg.assigneeUserIds ?? cfg.userIds ?? cfg.assignees),
      maxOpenLeads: toNonNegativeInt(cfg.maxOpenLeads, 0),
      dailyCap: toNonNegativeInt(cfg.dailyCap, 0),
    };
  });
}

function normalizeConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};

  const assigneeUserIds = normalizeIdList(cfg.assigneeUserIds);
  const eligibleRoles = Array.from(new Set(
    normalizeStringList(cfg.eligibleRoles).map((r) => r.toUpperCase())
  ));

  const branchAssignees = {};
  if (cfg.branchAssignees && typeof cfg.branchAssignees === 'object' && !Array.isArray(cfg.branchAssignees)) {
    for (const [branchId, list] of Object.entries(cfg.branchAssignees)) {
      const cleanBranch = String(branchId || '').trim();
      if (!cleanBranch || !Array.isArray(list)) continue;
      const cleanList = normalizeIdList(list);
      if (cleanList.length) branchAssignees[cleanBranch] = cleanList;
    }
  }

  const lastAssignedByBranch = {};
  if (cfg.lastAssignedByBranch && typeof cfg.lastAssignedByBranch === 'object' && !Array.isArray(cfg.lastAssignedByBranch)) {
    for (const [branchId, uid] of Object.entries(cfg.lastAssignedByBranch)) {
      const cleanBranch = String(branchId || '').trim();
      const cleanUid = String(uid || '').trim();
      if (cleanBranch && cleanUid) lastAssignedByBranch[cleanBranch] = cleanUid;
    }
  }

  const lastAssignedByRule = {};
  if (cfg.lastAssignedByRule && typeof cfg.lastAssignedByRule === 'object' && !Array.isArray(cfg.lastAssignedByRule)) {
    for (const [ruleId, uid] of Object.entries(cfg.lastAssignedByRule)) {
      const cleanRule = String(ruleId || '').trim();
      const cleanUid = String(uid || '').trim();
      if (cleanRule && cleanUid) lastAssignedByRule[cleanRule] = cleanUid;
    }
  }

  const stickyOwnerDays = toNonNegativeInt(cfg.stickyOwnerDays, 60);

  return {
    enabled: Boolean(cfg.enabled),
    confirmationQueueEnabled: Boolean(cfg.confirmationQueueEnabled),
    strategy: normalizeStrategy(cfg.strategy),
    eligibleRoles,
    assigneeUserIds,
    branchAssignees,
    notifyAssignee: cfg.notifyAssignee !== false,
    syncCustomerOwner: cfg.syncCustomerOwner !== false,
    maxOpenLeads: toNonNegativeInt(cfg.maxOpenLeads, 0),
    dailyCap: toNonNegativeInt(cfg.dailyCap, 0),
    memberDailyQuotas: normalizeNumericMap(cfg.memberDailyQuotas),
    memberWeights: normalizeNumericMap(cfg.memberWeights, { positive: true }),
    stickyOwnerEnabled: Boolean(cfg.stickyOwnerEnabled),
    stickyOwnerDays: stickyOwnerDays > 0 ? stickyOwnerDays : 60,
    respectOnlineStatus: Boolean(cfg.respectOnlineStatus),
    respectHrShifts: Boolean(cfg.respectHrShifts),
    workingHours: normalizeWorkingHours(cfg.workingHours, cfg),
    fallbackMode: normalizeFallbackMode(cfg.fallbackMode),
    supervisorUserIds: normalizeIdList(cfg.supervisorUserIds),
    rules: normalizeRules(cfg.rules),
    callCycle: normalizeCallCycle(cfg.callCycle),
    sla: normalizeSla(cfg.sla),
    lastAssignedUserId: cfg.lastAssignedUserId ? String(cfg.lastAssignedUserId).trim() : null,
    lastAssignedByBranch,
    lastAssignedByRule,
    updatedAt: cfg.updatedAt || null,
    updatedBy: cfg.updatedBy || null,
  };
}


async function getDistributionConfig(companyId, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseCompanySettings(company?.settings);
  return normalizeConfig(settings.demoDayLeadDistribution || {});
}

async function saveDistributionConfig(companyId, nextConfig, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseCompanySettings(company?.settings);
  const normalized = normalizeConfig(nextConfig);
  settings.demoDayLeadDistribution = normalized;
  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(settings) },
  });
  return normalized;
}


async function updateDistributionConfig(companyId, patch = {}, actor = null, prismaClient = null) {
  const prisma = prismaClient || sharedDatabase.getSharedPrismaClient();
  const [current, staff] = await Promise.all([
    getDistributionConfig(companyId, prisma),
    listEligibleStaff(companyId, prisma),
  ]);
  const validStaffIds = new Set(staff.map((s) => s.id));

  const next = {
    ...current,
    branchAssignees: { ...current.branchAssignees },
    lastAssignedByBranch: { ...current.lastAssignedByBranch },
    lastAssignedByRule: { ...current.lastAssignedByRule },
    workingHours: { ...current.workingHours },
    callCycle: { ...current.callCycle },
    sla: { ...current.sla },
    rules: current.rules.map((r) => ({ ...r, match: { ...r.match } })),
  };

  if (patch.enabled !== undefined) next.enabled = Boolean(patch.enabled);
  if (patch.confirmationQueueEnabled !== undefined) next.confirmationQueueEnabled = Boolean(patch.confirmationQueueEnabled);
  if (patch.strategy !== undefined) next.strategy = normalizeStrategy(patch.strategy);
  if (patch.notifyAssignee !== undefined) next.notifyAssignee = Boolean(patch.notifyAssignee);
  if (patch.syncCustomerOwner !== undefined) next.syncCustomerOwner = Boolean(patch.syncCustomerOwner);
  if (patch.maxOpenLeads !== undefined) next.maxOpenLeads = toNonNegativeInt(patch.maxOpenLeads, current.maxOpenLeads);
  if (patch.dailyCap !== undefined) next.dailyCap = toNonNegativeInt(patch.dailyCap, current.dailyCap);
  if (patch.stickyOwnerEnabled !== undefined) next.stickyOwnerEnabled = Boolean(patch.stickyOwnerEnabled);
  if (patch.stickyOwnerDays !== undefined) {
    const days = toNonNegativeInt(patch.stickyOwnerDays, current.stickyOwnerDays);
    next.stickyOwnerDays = days > 0 ? days : 60;
  }
  if (patch.respectOnlineStatus !== undefined) next.respectOnlineStatus = Boolean(patch.respectOnlineStatus);
  if (patch.respectHrShifts !== undefined) next.respectHrShifts = Boolean(patch.respectHrShifts);
  if (patch.fallbackMode !== undefined) next.fallbackMode = normalizeFallbackMode(patch.fallbackMode);

  if (Array.isArray(patch.eligibleRoles)) {
    next.eligibleRoles = Array.from(new Set(
      normalizeStringList(patch.eligibleRoles).map((r) => r.toUpperCase())
    ));
  }

  if (Array.isArray(patch.assigneeUserIds)) {
    next.assigneeUserIds = normalizeIdList(patch.assigneeUserIds).filter((id) => validStaffIds.has(id));
  }

  if (patch.branchAssignees && typeof patch.branchAssignees === 'object' && !Array.isArray(patch.branchAssignees)) {
    const cleanMap = {};
    for (const [branchId, list] of Object.entries(patch.branchAssignees)) {
      const cleanBranch = String(branchId || '').trim();
      if (!cleanBranch || !Array.isArray(list)) continue;
      const validList = normalizeIdList(list).filter((id) => validStaffIds.has(id));
      if (validList.length) cleanMap[cleanBranch] = validList;
    }
    next.branchAssignees = cleanMap;
  }

  if (patch.supervisorUserIds !== undefined) {
    next.supervisorUserIds = normalizeIdList(patch.supervisorUserIds).filter((id) => validStaffIds.has(id));
  }

  if (patch.memberDailyQuotas !== undefined) {
    const clean = {};
    for (const [uid, n] of Object.entries(normalizeNumericMap(patch.memberDailyQuotas))) {
      if (validStaffIds.has(uid)) clean[uid] = n;
    }
    next.memberDailyQuotas = clean;
  }

  if (patch.memberWeights !== undefined) {
    const clean = {};
    for (const [uid, n] of Object.entries(normalizeNumericMap(patch.memberWeights, { positive: true }))) {
      if (validStaffIds.has(uid)) clean[uid] = n;
    }
    next.memberWeights = clean;
  }

  if (patch.workingHours && typeof patch.workingHours === 'object' && !Array.isArray(patch.workingHours)) {
    next.workingHours = normalizeWorkingHours({ ...next.workingHours, ...patch.workingHours }, patch);
  } else if (
    patch.workingHoursEnabled !== undefined || patch.workingDays !== undefined ||
    patch.workingHoursStart !== undefined || patch.workingHoursEnd !== undefined
  ) {
    next.workingHours = normalizeWorkingHours({
      ...next.workingHours,
      ...(patch.workingHoursEnabled !== undefined ? { enabled: patch.workingHoursEnabled } : {}),
      ...(patch.workingDays !== undefined ? { days: patch.workingDays } : {}),
      ...(patch.workingHoursStart !== undefined ? { start: patch.workingHoursStart } : {}),
      ...(patch.workingHoursEnd !== undefined ? { end: patch.workingHoursEnd } : {}),
    }, patch);
  }

  if (patch.callCycle && typeof patch.callCycle === 'object' && !Array.isArray(patch.callCycle)) {
    next.callCycle = normalizeCallCycle({ ...next.callCycle, ...patch.callCycle });
  }

  if (patch.sla && typeof patch.sla === 'object' && !Array.isArray(patch.sla)) {
    const wasEnabled = Boolean(next.sla.enabled);
    // enabledAt is owned by the server; never accept it from the request.
    const mergedSla = normalizeSla({
      ...next.sla,
      ...patch.sla,
      enabledAt: next.sla.enabledAt,
    });
    if (!wasEnabled && mergedSla.enabled) {
      mergedSla.enabledAt = new Date().toISOString();
    } else if (!mergedSla.enabled) {
      mergedSla.enabledAt = null;
    }
    next.sla = mergedSla;
  }

  if (Array.isArray(patch.rules)) {
    next.rules = normalizeRules(patch.rules).map((rule) => ({
      ...rule,
      assigneeUserIds: rule.assigneeUserIds.filter((id) => validStaffIds.has(id)),
    }));
  }

  next.updatedAt = new Date().toISOString();
  if (actor) {
    next.updatedBy = actor.name || actor.email || actor.id || null;
  }

  const saved = await saveDistributionConfig(companyId, next, prisma);
  const effects = [];
  queueAudit(effects, {
    companyId,
    action: 'UPDATE_DEMO_LEAD_DISTRIBUTION',
    actor,
    entityId: companyId,
    description: saved.enabled
      ? `تحديث إعدادات توزيع ليدز الديمو داي (${saved.strategy})`
      : 'تحديث إعدادات توزيع ليدز الديمو داي',
    details: {
      enabled: saved.enabled,
      strategy: saved.strategy,
      assigneesCount: saved.assigneeUserIds.length,
      fallbackMode: saved.fallbackMode,
    },
  });
  await runEffects(effects);
  return saved;
}


module.exports = {
  parseCompanySettings,
  normalizeStrategy,
  normalizeFallbackMode,
  toNonNegativeInt,
  normalizeIdList,
  normalizeStringList,
  normalizeWorkingHours,
  normalizeCallCycle,
  normalizeSla,
  normalizeNumericMap,
  normalizeRules,
  normalizeConfig,
  getDistributionConfig,
  saveDistributionConfig,
  updateDistributionConfig,
};
