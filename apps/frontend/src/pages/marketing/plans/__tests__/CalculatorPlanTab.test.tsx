/**
 * ربط تاب «الخطة والتقرير» جوه شاشة الحاسبة — اختبار ربط وليس حساب.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import ProjectBreakEvenCalculator from "../../ProjectBreakEvenCalculator";

const listPlansMock = vi.fn();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "rtl", language: "ar" },
  }),
}));

vi.mock("@/services/marketingPlanService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/marketingPlanService")>();
  return { ...actual, listPlans: (...args: unknown[]) => listPlansMock(...args) };
});

vi.mock("@/services/analyticsService", () => ({
  default: {
    getProfitAnalytics: vi.fn(async () => ({ success: true, data: { summary: {} } })),
    getDeliveryRateAnalytics: vi.fn(async () => ({ success: true, data: { summary: {} } })),
  },
}));

beforeEach(() => {
  listPlansMock.mockReset();
  listPlansMock.mockResolvedValue([]);
});

describe("ProjectBreakEvenCalculator — plan tab", () => {
  it("بيبدّل بين الحاسبة والخطة والرجوع", async () => {
    render(<ProjectBreakEvenCalculator />);

    expect(screen.getByText("الحاسبة")).toBeTruthy();
    fireEvent.click(screen.getByText("الخطة والتقرير"));

    await waitFor(() => expect(screen.getByText("احفظ الوضع الحالي كخطة")).toBeTruthy());
    expect(listPlansMock).toHaveBeenCalledWith({ calculatorKey: "break-even", limit: 60 });

    fireEvent.click(screen.getByText("الحاسبة"));
    await waitFor(() => expect(screen.queryByText("احفظ الوضع الحالي كخطة")).toBeNull());
  });
});
