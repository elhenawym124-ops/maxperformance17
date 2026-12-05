// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import PartnerPortalPage from "../PartnerPortalPage";
import { apiClient } from "../../../services/apiClient";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (_k: string, fallback?: string) => fallback || _k }),
}));

vi.mock("../../../services/apiClient", () => ({
  apiClient: { get: vi.fn() },
}));

vi.mock("../PartnerAgentsTab", () => ({
  default: () => <div data-testid="partner-agents-tab" />,
}));
vi.mock("../PartnerEarningsTab", () => ({
  default: () => <div data-testid="partner-earnings-tab" />,
}));
vi.mock("../PartnerProfileTab", () => ({
  default: () => <div data-testid="partner-profile-tab" />,
}));
vi.mock("../PartnerJoinRequest", () => ({
  default: () => <div data-testid="partner-join-request" />,
}));
vi.mock("../../settings/developer/ApiKeysTab", () => ({ default: () => null }));
vi.mock("../../settings/developer/ApiDocsTab", () => ({ default: () => null }));
vi.mock("../../settings/developer/McpTab", () => ({ default: () => null }));

const mockMe = (payload: unknown) =>
  vi.mocked(apiClient.get).mockResolvedValueOnce({ data: payload } as never);

describe("PartnerPortalPage — membership gate", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  test("a company with no partner record sees the join request only", async () => {
    mockMe({ partner: null, isPartner: false });
    render(<PartnerPortalPage />);
    await waitFor(() => expect(screen.getByTestId("partner-join-request")).toBeInTheDocument());
    expect(screen.queryByTestId("partner-agents-tab")).not.toBeInTheDocument();
  });

  test("a pending partner sees the review notice, not the builder", async () => {
    mockMe({
      partner: { companyId: "c1", contactName: "Dev", companyName: "Acme", status: "PENDING", revenueSharePct: 20 },
      isPartner: false,
    });
    render(<PartnerPortalPage />);
    await waitFor(() => expect(screen.getByText("طلبك قيد المراجعة")).toBeInTheDocument());
    expect(screen.queryByTestId("partner-agents-tab")).not.toBeInTheDocument();
  });

  test("an approved partner gets the four-tab workspace", async () => {
    mockMe({
      partner: { companyId: "c1", contactName: "Dev", companyName: "Acme", status: "ACTIVE", revenueSharePct: 20 },
      isPartner: true,
      earnings: { revenueSharePct: 20, activeAgents: 0, activeMerchants: 0, monthlyEarnings: 0, lifetimeEarnings: 0, rows: [] },
    });
    render(<PartnerPortalPage />);
    await waitFor(() => expect(screen.getByTestId("partner-agents-tab")).toBeInTheDocument());
    for (const label of ["إيجنتاتي", "المفاتيح والمستندات", "الأرباح", "الملف"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(screen.queryByTestId("partner-join-request")).not.toBeInTheDocument();
  });
});
