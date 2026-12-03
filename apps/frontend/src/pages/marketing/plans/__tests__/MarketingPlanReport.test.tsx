/**
 * تقرير خطة مقابل فعلي — اختبار سلوكي (fixtures، بدون API حقيقي)
 *
 * بيغطي: حساب التطابق/الوصول، عرض المؤثرات، وتحويل الخطة لأهداف + حفظها.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import MarketingPlanReport from "../MarketingPlanReport";
import { buildPlanLevers, buildPlanTargets } from "../planProfiles";
import { matchScore, attainment } from "../planMath";
import type { MarketingPlan } from "@/services/marketingPlanService";

const updatePlanMock = vi.fn();

vi.mock("@/services/marketingPlanService", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/marketingPlanService")>();
  return { ...actual, updatePlan: (...args: unknown[]) => updatePlanMock(...args) };
});

vi.mock("@/services/analyticsService", () => ({
  default: {
    getProfitAnalytics: vi.fn(async () => ({
      success: true,
      data: { summary: { totalRevenue: 640000, totalCOGS: 260000, totalOrders: 800 } },
    })),
    getDeliveryRateAnalytics: vi.fn(async () => ({
      success: true,
      data: { summary: { totalOrders: 900, returnedOrders: 72, deliveryRate: "55" } },
    })),
  },
}));

const plan: MarketingPlan = {
  id: "plan-1",
  calculatorKey: "break-even",
  name: "خطة نوفمبر",
  currency: "EGP",
  fxRate: 1,
  periodStart: "2026-11-01",
  periodEnd: "2026-11-30",
  inputs: {
    fixedCosts: 120000,
    aov: 900,
    piecesPerOrder: 1,
    cogs: 350,
    packingFees: 25,
    shippingFees: 80,
    rtoFees: 60,
    cpp: 200,
    confirmationRate: 80,
    deliveryRate: 75,
    ordersPerDay: 50,
  },
  results: { effectiveDr: 60, deliveredPerDay: 30, breakEvenOrders: 1150, contributionPerOrder: 104 },
  targets: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};

const actuals = {
  deliveredOrders: 800,
  revenue: 640000,
  cogs: 260000,
  aov: 800,
  cogsPerOrder: 325,
  deliveryRate: 55,
  returnRate: 8,
  ordersPerDay: 26.7,
  daysElapsed: 30,
  daysInPeriod: 30,
};

beforeEach(() => {
  updatePlanMock.mockReset();
  updatePlanMock.mockImplementation(async (_id: string, payload: { targets: unknown }) => ({
    ...plan,
    targets: payload.targets,
  }));
});

describe("plan math", () => {
  it("بيحسب المؤثرات من مدخلات الخطة ومقاييس الفعلي", () => {
    const levers = buildPlanLevers(plan, actuals);
    expect(levers.map((lever) => lever.key)).toEqual([
      "aov",
      "ordersPerDay",
      "delivery",
      "rto",
      "cogs",
    ]);
    expect(levers[0].planned).toBe(900);
    expect(levers[0].actual).toBe(800);
    expect(levers[3].planned).toBe(40);
    expect(levers[3].actual).toBe(45);
  });

  it("بيشيل أي مؤثر الخطة مش بتنتجه (حاسبة بدون ordersPerDay)", () => {
    const partial = { ...plan, calculatorKey: "pricing-strategy", inputs: { cogs: 350 } };
    const levers = buildPlanLevers(partial, actuals);
    expect(levers.map((lever) => lever.key)).toEqual(["cogs"]);
  });

  it("التطابق بينخفض مع الانحراف والعكس", () => {
    const perfect = buildPlanLevers(plan, { ...actuals, aov: 900, deliveryRate: 60, cogsPerOrder: 375, ordersPerDay: 30 });
    expect(matchScore(perfect)).toBeCloseTo(100, 5);
    expect(matchScore(buildPlanLevers(plan, actuals))).toBeLessThan(95);
  });

  it("الوصول بيقلب الاتجاه للمؤشرات اللي أقل أفضل", () => {
    expect(attainment({ key: "aov", label: "a", target: 900, actual: 800, unit: "currency", direction: "higher" })).toBeCloseTo(88.9, 1);
    expect(attainment({ key: "returnRate", label: "r", target: 5, actual: 10, unit: "percent", direction: "lower" })).toBeCloseTo(50, 1);
  });

  it("صفر طلبات = مفيش إنجاز (مش 100% للمؤشرات الأقل أفضل)", () => {
    expect(attainment({ key: "returnRate", label: "r", target: 5, actual: 0, unit: "percent", direction: "lower" })).toBe(0);
    expect(attainment({ key: "aov", label: "a", target: 900, actual: 0, unit: "currency", direction: "higher" })).toBe(0);
    expect(matchScore(buildPlanLevers(plan, actuals), false)).toBe(0);
  });

  it("أهداف المرتجعات تظهر فقط لو الخطة فيها refundRate أو هدف صريح", () => {
    expect(buildPlanTargets(plan, actuals).some((row) => row.key === "returnRate")).toBe(false);
    const refundPlan = { ...plan, calculatorKey: "refund-rate", inputs: { refundRate: 5 } };
    const rows = buildPlanTargets(refundPlan, actuals);
    const row = rows.find((item) => item.key === "returnRate");
    expect(row?.target).toBe(5);
    expect(row?.direction).toBe("lower");
  });
});

describe("MarketingPlanReport", () => {
  it("بيعرض التطابق والوصول والمؤثرات من بيانات الفعلي", async () => {
    render(<MarketingPlanReport plan={plan} />);

    await waitFor(() => expect(screen.getByText("800")).toBeTruthy());
    expect(screen.getByText("تطابق الخطة")).toBeTruthy();
    expect(screen.getByText("نسبة عدم التسليم (RTO)")).toBeTruthy();
    expect(screen.getAllByText(/مُسلّمة/).length).toBeGreaterThan(0);
  });

  it("من غير طلبات مُسلّمة بيعرض — بدل أرقام مضلِّلة", async () => {
    const analytics = (await import("@/services/analyticsService")).default;
    (analytics.getProfitAnalytics as unknown as { mockResolvedValueOnce: (v: unknown) => void }).mockResolvedValueOnce({
      success: true,
      data: { summary: { totalRevenue: 0, totalCOGS: 0, totalOrders: 0 } },
    });
    (analytics.getDeliveryRateAnalytics as unknown as { mockResolvedValueOnce: (v: unknown) => void }).mockResolvedValueOnce({
      success: true,
      data: { summary: { totalOrders: 0, returnedOrders: 0, deliveryRate: "0" } },
    });

    render(<MarketingPlanReport plan={plan} />);
    await waitFor(() =>
      expect(screen.getAllByText("مفيش طلبات مُسلّمة في الفترة").length).toBeGreaterThan(0),
    );
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("بيحوّل الخطة لأهداف ويحفظها على السيرفر", async () => {
    render(<MarketingPlanReport plan={plan} />);
    await waitFor(() => expect(screen.getByText("الأهداف والوصول")).toBeTruthy());

    fireEvent.click(screen.getByText("تعديل"));
    const aovInput = document.querySelector('input[inputmode="decimal"]') as HTMLInputElement;
    expect(aovInput).toBeTruthy();

    fireEvent.change(aovInput, { target: { value: "950" } });
    fireEvent.click(screen.getByText("حفظ الأهداف"));

    await waitFor(() => expect(updatePlanMock).toHaveBeenCalledTimes(1));
    const [, payload] = updatePlanMock.mock.calls[0];
    expect(payload.targets.aov).toBe(950);
  });
});
