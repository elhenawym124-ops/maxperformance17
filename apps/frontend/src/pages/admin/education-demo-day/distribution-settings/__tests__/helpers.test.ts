import {
  buildChangedPatch,
  computeWeightShares,
  createRule,
  normalizeDistributionConfig,
  reorderRules,
  validateDistributionConfig,
} from "../helpers";
import {
  ELIGIBILITY_REASON_CODES,
  simulationReasonText,
  strategyLabel,
} from "../labels";

const baseConfig = () =>
  normalizeDistributionConfig({
    enabled: false,
    strategy: "ROUND_ROBIN",
    assigneeUserIds: [],
    branchAssignees: {},
    notifyAssignee: true,
    syncCustomerOwner: true,
    maxOpenLeads: 0,
    dailyCap: 0,
    memberDailyQuotas: {},
    memberWeights: {},
    stickyOwnerEnabled: false,
    stickyOwnerDays: 60,
    respectOnlineStatus: false,
    respectHrShifts: false,
    workingHours: { enabled: false, timezone: "Africa/Cairo", days: [], start: "09:00", end: "18:00" },
    fallbackMode: "UNASSIGNED_ALERT",
    supervisorUserIds: [],
    rules: [],
    callCycle: { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false },
    sla: { enabled: false, firstContactMinutes: 15, autoReassignMinutes: 30, maxAutoReassigns: 2, notifySupervisorOnBreach: true },
  });

describe("distribution settings helpers", () => {
  it("computes the right weight shares for chosen people", () => {
    expect(computeWeightShares(["u_1", "u_2"], { u_1: 2, u_2: 1 })).toEqual({
      u_1: 66.7,
      u_2: 33.3,
    });
    expect(computeWeightShares(["u_1", "u_2"], {})).toEqual({ u_1: 50, u_2: 50 });
    expect(computeWeightShares(["u_1"], { u_1: 0 })).toEqual({ u_1: 100 });
    expect(computeWeightShares([], {})).toEqual({});
  });

  it("reorders rules and updates their priorities", () => {
    const rules = [
      { ...createRule(0, false), id: "r1", name: "A", priority: 0 },
      { ...createRule(1, false), id: "r2", name: "B", priority: 1 },
      { ...createRule(2, false), id: "r3", name: "C", priority: 2 },
    ];
    const movedDown = reorderRules(rules, 2, -1);
    expect(movedDown.map((rule) => rule.name)).toEqual(["A", "C", "B"]);
    expect(movedDown.map((rule) => rule.priority)).toEqual([0, 1, 2]);
    const movedUp = reorderRules(rules, 0, 1);
    expect(movedUp.map((rule) => rule.name)).toEqual(["B", "A", "C"]);
    expect(reorderRules(rules, 0, -1)).toBe(rules);
  });

  it("validates the automatic move time against the first contact alert", () => {
    const config = baseConfig();
    config.sla = { ...config.sla, firstContactMinutes: 20, autoReassignMinutes: 20 };
    expect(validateDistributionConfig(config)["sla.autoReassignMinutes"]).toContain("النقل لزميل");
    config.sla = { ...config.sla, autoReassignMinutes: 10 };
    expect(validateDistributionConfig(config)["sla.autoReassignMinutes"]).toBeTruthy();
    config.sla = { ...config.sla, autoReassignMinutes: 25 };
    expect(validateDistributionConfig(config)["sla.autoReassignMinutes"]).toBeUndefined();
    config.sla = { ...config.sla, autoReassignMinutes: 0 };
    expect(validateDistributionConfig(config)["sla.autoReassignMinutes"]).toBeUndefined();
  });

  it("validates working hours and supervisor fallback", () => {
    const config = baseConfig();
    config.workingHours = { ...config.workingHours, enabled: true, start: "", end: "" };
    config.fallbackMode = "SUPERVISOR";
    const errors = validateDistributionConfig(config);
    expect(errors["workingHours.start"]).toBeTruthy();
    expect(errors["workingHours.end"]).toBeTruthy();
    expect(errors["fallbackMode.supervisorUserIds"]).toBeTruthy();
    config.supervisorUserIds = ["u_1"];
    config.workingHours = { ...config.workingHours, start: "09:00", end: "18:00" };
    expect(validateDistributionConfig(config)).toEqual({});
  });

  it("blocks a rule without people or without conditions", () => {
    const config = baseConfig();
    const rule = {
      ...createRule(0, false),
      id: "rule_1",
      match: { ...createRule(0, false).match, branchIds: ["br_1"] },
      assigneeUserIds: [],
    };
    config.rules = [rule];
    const errors = validateDistributionConfig(config);
    expect(errors["rules.rule_1.assigneeUserIds"]).toBeTruthy();
    expect(errors["rules.rule_1.match"]).toBeUndefined();

    const noCondition = {
      ...rule,
      match: { branchIds: [], locationTypes: [], sourceChannels: [], ageMin: null, ageMax: null },
      assigneeUserIds: ["u_1"],
    };
    config.rules = [noCondition];
    expect(validateDistributionConfig(config)["rules.rule_1.match"]).toBeTruthy();

    config.rules = [{ ...noCondition, match: { ...noCondition.match, sourceChannels: ["WHATSAPP"] } }];
    expect(validateDistributionConfig(config)).toEqual({});
  });

  it("sends only changed top-level and nested fields", () => {
    const baseline = baseConfig();
    const draft = {
      ...baseline,
      enabled: true,
      sla: { ...baseline.sla, firstContactMinutes: 25 },
      workingHours: { ...baseline.workingHours, start: "10:00" },
    };
    const patch = buildChangedPatch(baseline, draft);
    expect(patch).toEqual({
      enabled: true,
      sla: { firstContactMinutes: 25 },
      workingHours: { start: "10:00" },
    });
    expect(buildChangedPatch(baseline, baseline)).toEqual({});
  });

  it("translates every eligibility reason code and the simulator codes", () => {
    for (const code of ELIGIBILITY_REASON_CODES) {
      const ar = simulationReasonText(code, false);
      const en = simulationReasonText(code, true);
      expect(ar).not.toBe(code);
      expect(en).not.toBe(code);
      expect(ar.trim().length).toBeGreaterThan(0);
      expect(en.trim().length).toBeGreaterThan(0);
    }
    for (const code of ["assigned", "no_matching_rule", "no_candidates", "selected", "eligible"]) {
      expect(simulationReasonText(code, false)).not.toBe(code);
    }
    expect(simulationReasonText("unknown_code", false)).toBe("unknown_code");
    expect(strategyLabel("RULE_BASED", false)).toContain("بقواعد");
  });
});
