import { getAccountMoneyLine, getAlertCheckProblem, getAlertLogAmount } from "../facebookAdsHelpers";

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

describe("getAlertCheckProblem", () => {
  it("explains a check that had no amount", () => {
    expect(getAlertCheckProblem("NOTHING_LEFT_TO_MEASURE")).toContain("لا يوجد متبقٍ");
    expect(getAlertCheckProblem("NO_SPEND_CAP")).toBe("لا يوجد حد إنفاق على الحساب");
    expect(getAlertCheckProblem("MONEY_LEFT_UNREADABLE")).toBe("تعذرت قراءة المبلغ من Meta");
    expect(getAlertCheckProblem("NO_ACCESS_TOKEN", true)).toBe("Could not read the amount from Meta");
  });

  it("stays quiet when the check read an amount or never ran", () => {
    expect(getAlertCheckProblem("٧٥٫٥ EGP")).toBeNull();
    expect(getAlertCheckProblem(null)).toBeNull();
  });
});

describe("getAlertLogAmount", () => {
  const log = { metric: "ACCOUNT_BALANCE", observedValue: 75.5, currency: "EGP" };

  it("shows the money left the alert was about", () => {
    expect(getAlertLogAmount({ ...log, metadata: { observation: { billDue: 340 } } })).toBe("75.50 ج.م");
    expect(getAlertLogAmount({ ...log, observedValue: 0, metadata: { observation: { billDue: null } } })).toBe("0.00 ج.م");
    expect(getAlertLogAmount({ ...log, metric: "CAMPAIGN_BUDGET_REMAINING", metadata: {} })).toBe("75.50 ج.م");
  });

  it("hides the bill that older account alerts saved as money left", () => {
    expect(getAlertLogAmount({ ...log, metadata: { observation: { balance: 75.5 } } })).toBeNull();
    expect(getAlertLogAmount({ ...log, metric: "SPEND_CAP_REMAINING", observedValue: -9200, metadata: {} })).toBeNull();
  });

  it("shows nothing when the alert had no amount", () => {
    expect(getAlertLogAmount({ ...log, observedValue: null, metadata: { observation: { billDue: 340 } } })).toBeNull();
  });
});
