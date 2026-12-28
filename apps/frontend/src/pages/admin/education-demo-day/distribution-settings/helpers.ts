import type {
  DistributionConfig,
  DistributionRule,
  RuleMatch,
  WorkingHoursConfig,
} from "./types";

export const FALLBACK_CONFIG_DEFAULTS = {
  strategy: "ROUND_ROBIN" as const,
  stickyOwnerDays: 60,
  maxCallsNoAnswer: 3,
  intervalMinutes: 30,
  firstContactMinutes: 15,
  autoReassignMinutes: 30,
  maxAutoReassigns: 2,
  workingHours: {
    enabled: false,
    timezone: "Africa/Cairo",
    days: [] as string[],
    start: "09:00",
    end: "18:00",
  },
};

const toInt = (value: unknown, fallback: number): number => {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : fallback;
};

const toStringList = (value: unknown): string[] => {
  if (!Array.isArray(value)) return [];
  return Array.from(new Set(value.map((item) => String(item || "").trim()).filter(Boolean)));
};

const toNumberMap = (value: unknown, positiveOnly = false): Record<string, number> => {
  const out: Record<string, number> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const id = String(key || "").trim();
    const n = Number(raw);
    if (!id || !Number.isFinite(n)) continue;
    if (positiveOnly ? n <= 0 : n < 0 || !Number.isInteger(n)) continue;
    out[id] = n;
  }
  return out;
};

const toIdListMap = (value: unknown): Record<string, string[]> => {
  const out: Record<string, string[]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    const id = String(key || "").trim();
    const ids = toStringList(list);
    if (id && ids.length > 0) out[id] = ids;
  }
  return out;
};

const STRATEGIES = ["ROUND_ROBIN", "LEAST_LOAD", "BRANCH_ROUND_ROBIN", "WEIGHTED", "QUOTA_BATCH", "RULE_BASED"];
const FALLBACK_MODES = ["UNASSIGNED_ALERT", "GENERAL_POOL", "SUPERVISOR"];

export function normalizeRule(raw: any, index: number): DistributionRule {
  const r = raw && typeof raw === "object" ? raw : {};
  const matchRaw = r.match && typeof r.match === "object" ? r.match : {};
  const strategy = STRATEGIES.includes(String(r.strategy || "").toUpperCase())
    ? (String(r.strategy).toUpperCase() as DistributionRule["strategy"])
    : null;
  const match: RuleMatch = {
    branchIds: toStringList(matchRaw.branchIds),
    locationTypes: toStringList(matchRaw.locationTypes).map((item) => item.toUpperCase()),
    sourceChannels: toStringList(matchRaw.sourceChannels).map((item) => item.toUpperCase()),
    ageMin: matchRaw.ageMin === null || matchRaw.ageMin === undefined || matchRaw.ageMin === ""
      ? null
      : Number.isFinite(Number(matchRaw.ageMin)) ? Number(matchRaw.ageMin) : null,
    ageMax: matchRaw.ageMax === null || matchRaw.ageMax === undefined || matchRaw.ageMax === ""
      ? null
      : Number.isFinite(Number(matchRaw.ageMax)) ? Number(matchRaw.ageMax) : null,
  };
  const priority = Number.isFinite(Number(r.priority)) ? Number(r.priority) : index;
  return {
    id: String(r.id || `rule_${index + 1}`),
    name: String(r.name || `Rule ${index + 1}`),
    priority,
    enabled: r.enabled !== false,
    match,
    strategy,
    assigneeUserIds: toStringList(r.assigneeUserIds),
    maxOpenLeads: toInt(r.maxOpenLeads, 0),
    dailyCap: toInt(r.dailyCap, 0),
  };
}

export function normalizeDistributionConfig(raw: any): DistributionConfig {
  const cfg = raw && typeof raw === "object" ? raw : {};
  const wh = cfg.workingHours && typeof cfg.workingHours === "object" ? cfg.workingHours : {};
  const cc = cfg.callCycle && typeof cfg.callCycle === "object" ? cfg.callCycle : {};
  const sla = cfg.sla && typeof cfg.sla === "object" ? cfg.sla : {};
  const fallbackMode = FALLBACK_MODES.includes(String(cfg.fallbackMode || "").toUpperCase())
    ? (String(cfg.fallbackMode).toUpperCase() as DistributionConfig["fallbackMode"])
    : "UNASSIGNED_ALERT";
  const strategy = STRATEGIES.includes(String(cfg.strategy || "").toUpperCase())
    ? (String(cfg.strategy).toUpperCase() as DistributionConfig["strategy"])
    : FALLBACK_CONFIG_DEFAULTS.strategy;
  const stickyDays = toInt(cfg.stickyOwnerDays, FALLBACK_CONFIG_DEFAULTS.stickyOwnerDays);
  const workingHours: WorkingHoursConfig = {
    enabled: Boolean(wh.enabled),
    timezone: String(wh.timezone || FALLBACK_CONFIG_DEFAULTS.workingHours.timezone),
    days: toStringList(wh.days).map((day) => day.toUpperCase().slice(0, 3)),
    start: String(wh.start || FALLBACK_CONFIG_DEFAULTS.workingHours.start),
    end: String(wh.end || FALLBACK_CONFIG_DEFAULTS.workingHours.end),
  };
  return {
    enabled: Boolean(cfg.enabled),
    strategy,
    eligibleRoles: toStringList(cfg.eligibleRoles).map((role) => role.toUpperCase()),
    assigneeUserIds: toStringList(cfg.assigneeUserIds),
    branchAssignees: toIdListMap(cfg.branchAssignees),
    notifyAssignee: cfg.notifyAssignee !== false,
    syncCustomerOwner: cfg.syncCustomerOwner !== false,
    maxOpenLeads: toInt(cfg.maxOpenLeads, 0),
    dailyCap: toInt(cfg.dailyCap, 0),
    memberDailyQuotas: toNumberMap(cfg.memberDailyQuotas),
    memberWeights: toNumberMap(cfg.memberWeights, true),
    stickyOwnerEnabled: Boolean(cfg.stickyOwnerEnabled),
    stickyOwnerDays: stickyDays > 0 ? stickyDays : FALLBACK_CONFIG_DEFAULTS.stickyOwnerDays,
    respectOnlineStatus: Boolean(cfg.respectOnlineStatus),
    respectHrShifts: Boolean(cfg.respectHrShifts),
    workingHours,
    fallbackMode,
    supervisorUserIds: toStringList(cfg.supervisorUserIds),
    rules: Array.isArray(cfg.rules) ? cfg.rules.map(normalizeRule) : [],
    callCycle: {
      maxCallsNoAnswer: toInt(cc.maxCallsNoAnswer, FALLBACK_CONFIG_DEFAULTS.maxCallsNoAnswer),
      intervalMinutes: toInt(cc.intervalMinutes, FALLBACK_CONFIG_DEFAULTS.intervalMinutes),
      requireCancelReason: Boolean(cc.requireCancelReason),
    },
    sla: {
      enabled: Boolean(sla.enabled),
      enabledAt: sla.enabledAt || null,
      firstContactMinutes: toInt(sla.firstContactMinutes, FALLBACK_CONFIG_DEFAULTS.firstContactMinutes),
      autoReassignMinutes: toInt(sla.autoReassignMinutes, FALLBACK_CONFIG_DEFAULTS.autoReassignMinutes),
      maxAutoReassigns: toInt(sla.maxAutoReassigns, FALLBACK_CONFIG_DEFAULTS.maxAutoReassigns),
      notifySupervisorOnBreach: sla.notifySupervisorOnBreach !== false,
    },
  };
}

export function cloneConfig(config: DistributionConfig): DistributionConfig {
  return JSON.parse(JSON.stringify(config)) as DistributionConfig;
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function diffObject<T extends object>(base: T, draft: T, keys: string[]): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  let changed = false;
  for (const key of keys) {
    const a = (base as Record<string, unknown>)[key];
    const b = (draft as Record<string, unknown>)[key];
    if (!same(a, b)) {
      out[key] = b;
      changed = true;
    }
  }
  return changed ? out : null;
}

export function cleanRuleForSave(rule: DistributionRule, index: number): DistributionRule {
  return {
    id: rule.id,
    name: rule.name,
    priority: index,
    enabled: rule.enabled !== false,
    match: {
      branchIds: toStringList(rule.match.branchIds),
      locationTypes: toStringList(rule.match.locationTypes),
      sourceChannels: toStringList(rule.match.sourceChannels),
      ageMin: rule.match.ageMin ?? null,
      ageMax: rule.match.ageMax ?? null,
    },
    strategy: rule.strategy || null,
    assigneeUserIds: toStringList(rule.assigneeUserIds),
    maxOpenLeads: toInt(rule.maxOpenLeads, 0),
    dailyCap: toInt(rule.dailyCap, 0),
  };
}

/** Partial PUT payload: only fields whose value differs from the saved baseline. */
export function buildChangedPatch(
  baseline: DistributionConfig,
  draft: DistributionConfig
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const simpleKeys: Array<keyof DistributionConfig> = [
    "enabled",
    "strategy",
    "notifyAssignee",
    "syncCustomerOwner",
    "maxOpenLeads",
    "dailyCap",
    "stickyOwnerEnabled",
    "stickyOwnerDays",
    "respectOnlineStatus",
    "respectHrShifts",
    "fallbackMode",
  ];
  for (const key of simpleKeys) {
    if (baseline[key] !== draft[key]) patch[key] = draft[key];
  }
  const fullKeys: Array<keyof DistributionConfig> = [
    "assigneeUserIds",
    "branchAssignees",
    "memberDailyQuotas",
    "memberWeights",
    "supervisorUserIds",
  ];
  for (const key of fullKeys) {
    if (!same(baseline[key], draft[key])) patch[key] = draft[key];
  }
  const workingDiff = diffObject(baseline.workingHours, draft.workingHours, [
    "enabled",
    "timezone",
    "days",
    "start",
    "end",
  ]);
  if (workingDiff) patch["workingHours"] = workingDiff;
  const callCycleDiff = diffObject(baseline.callCycle, draft.callCycle, [
    "maxCallsNoAnswer",
    "intervalMinutes",
    "requireCancelReason",
  ]);
  if (callCycleDiff) patch["callCycle"] = callCycleDiff;
  const slaDiff = diffObject(baseline.sla, draft.sla, [
    "enabled",
    "firstContactMinutes",
    "autoReassignMinutes",
    "maxAutoReassigns",
    "notifySupervisorOnBreach",
  ]);
  if (slaDiff) patch["sla"] = slaDiff;

  const baselineRules = baseline.rules.map(cleanRuleForSave);
  const draftRules = draft.rules.map(cleanRuleForSave);
  if (!same(baselineRules, draftRules)) {
    patch["rules"] = draftRules;
  }
  return patch;
}
export { ruleHasCondition, ruleHasPeople, validateDistributionConfig, createRule, reorderRules, computeWeightShares } from "./ruleHelpers";
