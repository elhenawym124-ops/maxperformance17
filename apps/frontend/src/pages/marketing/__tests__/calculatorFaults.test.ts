import { computeDetailedDiscount, DISCOUNT_DEFAULTS } from "../marketingMath";
import { compute as computePricing, TIER_PRESETS } from "../PricingStrategyCalculator";
import { computeProfitability, PRESETS } from "../ProfitabilityEngine";

jest.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k, i18n: { dir: () => "rtl" } }) }));
jest.mock("../plans/CalculatorPlansPanel", () => ({ __esModule: true, default: () => null }));
jest.mock("../plans/CalculatorPlanSwitch", () => ({ __esModule: true, default: () => null }));

describe("profitability purchase cost limits", () => {
  it.each(Object.values(PRESETS))("breaks even at netBreakEvenCPP and profits at safeCAC", (preset) => {
    const { netBreakEvenCPP, safeCAC } = computeProfitability(preset);
    expect(computeProfitability({ ...preset, cpp: netBreakEvenCPP }).netProfit).toBeCloseTo(0);
    expect(computeProfitability({ ...preset, cpp: safeCAC }).netProfit).toBeGreaterThan(0);
  });

  it("does not move when only the ad cost changes", () => {
    const at = (cpp: number) => computeProfitability({ ...PRESETS.Balanced, cpp }).safeCAC;
    expect(at(50)).toBeCloseTo(at(400));
    expect(at(200)).toBeCloseTo(105.36);
  });

  it("is zero, not negative, when the fixed costs alone eat the revenue", () => {
    expect(computeProfitability({ ...PRESETS.Balanced, fixedCosts: 900000 }).safeCAC).toBe(0);
  });
});

describe("discount impact order costs", () => {
  it("buy one get one ships and advertises one order", () => {
    const r = computeDetailedDiscount(DISCOUNT_DEFAULTS, "bogo");
    expect(r.profitPerUnitBefore).toBe(280);
    expect(r.profitPerUnitAfter).toBe(-20);
    expect(r.totalProfitBefore).toBe(280 * 150);
    expect(r.totalProfitBefore).toBe(computeDetailedDiscount(DISCOUNT_DEFAULTS, "product").totalProfitBefore);
  });

  it("an order of several items carries one ad cost", () => {
    const r = computeDetailedDiscount(DISCOUNT_DEFAULTS, "order");
    expect(r.totalCostPerUnit).toBe(250 * 2 + 70 + 150);
  });
});

describe("pricing margin", () => {
  it.each(Object.values(TIER_PRESETS))("the profit is the wanted share of the selling price", (preset) => {
    const r = computePricing(preset);
    expect((r.profitPerUnit / r.recommendedPrice) * 100).toBeCloseTo(preset.desiredMarginPct);
  });

  it("has no price when the commission and the margin take all of it", () => {
    const r = computePricing({ ...TIER_PRESETS.mid, commissionPct: 30, desiredMarginPct: 70 });
    expect(r.recommendedPrice).toBeNaN();
    expect(r.isCompetitive).toBe(false);
  });
});

describe("pricing at a fixed selling price", () => {
  it.each(Object.values(TIER_PRESETS))("a cost saving becomes profit in full", (preset) => {
    const base = computePricing(preset);
    const cut = computePricing({ ...preset, cogs: preset.cogs * 0.9 }, base.recommendedPrice);
    expect(cut.recommendedPrice).toBe(base.recommendedPrice);
    expect(cut.profitPerUnit - base.profitPerUnit).toBeCloseTo(preset.cogs * 0.1);
    expect(cut.breakEvenPrice).toBeLessThan(base.breakEvenPrice);
  });
});
