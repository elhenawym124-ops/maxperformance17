import React from "react";
import { render, screen } from "@testing-library/react";
import { TeamSection } from "../TeamSection";
import { FollowUpSection } from "../FollowUpSection";
import { normalizeDistributionConfig, validateDistributionConfig } from "../helpers";

const base = () =>
  normalizeDistributionConfig({
    enabled: false,
    strategy: "WEIGHTED",
    assigneeUserIds: ["u_1", "u_2"],
    memberWeights: { u_1: 2, u_2: 1 },
    memberDailyQuotas: {},
    stickyOwnerDays: 60,
    fallbackMode: "UNASSIGNED_ALERT",
    supervisorUserIds: [],
    rules: [],
    workingHours: { enabled: false, timezone: "Africa/Cairo", days: [], start: "09:00", end: "18:00" },
    callCycle: { maxCallsNoAnswer: 3, intervalMinutes: 30, requireCancelReason: false },
    sla: { enabled: false, firstContactMinutes: 15, autoReassignMinutes: 30, maxAutoReassigns: 2, notifySupervisorOnBreach: true },
  });

const staff = [
  { id: "u_1", name: "سارة محمود", role: "AGENT", activeLoad: 2 },
  { id: "u_2", name: "أحمد سالم", role: "AGENT", activeLoad: 0 },
];

describe("distribution sections", () => {
  it("shows the resulting share for weighted team members", () => {
    const config = base();
    render(
      <TeamSection
        config={config}
        staff={staff}
        isEn={false}
        onChange={jest.fn()}
        errors={{}}
      />
    );

    expect(screen.getByText("66.7%")).toBeTruthy();
    expect(screen.getByText("33.3%")).toBeTruthy();
    expect(screen.getAllByText("بدون حد").length).toBeGreaterThan(0);
  });

  it("shows the automatic move validation beside the field", () => {
    const config = base();
    config.sla = { ...config.sla, enabled: true, firstContactMinutes: 30, autoReassignMinutes: 20 };
    const errors = validateDistributionConfig(config);
    render(
      <FollowUpSection config={config} isEn={false} onChange={jest.fn()} errors={errors} />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("النقل لزميل لازم يكون بعد التنبيه");
  });
});
