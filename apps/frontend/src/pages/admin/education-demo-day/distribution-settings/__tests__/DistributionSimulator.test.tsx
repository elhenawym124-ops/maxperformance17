import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DistributionSimulator } from "../DistributionSimulator";
import { simulateDistribution } from "../api";
import { ELIGIBILITY_REASON_CODES, simulationReasonText } from "../labels";

jest.mock("../api", () => ({
  simulateDistribution: jest.fn(),
  apiErrorMessage: (error: any, fallback: string) => error?.message || fallback,
}));

describe("DistributionSimulator", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("translates every eligibility reason code in the result list", async () => {
    (simulateDistribution as jest.Mock).mockResolvedValue({
      assigned: true,
      assignedToId: "u_0",
      assignedToName: "سارة",
      winner: { id: "u_0", name: "سارة", role: "AGENT", activeLoad: 0 },
      strategy: "ROUND_ROBIN",
      ruleName: "قاعدة واتساب",
      fallback: null,
      reason: "assigned",
      staff: [
        { id: "u_0", name: "سارة", selected: true, eligible: true },
        ...ELIGIBILITY_REASON_CODES.map((code, index) => ({
          id: `u_${index + 1}`,
          name: `موظف ${index + 1}`,
          selected: false,
          eligible: false,
          excludedReason: code,
          reason: code,
        })),
      ],
    });

    render(<DistributionSimulator isEn={false} branches={[]} hasUnsavedChanges />);
    fireEvent.click(screen.getByRole("button", { name: /جرّب التوزيع/ }));

    await waitFor(() => expect(simulateDistribution).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("قاعدة واتساب", { exact: false })).toBeTruthy();
    expect(screen.getByText(/التغييرات غير المحفوظة مش مستخدمة/)).toBeTruthy();
    for (const code of ELIGIBILITY_REASON_CODES) {
      expect(screen.getAllByText(simulationReasonText(code, false)).length).toBeGreaterThan(0);
    }
  });
});
