import { act, renderHook, waitFor } from "@testing-library/react";
import { useDistributionSettings } from "../useDistributionSettings";
import { fetchDistributionSettings, saveDistributionSettings } from "../api";
import { createRule, normalizeDistributionConfig } from "../helpers";

jest.mock("../api", () => ({
  fetchDistributionSettings: jest.fn(),
  saveDistributionSettings: jest.fn(),
  simulateDistribution: jest.fn(),
  checkDistributionManageAccess: jest.fn(),
  apiErrorMessage: (error: any, fallback: string) => error?.message || fallback,
}));

const rawConfig = (overrides: Record<string, unknown> = {}) => ({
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
  ...overrides,
});

const response = (config = rawConfig()) => ({
  config,
  staff: [],
  strategies: ["ROUND_ROBIN"],
  unassignedCount: 0,
});

describe("useDistributionSettings", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (fetchDistributionSettings as jest.Mock).mockResolvedValue(response());
  });

  it("sends only the changed field when saving", async () => {
    (saveDistributionSettings as jest.Mock).mockImplementation(async (patch) => ({
      ...rawConfig(),
      ...patch,
    }));
    const { result } = renderHook(() => useDistributionSettings(false));
    await waitFor(() => expect(result.current.draft).not.toBeNull());

    act(() => {
      result.current.update({ enabled: true });
    });
    expect(result.current.isDirty).toBe(true);
    await act(async () => {
      await result.current.save();
    });

    expect(saveDistributionSettings).toHaveBeenCalledWith({ enabled: true });
  });

  it("sends changed nested fields only", async () => {
    const config = rawConfig();
    (saveDistributionSettings as jest.Mock).mockResolvedValue(
      rawConfig({ sla: { ...config.sla, firstContactMinutes: 20 } })
    );
    const { result } = renderHook(() => useDistributionSettings(false));
    await waitFor(() => expect(result.current.draft).not.toBeNull());

    act(() => {
      result.current.update({
        sla: { ...result.current.draft!.sla, firstContactMinutes: 20 },
      });
    });
    await act(async () => {
      await result.current.save();
    });

    expect(saveDistributionSettings).toHaveBeenCalledWith({ sla: { firstContactMinutes: 20 } });
  });

  it("replaces the form with the server's answer after saving", async () => {
    (saveDistributionSettings as jest.Mock).mockResolvedValue(
      rawConfig({ maxOpenLeads: 12, stickyOwnerDays: 7, strategy: "LEAST_LOAD" })
    );
    const { result } = renderHook(() => useDistributionSettings(false));
    await waitFor(() => expect(result.current.draft).not.toBeNull());

    act(() => {
      result.current.update({ maxOpenLeads: 999, stickyOwnerDays: 5, strategy: "LEAST_LOAD" });
    });
    expect(result.current.isDirty).toBe(true);
    await act(async () => {
      await result.current.save();
    });

    expect(result.current.draft?.maxOpenLeads).toBe(12);
    expect(result.current.draft?.stickyOwnerDays).toBe(7);
    expect(result.current.draft?.strategy).toBe("LEAST_LOAD");
    expect(result.current.isDirty).toBe(false);
    expect(result.current.data?.config.maxOpenLeads).toBe(12);
  });

  it("does not save a rule without people", async () => {
    const { result } = renderHook(() => useDistributionSettings(false));
    await waitFor(() => expect(result.current.draft).not.toBeNull());

    const invalidRule = {
      ...createRule(0, false),
      id: "rule_1",
      match: { ...createRule(0, false).match, branchIds: ["br_1"] },
      assigneeUserIds: [],
    };
    act(() => {
      result.current.update({ rules: [invalidRule] });
    });
    expect(result.current.errors["rules.rule_1.assigneeUserIds"]).toBeTruthy();

    let saved = true;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(false);
    expect(saveDistributionSettings).not.toHaveBeenCalled();
  });

  it("rejects an automatic move time not later than first contact", async () => {
    const config = normalizeDistributionConfig(rawConfig());
    const { result } = renderHook(() => useDistributionSettings(false));
    await waitFor(() => expect(result.current.draft).not.toBeNull());

    act(() => {
      result.current.update({
        sla: { ...config.sla, firstContactMinutes: 30, autoReassignMinutes: 30 },
      });
    });
    expect(result.current.errors["sla.autoReassignMinutes"]).toBeTruthy();
    let saved = true;
    await act(async () => {
      saved = await result.current.save();
    });
    expect(saved).toBe(false);
    expect(saveDistributionSettings).not.toHaveBeenCalled();
  });
});
