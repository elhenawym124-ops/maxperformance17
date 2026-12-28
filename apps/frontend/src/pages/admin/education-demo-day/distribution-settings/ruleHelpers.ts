import type { DistributionConfig, DistributionRule, ValidationErrors } from "./types";

export function ruleHasCondition(rule: DistributionRule): boolean {
  const m = rule.match;
  return (
    m.branchIds.length > 0 ||
    m.locationTypes.length > 0 ||
    m.sourceChannels.length > 0 ||
    (m.ageMin !== null && m.ageMin !== undefined) ||
    (m.ageMax !== null && m.ageMax !== undefined)
  );
}

export function ruleHasPeople(rule: DistributionRule): boolean {
  return rule.assigneeUserIds.length > 0;
}

export function validateDistributionConfig(config: DistributionConfig): ValidationErrors {
  const errors: ValidationErrors = {};
  if (
    config.sla.autoReassignMinutes > 0 &&
    config.sla.autoReassignMinutes <= config.sla.firstContactMinutes
  ) {
    errors["sla.autoReassignMinutes"] = "النقل لزميل لازم يكون بعد التنبيه";
  }
  if (config.workingHours.enabled) {
    if (!String(config.workingHours.start || "").trim()) {
      errors["workingHours.start"] = "وقت البداية مطلوب";
    }
    if (!String(config.workingHours.end || "").trim()) {
      errors["workingHours.end"] = "وقت النهاية مطلوب";
    }
  }
  if (config.fallbackMode === "SUPERVISOR" && config.supervisorUserIds.length === 0) {
    errors["fallbackMode.supervisorUserIds"] = "اختر مشرفًا واحدًا على الأقل";
  }
  for (const rule of config.rules) {
    if (!ruleHasCondition(rule)) {
      errors[`rules.${rule.id}.match`] = "القاعدة محتاجة شرط واحد على الأقل";
    }
    if (!ruleHasPeople(rule)) {
      errors[`rules.${rule.id}.assigneeUserIds`] = "القاعدة محتاجة موظف واحد على الأقل";
    }
  }
  return errors;
}

export function createRule(index: number, isEn: boolean): DistributionRule {
  const unique = `${Date.now().toString(36)}_${Math.floor(Math.random() * 1_000_000)}`;
  return {
    id: `rule_${unique}`,
    name: isEn ? `Rule ${index + 1}` : `قاعدة ${index + 1}`,
    priority: index,
    enabled: true,
    match: {
      branchIds: [],
      locationTypes: [],
      sourceChannels: [],
      ageMin: null,
      ageMax: null,
    },
    strategy: null,
    assigneeUserIds: [],
    maxOpenLeads: 0,
    dailyCap: 0,
  };
}

export function reorderRules(
  rules: DistributionRule[],
  index: number,
  direction: -1 | 1
): DistributionRule[] {
  const target = index + direction;
  if (index < 0 || index >= rules.length || target < 0 || target >= rules.length) return rules;
  const next = [...rules];
  const current = next[index]!;
  next[index] = next[target]!;
  next[target] = current;
  return next.map((rule, position) => ({ ...rule, priority: position }));
}

export function computeWeightShares(
  assigneeUserIds: string[],
  weights: Record<string, number>
): Record<string, number> {
  const ids = Array.from(new Set(assigneeUserIds.filter(Boolean)));
  if (ids.length === 0) return {};
  const resolved = ids.map((id) => {
    const value = Number(weights[id]);
    return { id, weight: Number.isFinite(value) && value > 0 ? value : 1 };
  });
  const total = resolved.reduce((sum, entry) => sum + entry.weight, 0);
  if (total <= 0) return {};
  const shares: Record<string, number> = {};
  for (const entry of resolved) {
    shares[entry.id] = Math.round((entry.weight / total) * 1000) / 10;
  }
  return shares;
}
