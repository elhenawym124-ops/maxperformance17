// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

vi.mock("../../../services/apiClient", () => ({
  apiClient: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
    patch: (...args: any[]) => mockPatch(...args),
  },
}));

import SuperAdminPlatformEscalationsPage from "./SuperAdminPlatformEscalationsPage";

describe("SuperAdminPlatformEscalationsPage", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
    mockGet.mockResolvedValue({
      data: {
        success: true,
        data: {
          items: [
            {
              id: "esc_1",
              company_id: "comp_1",
              companyName: "متجر الاختبار",
              agent_name: "منى",
              agent_role: "ORDER_CONFIRMATION",
              category: "missing_feature",
              severity: "medium",
              title: "ربط شركة شحن إضافية",
              user_goal: "إصدار بوالص لشركة شحن جديدة",
              summary: "التاجر يطلب ربط شركة شحن جديدة غير موجودة حالياً.",
              occurrences_count: 2,
              status: "confirmed_for_devs",
              ai_triage_verdict: "real_issue_for_devs",
              ai_triage_notes: "غير متوفرة في كتالوج الشحن الحالي وتحتاج تطوير.",
              ai_matched_capabilities: ["shipping_companies_list"],
              platform_reply: "تم تأكيد الطلب وتحويله لفريق المطورين.",
            },
          ],
          summary: {
            total: 1,
            submitted: 0,
            answered: 0,
            confirmed_for_devs: 1,
            shipped: 0,
            rejected: 0,
          },
          grouped: [
            {
              dedup_key: "k1",
              title: "ربط شركة شحن إضافية",
              category: "missing_feature",
              companies_count: 1,
              total_occurrences: 2,
              latest_status: "confirmed_for_devs",
            },
          ],
        },
      },
    });
  });

  it("renders escalations list, Super Admin Triage verdict, and submits developer decision", async () => {
    mockPatch.mockResolvedValue({ data: { success: true, data: { id: "esc_1", status: "shipped" } } });

    render(<SuperAdminPlatformEscalationsPage />);

    await waitFor(() => {
      expect(screen.getAllByText("ربط شركة شحن إضافية").length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/غير متوفرة في كتالوج الشحن الحالي/)).toBeTruthy();
    expect(screen.getByText("shipping_companies_list")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /تم التطوير والإطلاق/ }));
    await waitFor(() => {
      expect(mockPatch).toHaveBeenCalledWith(
        "/super-admin/ai/platform-escalations/esc_1",
        expect.objectContaining({ status: "shipped" }),
      );
    });
  });
});
