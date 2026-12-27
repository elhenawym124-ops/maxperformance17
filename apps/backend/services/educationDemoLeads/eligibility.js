// Rule matching and candidate eligibility checks.
const { EXCLUDED_STAFF_ROLES } = require('./constants');
const { isWithinWorkingHours } = require('./time');
const { safeIsUserOnline } = require('./staff');

function selectMatchingRule(config, lead) {
  const rules = Array.isArray(config.rules) ? config.rules : [];
  const ordered = rules
    .map((rule, index) => ({ rule, index }))
    .filter(({ rule }) => rule && rule.enabled !== false)
    .sort((a, b) => {
      const pa = Number.isFinite(Number(a.rule.priority)) ? Number(a.rule.priority) : a.index;
      const pb = Number.isFinite(Number(b.rule.priority)) ? Number(b.rule.priority) : b.index;
      return pa - pb || a.index - b.index;
    });
  for (const { rule } of ordered) {
    if (matchesRule(rule, lead || {})) return rule;
  }
  return null;
}

function matchesRule(rule, lead) {
  const match = rule?.match || {};
  const branchId = lead.branchId ? String(lead.branchId).trim() : null;
  if (Array.isArray(match.branchIds) && match.branchIds.length > 0) {
    if (!branchId || !match.branchIds.includes(branchId)) return false;
  }
  const location = String(lead.locationPreference || lead.locationType || '').trim().toUpperCase();
  if (Array.isArray(match.locationTypes) && match.locationTypes.length > 0) {
    if (!location || !match.locationTypes.includes(location)) return false;
  }
  const channel = String(lead.sourceChannel || '').trim().toUpperCase();
  if (Array.isArray(match.sourceChannels) && match.sourceChannels.length > 0) {
    if (!channel || !match.sourceChannels.includes(channel)) return false;
  }
  const age = lead.age === null || lead.age === undefined || lead.age === '' ? null : Number(lead.age);
  if (match.ageMin !== null && match.ageMin !== undefined) {
    if (age === null || Number.isNaN(age) || age < Number(match.ageMin)) return false;
  }
  if (match.ageMax !== null && match.ageMax !== undefined) {
    if (age === null || Number.isNaN(age) || age > Number(match.ageMax)) return false;
  }
  return true;
}

function getDailyCount(staff, dailyCounts, fallbackToLoad = false) {
  if (dailyCounts) {
    if (typeof dailyCounts.get === 'function' && dailyCounts.has(staff.id)) {
      return Number(dailyCounts.get(staff.id) || 0);
    }
    if (Object.prototype.hasOwnProperty.call(dailyCounts, staff.id)) {
      return Number(dailyCounts[staff.id] || 0);
    }
  }
  if (staff.dailyAssignedCount !== undefined && staff.dailyAssignedCount !== null) {
    return Number(staff.dailyAssignedCount) || 0;
  }
  if (staff.todayAssigned !== undefined && staff.todayAssigned !== null) {
    return Number(staff.todayAssigned) || 0;
  }
  return fallbackToLoad ? Number(staff.activeLoad || 0) : 0;
}

function getWeightLoad(staff, dailyCounts) {
  if (dailyCounts) return getDailyCount(staff, dailyCounts, true);
  if (staff.dailyAssignedCount !== undefined && staff.dailyAssignedCount !== null) {
    return Number(staff.dailyAssignedCount) || 0;
  }
  if (staff.todayAssigned !== undefined && staff.todayAssigned !== null) {
    return Number(staff.todayAssigned) || 0;
  }
  return Number(staff.activeLoad || 0);
}

function evaluateStaffEligibility(staff, ctx) {
  const {
    config,
    rule,
    now,
    dailyCounts,
    excludeUserIds,
    poolIds,
  } = ctx;
  const id = staff.id;

  if (excludeUserIds && excludeUserIds.has(id)) {
    return { eligible: false, reason: 'excluded' };
  }

  const role = String(staff.role || 'AGENT').toUpperCase();
  if (EXCLUDED_STAFF_ROLES.has(role)) {
    return { eligible: false, reason: 'role_excluded' };
  }
  if (Array.isArray(config.eligibleRoles) && config.eligibleRoles.length > 0 && !config.eligibleRoles.includes(role)) {
    return { eligible: false, reason: 'role_not_allowed' };
  }
  if (poolIds && !poolIds.includes(id)) {
    return { eligible: false, reason: 'not_in_pool' };
  }

  const effectiveMaxOpen = rule && rule.maxOpenLeads > 0 ? rule.maxOpenLeads : config.maxOpenLeads;
  if (effectiveMaxOpen > 0 && Number(staff.activeLoad || 0) >= effectiveMaxOpen) {
    return { eligible: false, reason: 'max_open_leads' };
  }

  const memberQuota = Number(config.memberDailyQuotas?.[id] || 0);
  const effectiveDailyCap = memberQuota > 0
    ? memberQuota
    : (rule && rule.dailyCap > 0 ? rule.dailyCap : config.dailyCap);
  if (effectiveDailyCap > 0 && getDailyCount(staff, dailyCounts, true) >= effectiveDailyCap) {
    return { eligible: false, reason: 'daily_cap' };
  }

  if (config.respectOnlineStatus) {
    const online = staff.online !== undefined && staff.online !== null
      ? Boolean(staff.online)
      : safeIsUserOnline(id);
    const availability = String(staff.availability || '').toLowerCase();
    if (!online || availability === 'offline') {
      return { eligible: false, reason: 'offline' };
    }
  }

  if (config.workingHours && config.workingHours.enabled) {
    const ok = staff.withinWorkingHours !== undefined && staff.withinWorkingHours !== null
      ? Boolean(staff.withinWorkingHours)
      : isWithinWorkingHours(config.workingHours, now, staff.timezone);
    if (!ok) return { eligible: false, reason: 'outside_working_hours' };
  }

  if (config.respectHrShifts) {
    const onShift = staff.onShift !== undefined
      ? staff.onShift
      : (staff.shiftAvailable !== undefined ? staff.shiftAvailable : staff.hasShift);
    if (onShift !== true) return { eligible: false, reason: 'off_shift' };
  }

  return { eligible: true, reason: null };
}

function buildDiagnostics({ staffList, config, rule, now, dailyCounts, excludeUserIds, poolIds }) {
  return (staffList || []).map((staff) => {
    const evaluation = evaluateStaffEligibility(staff, {
      config,
      rule,
      now,
      dailyCounts,
      excludeUserIds,
      poolIds,
    });
    return {
      id: staff.id,
      name: staff.name,
      role: staff.role || null,
      activeLoad: Number(staff.activeLoad || 0),
      dailyAssignedCount: getDailyCount(staff, dailyCounts, false),
      online: Boolean(staff.online),
      availability: staff.availability || 'available',
      eligible: evaluation.eligible,
      excludedReason: evaluation.reason,
      reason: evaluation.reason,
      inPool: !poolIds || poolIds.includes(staff.id),
    };
  });
}


// Everybody the settings name as a receiver. Empty: the company never chose a team.
function chosenTeamIds(config) {
  const pool = new Set(config.assigneeUserIds || []);
  for (const list of Object.values(config.branchAssignees || {})) {
    if (Array.isArray(list)) list.forEach((id) => pool.add(id));
  }
  for (const rule of config.rules || []) (rule.assigneeUserIds || []).forEach((id) => pool.add(id));
  return pool;
}

module.exports = {
  chosenTeamIds,
  selectMatchingRule,
  matchesRule,
  getDailyCount,
  getWeightLoad,
  evaluateStaffEligibility,
  buildDiagnostics,
};
