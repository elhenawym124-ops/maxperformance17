import { getAccountMoneyLine } from "../facebookAdsHelpers";

describe("getAccountMoneyLine", () => {
  it("shows a card account's bill as owed, not as money left", () => {
    expect(getAccountMoneyLine({ isPrepaid: false, balance: 340, prepaidLeft: null })).toEqual({
      label: "المستحق لـ Meta",
      value: "340.00 ج.م",
    });
    expect(getAccountMoneyLine({ isPrepaid: null, balance: 0 }, "USD", true)).toEqual({
      label: "Owed to Meta",
      value: "0.00 USD",
    });
  });

  it("shows what is left on a prepaid account", () => {
    expect(getAccountMoneyLine({ isPrepaid: true, balance: 0, prepaidLeft: 2266.75 })).toEqual({
      label: "الرصيد المتبقي",
      value: "2,266.75 ج.م",
    });
  });

  it("says so when a prepaid balance cannot be read, instead of showing the bill", () => {
    expect(getAccountMoneyLine({ isPrepaid: true, balance: 340, prepaidLeft: null })?.value).toBe(
      "غير مقروء",
    );
  });

  it("shows nothing when Meta sent no amount", () => {
    expect(getAccountMoneyLine(null)).toBeNull();
    expect(getAccountMoneyLine({ isPrepaid: null, balance: null })).toBeNull();
  });
});
