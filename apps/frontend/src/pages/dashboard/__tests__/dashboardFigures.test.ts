import { describe, it, expect } from "@jest/globals";
import { percentChange } from "../format";
import { resolvePeriodDates } from "../period";
import { buildCommerceKpis } from "../buildKpis";

const none = { start: "", end: "" };

describe("resolvePeriodDates", () => {
  // Tuesday 29 December 2026, half past midnight on the viewer's clock.
  const now = new Date(2026, 11, 29, 0, 30);

  it("uses the viewer's own day just after midnight", () => {
    expect(resolvePeriodDates("today", none, now)).toEqual({ startDate: "2026-12-29", endDate: "2026-12-29" });
    expect(resolvePeriodDates("yesterday", none, now)).toEqual({ startDate: "2026-12-28", endDate: "2026-12-28" });
  });

  it("counts exactly the days it names", () => {
    expect(resolvePeriodDates("7d", none, now).startDate).toBe("2026-12-23");
    expect(resolvePeriodDates("30d", none, now).startDate).toBe("2026-11-30");
    expect(resolvePeriodDates("thisWeek", none, now).startDate).toBe("2026-12-26");
    expect(resolvePeriodDates("thisMonth", none, now).startDate).toBe("2026-12-01");
  });
});

describe("percentChange", () => {
  it("says nothing when there is no earlier figure to compare with", () => {
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(5, undefined)).toBeNull();
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(0, 100)).toBe(-100);
  });
});

describe("buildCommerceKpis", () => {
  const t = (key: string) => key;
  const base = { company: { id: "c", name: "C", currency: "EGP" }, orderHealth: { trackedOrders: 4 } };

  it("hides profit when no product has a cost instead of showing sales as profit", () => {
    const ids = buildCommerceKpis({ ...base, financials: { totalRevenue: 100, grossProfit: null, aov: 25 } }, t).map((k) => k.id);
    expect(ids).toContain("sales");
    expect(ids).not.toContain("profit");
  });

  it("shows no money at all when the server left it out", () => {
    const ids = buildCommerceKpis(base, t).map((k) => k.id);
    expect(ids).toEqual(["orders", "confirmed", "customers"]);
  });
});
