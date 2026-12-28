// Candidate picking strategies, fallback resolution and lead resolution.
const { normalizeConfig, normalizeIdList } = require('./config');
const { selectMatchingRule, evaluateStaffEligibility, buildDiagnostics, getDailyCount, getWeightLoad } = require('./eligibility');
const { findStickyOwner } = require('./leads');

function pickNextCandidate({
  config: rawConfig,
  staffList = [],
  branchId = null,
  lead = null,
  now = new Date(),
  dailyCounts = null,
  excludeUserIds = [],
  rule: suppliedRule,
  stickyUserId = null,
  poolOverride = null,
}) {
  const config = normalizeConfig(rawConfig);
  const leadCtx = lead || { branchId };
  const excludeSet = new Set((excludeUserIds || []).map((id) => String(id)));
  const rule = suppliedRule !== undefined
    ? suppliedRule
    : (config.strategy === 'RULE_BASED' ? selectMatchingRule(config, leadCtx) : null);

  const effectiveStrategy = rule?.strategy || (config.strategy === 'RULE_BASED' ? 'ROUND_ROBIN' : config.strategy);
  const ruleName = rule ? (rule.name || rule.id) : null;
  const ruleId = rule ? rule.id : null;

  const baseResult = {
    strategy: effectiveStrategy,
    ruleName,
    ruleId,
    sticky: false,
    fallback: null,
    pointerBranchId: null,
    pointerRuleId: null,
  };

  if (config.strategy === 'RULE_BASED' && !rule && !poolOverride && !stickyUserId) {
    const diagnostics = buildDiagnostics({
      staffList,
      config,
      rule: null,
      now,
      dailyCounts,
      excludeUserIds: excludeSet,
      poolIds: null,
    });
    return { ...baseResult, candidate: null, reason: 'no_matching_rule', diagnostics };
  }

  if (stickyUserId) {
    const stickyStaff = (staffList || []).find((s) => s.id === stickyUserId);
    if (stickyStaff) {
      const evaluation = evaluateStaffEligibility(stickyStaff, {
        config,
        rule,
        now,
        dailyCounts,
        excludeUserIds: excludeSet,
        poolIds: null,
      });
      if (evaluation.eligible) {
        const diagnostics = buildDiagnostics({
          staffList,
          config,
          rule,
          now,
          dailyCounts,
          excludeUserIds: excludeSet,
          poolIds: null,
        });
        return {
          ...baseResult,
          candidate: stickyStaff,
          strategy: 'STICKY_OWNER',
          ruleName: 'STICKY_OWNER',
          ruleId: null,
          sticky: true,
          stickyReason: 'sticky_owner',
          reason: 'assigned',
          diagnostics,
        };
      }
    }
  }

  let pool = poolOverride;
  let pointerKey = null;
  let pointerMap = null;

  if (!pool) {
    if (rule) {
      pool = (rule.assigneeUserIds && rule.assigneeUserIds.length > 0)
        ? rule.assigneeUserIds
        : config.assigneeUserIds;
      if (rule.assigneeUserIds && rule.assigneeUserIds.length > 0) {
        pointerKey = rule.id;
        pointerMap = 'rule';
      }
    } else if (
      config.strategy === 'BRANCH_ROUND_ROBIN' &&
      branchId &&
      Array.isArray(config.branchAssignees?.[branchId]) &&
      config.branchAssignees[branchId].length > 0
    ) {
      pool = config.branchAssignees[branchId];
      pointerKey = branchId;
      pointerMap = 'branch';
    } else {
      pool = config.assigneeUserIds;
    }
  }

  let normalizedPool = normalizeIdList(pool || []);
  if (normalizedPool.length === 0 && Array.isArray(config.eligibleRoles) && config.eligibleRoles.length > 0) {
    normalizedPool = (staffList || [])
      .filter((s) => config.eligibleRoles.includes(String(s.role || '').toUpperCase()))
      .map((s) => s.id);
  }

  const staffMap = new Map((staffList || []).map((s) => [s.id, s]));
  const poolCandidates = normalizedPool.map((id) => staffMap.get(id)).filter(Boolean);

  const diagnostics = buildDiagnostics({
    staffList,
    config,
    rule,
    now,
    dailyCounts,
    excludeUserIds: excludeSet,
    poolIds: normalizedPool,
  });

  if (normalizedPool.length === 0 || poolCandidates.length === 0) {
    return {
      ...baseResult,
      candidate: null,
      reason: 'no_candidates',
      diagnostics,
    };
  }

  const evaluationById = new Map();
  for (const staff of poolCandidates) {
    evaluationById.set(staff.id, evaluateStaffEligibility(staff, {
      config,
      rule,
      now,
      dailyCounts,
      excludeUserIds: excludeSet,
      poolIds: normalizedPool,
    }));
  }
  const eligibleCandidates = poolCandidates.filter((s) => evaluationById.get(s.id)?.eligible);
  if (eligibleCandidates.length === 0) {
    return {
      ...baseResult,
      candidate: null,
      reason: 'no_candidates',
      diagnostics,
    };
  }

  let lastId = null;
  if (pointerMap === 'branch') lastId = config.lastAssignedByBranch?.[pointerKey] || null;
  else if (pointerMap === 'rule') lastId = config.lastAssignedByRule?.[pointerKey] || null;
  else lastId = config.lastAssignedUserId;

  const lastIdx = lastId ? eligibleCandidates.findIndex((c) => c.id === lastId) : -1;
  const rotated = lastIdx >= 0
    ? [...eligibleCandidates.slice(lastIdx + 1), ...eligibleCandidates.slice(0, lastIdx + 1)]
    : eligibleCandidates;

  let chosen = null;

  if (effectiveStrategy === 'LEAST_LOAD') {
    let best = rotated[0];
    for (const cand of rotated.slice(1)) {
      if (Number(cand.activeLoad || 0) < Number(best.activeLoad || 0)) best = cand;
    }
    chosen = best;
  } else if (effectiveStrategy === 'WEIGHTED') {
    let best = rotated[0];
    let bestWeight = Number(config.memberWeights?.[best.id] || 0) > 0 ? Number(config.memberWeights[best.id]) : 1;
    let bestLoad = getWeightLoad(best, dailyCounts);
    for (const cand of rotated.slice(1)) {
      const weight = Number(config.memberWeights?.[cand.id] || 0) > 0 ? Number(config.memberWeights[cand.id]) : 1;
      const load = getWeightLoad(cand, dailyCounts);
      if (load / weight < bestLoad / bestWeight) {
        best = cand;
        bestWeight = weight;
        bestLoad = load;
      }
    }
    chosen = best;
  } else if (effectiveStrategy === 'QUOTA_BATCH') {
    const quotaFor = (staff) => {
      const memberQuota = Number(config.memberDailyQuotas?.[staff.id] || 0);
      if (memberQuota > 0) return memberQuota;
      if (rule && rule.dailyCap > 0) return rule.dailyCap;
      if (config.dailyCap > 0) return config.dailyCap;
      return Infinity;
    };
    const hasRemaining = (staff) => {
      const quota = quotaFor(staff);
      if (!Number.isFinite(quota)) return true;
      return getDailyCount(staff, dailyCounts, true) < quota;
    };
    const lastCandidate = lastId ? eligibleCandidates.find((c) => c.id === lastId) : null;
    if (lastCandidate && hasRemaining(lastCandidate)) {
      chosen = lastCandidate;
    } else {
      chosen = eligibleCandidates.find((c) => hasRemaining(c)) || null;
    }
  } else {
    // ROUND_ROBIN, BRANCH_ROUND_ROBIN and fallback default
    chosen = rotated[0];
  }

  if (!chosen) {
    return { ...baseResult, candidate: null, reason: 'no_candidates', diagnostics };
  }

  return {
    ...baseResult,
    candidate: chosen,
    reason: 'assigned',
    pointerBranchId: pointerMap === 'branch' ? pointerKey : null,
    pointerRuleId: pointerMap === 'rule' ? pointerKey : null,
    pointerKey,
    pointerMap,
    diagnostics,
  };
}


async function pickSupervisorCandidate({ config, staffList, lead, now, dailyCounts, excludeUserIds }) {
  const explicit = Array.isArray(config.supervisorUserIds) && config.supervisorUserIds.length > 0
    ? config.supervisorUserIds
    : (staffList || [])
      .filter((s) => SUPERVISOR_ROLES.has(String(s.role || '').toUpperCase()))
      .map((s) => s.id);
  const staffMap = new Map((staffList || []).map((s) => [s.id, s]));
  const excludeSet = new Set((excludeUserIds || []).map((id) => String(id)));
  const candidates = normalizeIdList(explicit).map((id) => staffMap.get(id)).filter(Boolean);
  const eligible = candidates.filter((staff) => evaluateStaffEligibility(staff, {
    config,
    rule: null,
    now,
    dailyCounts,
    excludeUserIds: excludeSet,
    poolIds: null,
  }).eligible);
  if (eligible.length === 0) return null;
  const lastIdx = config.lastAssignedUserId ? eligible.findIndex((s) => s.id === config.lastAssignedUserId) : -1;
  const rotated = lastIdx >= 0
    ? [...eligible.slice(lastIdx + 1), ...eligible.slice(0, lastIdx + 1)]
    : eligible;
  let best = rotated[0];
  for (const cand of rotated.slice(1)) {
    if (Number(cand.activeLoad || 0) < Number(best.activeLoad || 0)) best = cand;
  }
  return {
    candidate: best,
    strategy: 'SUPERVISOR',
    ruleName: 'FALLBACK_SUPERVISOR',
    ruleId: null,
    sticky: false,
    fallback: 'SUPERVISOR',
    reason: 'fallback_supervisor',
    pointerBranchId: null,
    pointerRuleId: null,
    updatePointer: false,
  };
}


async function resolveCandidateForLead({
  prisma,
  companyId,
  config,
  staffList,
  lead,
  branchId = null,
  now = new Date(),
  dailyCounts = null,
  excludeUserIds = [],
}) {
  const rule = config.strategy === 'RULE_BASED' ? selectMatchingRule(config, lead || {}) : null;
  let stickyUserId = null;
  if (config.stickyOwnerEnabled && lead && lead.phone) {
    stickyUserId = await findStickyOwner(prisma, companyId, {
      phone: lead.phone,
      recordId: lead.recordId || lead.id || null,
      now,
      days: config.stickyOwnerDays,
    });
  }

  const primary = pickNextCandidate({
    config,
    staffList,
    branchId: branchId || lead?.branchId || null,
    lead,
    now,
    dailyCounts,
    excludeUserIds,
    rule,
    stickyUserId,
  });

  if (primary.candidate) {
    return primary;
  }

  const fallbackMode = config.fallbackMode || 'UNASSIGNED_ALERT';
  if (fallbackMode === 'GENERAL_POOL') {
    const fallbackStrategy = (config.strategy === 'RULE_BASED' || config.strategy === 'BRANCH_ROUND_ROBIN')
      ? 'ROUND_ROBIN'
      : config.strategy;
    const fallbackConfig = {
      ...config,
      strategy: fallbackStrategy,
      branchAssignees: {},
      rules: [],
    };
    if ((!fallbackConfig.assigneeUserIds || fallbackConfig.assigneeUserIds.length === 0) &&
        (!fallbackConfig.eligibleRoles || fallbackConfig.eligibleRoles.length === 0)) {
      fallbackConfig.assigneeUserIds = (staffList || []).map((s) => s.id);
    }
    const fallbackPick = pickNextCandidate({
      config: fallbackConfig,
      staffList,
      branchId: null,
      lead,
      now,
      dailyCounts,
      excludeUserIds,
      rule: null,
      stickyUserId: null,
    });
    if (fallbackPick.candidate) {
      return {
        ...fallbackPick,
        strategy: fallbackPick.strategy || fallbackStrategy,
        ruleName: 'FALLBACK_GENERAL_POOL',
        ruleId: null,
        fallback: 'GENERAL_POOL',
        reason: 'fallback_general_pool',
        primaryDiagnostics: primary.diagnostics,
      };
    }
    return {
      ...fallbackPick,
      candidate: null,
      fallback: 'GENERAL_POOL',
      reason: primary.reason === 'no_matching_rule' ? 'no_matching_rule' : 'no_candidates',
      primaryDiagnostics: primary.diagnostics,
    };
  }

  if (fallbackMode === 'SUPERVISOR') {
    const sup = await pickSupervisorCandidate({
      config,
      staffList,
      lead,
      now,
      dailyCounts,
      excludeUserIds,
    });
    if (sup && sup.candidate) {
      return { ...sup, diagnostics: primary.diagnostics, primaryDiagnostics: primary.diagnostics };
    }
    return {
      ...primary,
      candidate: null,
      fallback: 'SUPERVISOR',
      reason: primary.reason === 'no_matching_rule' ? 'no_matching_rule' : 'no_candidates',
    };
  }

  return {
    ...primary,
    fallback: null,
  };
}


module.exports = {
  pickNextCandidate,
  pickSupervisorCandidate,
  resolveCandidateForLead,
};
