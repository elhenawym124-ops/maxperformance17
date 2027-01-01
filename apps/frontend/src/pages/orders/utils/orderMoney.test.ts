import { formatOrderMoney, formatOrdersCount } from "./orderMoney";

describe("orderMoney", () => {
  it("writes amounts with the digits used beside them", () => {
    expect(formatOrderMoney(12450.5)).toBe("12,450.5 ج.م");
    expect(formatOrderMoney(0)).toBe("0 ج.م");
    expect(formatOrderMoney(599, "EGP", "en")).toBe("599 EGP");
    expect(formatOrderMoney(null)).toBe("-");
  });
  it("counts orders the way Arabic does", () => {
    expect([1, 2, 3, 10, 11, 103].map(formatOrdersCount)).toEqual(["طلب واحد", "طلبان", "3 طلبات", "10 طلبات", "11 طلبًا", "103 طلبات"]);
  });
});
