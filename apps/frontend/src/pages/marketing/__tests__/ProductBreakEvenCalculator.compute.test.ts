import { compute, type Inputs } from "../ProductBreakEvenCalculator";

// Pulls in the API client, which jest cannot load.
jest.mock("../plans/CalculatorPlansPanel", () => ({ __esModule: true, default: () => null }));

const base: Inputs = {
  aov: 900,
  confirmationRate: 85,
  deliveryRate: 75,
  cogs: 350,
  packingFees: 25,
  shippingFees: 80,
  rtoFees: 60,
  piecesPerOrder: 1,
};

describe("ProductBreakEvenCalculator compute", () => {
  it("spending the break-even CAC on every placed order leaves zero profit", () => {
    const r = compute(base);
    expect(r.delivered).toBeCloseTo(63.75);
    expect(r.rto).toBeCloseTo(21.25);
    expect(r.operatingProfit - r.bevCAC * 100).toBeCloseTo(0);
    expect(r.bevCAC).toBeCloseTo(265.625);
  });

  it("break-even ROAS is on placed orders, as Ads Manager reports it", () => {
    const r = compute(base);
    const spend = r.bevCAC * 100;
    expect(r.bevROAS).toBeCloseTo((100 * base.aov) / spend);
    expect(r.bevROAS).toBeCloseTo(3.388, 3);
    expect(r.collectedROAS).toBeCloseTo(2.16, 2);
    expect(r.targetROAS).toBeCloseTo(r.bevROAS / 0.8);
  });

  it("both ROAS figures match when every order is confirmed and delivered", () => {
    const r = compute({ ...base, confirmationRate: 100, deliveryRate: 100 });
    expect(r.bevROAS).toBeCloseTo(r.collectedROAS);
  });

  it("a losing product has no break-even ROAS", () => {
    const r = compute({ ...base, aov: 300 });
    expect(r.operatingProfit).toBeLessThan(0);
    expect(r.bevROAS).toBe(0);
    expect(r.targetROAS).toBe(0);
  });
});
