/**
 * لوحة الخطط داخل الحاسبة — اختبار سلوكي لمسار الحفظ والقائمة.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import CalculatorPlansPanel from "../CalculatorPlansPanel";
import type { MarketingPlan } from "@/services/marketingPlanService";

const listPlansMock = vi.fn();
const createPlanMock = vi.fn();
const deletePlanMock = vi.fn();

vi.mock("@/services/marketingPlanService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/marketingPlanService")>();
  return {
    ...actual,
    listPlans: (...args: unknown[]) => listPlansMock(...args),
    createPlan: (...args: unknown[]) => createPlanMock(...args),
    deletePlan: (...args: unknown[]) => deletePlanMock(...args),
  };
});

vi.mock("@/services/analyticsService", () => ({
  default: {
    getProfitAnalytics: vi.fn(async () => ({ success: true, data: { summary: {} } })),
    getDeliveryRateAnalytics: vi.fn(async () => ({ success: true, data: { summary: {} } })),
  },
}));

const savedPlan: MarketingPlan = {
  id: "p1",
  calculatorKey: "break-even",
  name: "خطة أكتوبر",
  currency: "EGP",
  fxRate: 1,
  periodStart: "2026-10-01",
  periodEnd: "2026-10-31",
  inputs: { aov: 900 },
  results: {},
  targets: null,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

const draft = {
  inputs: { aov: 900, cogs: 350 },
  results: { breakEvenOrders: 1150 },
  currency: "EGP",
  fxRate: 1,
  suggestedTargets: { aov: 900 },
};

beforeEach(() => {
  listPlansMock.mockReset();
  createPlanMock.mockReset();
  deletePlanMock.mockReset();
  listPlansMock.mockResolvedValue([]);
  createPlanMock.mockResolvedValue(savedPlan);
});

describe("CalculatorPlansPanel", () => {
  it("بيعرض حالة الفراغ وتفاصيل الحفظ", async () => {
    render(<CalculatorPlansPanel calculatorKey="break-even" draft={draft} />);
    await waitFor(() => expect(screen.getByText(/مفيش خطط محفوظة/)).toBeTruthy());
    expect(screen.getByText("احفظ الوضع الحالي كخطة")).toBeTruthy();
    expect(listPlansMock).toHaveBeenCalledWith({ calculatorKey: "break-even", limit: 60 });
  });

  it("بيرفض الحفظ بدون اسم", async () => {
    render(<CalculatorPlansPanel calculatorKey="break-even" draft={draft} />);
    await waitFor(() => expect(screen.getByText(/مفيش خطط محفوظة/)).toBeTruthy());
    fireEvent.click(screen.getByText("حفظ الخطة"));
    await waitFor(() => expect(screen.getByText("اكتب اسم للخطة الأول")).toBeTruthy());
    expect(createPlanMock).not.toHaveBeenCalled();
  });

  it("بيحفظ الخطة بالمدخلات والنتائج والعملة", async () => {
    render(<CalculatorPlansPanel calculatorKey="break-even" draft={draft} />);
    await waitFor(() => expect(screen.getByText(/مفيش خطط محفوظة/)).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText("مثال: خطة ديسمبر"), {
      target: { value: "خطة ديسمبر" },
    });
    fireEvent.click(screen.getByText("حفظ الخطة"));

    await waitFor(() => expect(createPlanMock).toHaveBeenCalledTimes(1));
    const payload = createPlanMock.mock.calls[0][0];
    expect(payload.calculatorKey).toBe("break-even");
    expect(payload.name).toBe("خطة ديسمبر");
    expect(payload.currency).toBe("EGP");
    expect(payload.inputs.aov).toBe(900);
    expect(payload.targets.aov).toBe(900);
    expect(payload.periodStart).toMatch(/^\d{4}-\d{2}-01$/);
  });

  it("بيعرض الخطط المحفوظة وبيحذفها", async () => {
    listPlansMock.mockResolvedValue([savedPlan]);
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);

    render(<CalculatorPlansPanel calculatorKey="break-even" draft={draft} />);
    await waitFor(() => expect(screen.getByText("خطة أكتوبر")).toBeTruthy());

    fireEvent.click(screen.getByLabelText("حذف الخطة"));
    await waitFor(() => expect(deletePlanMock).toHaveBeenCalledWith("p1"));
    confirmSpy.mockRestore();
  });
});
