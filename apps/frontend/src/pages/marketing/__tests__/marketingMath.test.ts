import { AD_BUDGET_PRESETS, computeAdBudget, mktMoney } from "../marketingMath";

describe("mktMoney", () => {
  it("shows the typed amount in the selected currency without converting it", () => {
    expect(mktMoney(900, "EGP")).toBe("900 ج.م");
    expect(mktMoney(900, "SAR")).toBe("900 ر.س");
    expect(mktMoney(900, "USD")).toBe("900 $");
  });

  it("keeps decimals on small amounts only", () => {
    expect(mktMoney(3.456, "USD")).toBe("3.46 $");
    expect(mktMoney(1234.56, "USD")).toBe("1,235 $");
  });
});

describe("computeAdBudget", () => {
  it.each(["aov", "targetRoas", "convRate"] as const)("stays finite when %s is empty", (field) => {
    const r = computeAdBudget({ ...AD_BUDGET_PRESETS.growth, [field]: 0 });
    Object.values(r).forEach((v) => expect(Number.isFinite(v)).toBe(true));
  });
});
