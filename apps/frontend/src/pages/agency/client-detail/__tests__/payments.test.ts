import { AgencyPayment } from "../../dashboard/types";
import { coveragePercent, isAdFunding, summarizePayments } from "../payments";

const payment = (amount: number, method: string, kind: string): AgencyPayment => ({
  id: `${kind}-${method}-${amount}`,
  month: "2026-12",
  amount,
  method,
  kind,
});

describe("summarizePayments", () => {
  it("يفصل تمويل الإعلانات عن الدفعات اللي تخص الفاتورة", () => {
    const summary = summarizePayments([
      payment(10_000, "CASH", "ADVANCE"),
      payment(5_000, "WALLET", "INVOICE"),
      payment(6_000, "CASH", "AD_FUNDING"),
    ]);

    expect(summary.total).toBe(21_000);
    expect(summary.fees).toBe(15_000);
    expect(summary.adFunding).toBe(6_000);
    expect(summary.adFundingCount).toBe(1);
  });

  it("يجمّع طرق الدفع من غير ما يحسب تمويل الإعلانات", () => {
    const summary = summarizePayments([
      payment(40_100, "CASH", "ADVANCE"),
      payment(84_500, "WALLET", "ADVANCE"),
      payment(6_000, "CASH", "AD_FUNDING"),
      payment(500, "BANK", "INVOICE"),
    ]);

    expect(summary.cash).toBe(40_100);
    expect(summary.wallet).toBe(84_500);
    expect(summary.fees).toBe(125_100);
  });

  it("يتعامل مع مبلغ نصي أو فارغ من غير ما يكسر المجموع", () => {
    const summary = summarizePayments([
      { ...payment(0, "CASH", "INVOICE"), amount: Number("abc") },
      payment(1_000, "CASH", "INVOICE"),
    ]);

    expect(summary.total).toBe(1_000);
  });

  it("يرجّع أصفار لقائمة فاضية", () => {
    expect(summarizePayments([])).toEqual({
      total: 0,
      fees: 0,
      adFunding: 0,
      adFundingCount: 0,
      cash: 0,
      wallet: 0,
    });
  });

  it("isAdFunding يميّز نوع الدفعة", () => {
    expect(isAdFunding(payment(1, "CASH", "AD_FUNDING"))).toBe(true);
    expect(isAdFunding(payment(1, "CASH", "ADVANCE"))).toBe(false);
  });
});

describe("coveragePercent", () => {
  it("مش مثبتة عند 100% لما المدفوع يزيد عن الفاتورة", () => {
    expect(coveragePercent(118_600, 79_740)).toBe(149);
  });

  it("صفر لما مفيش فاتورة", () => {
    expect(coveragePercent(500, 0)).toBe(0);
  });

  it("تقريب لأقرب نسبة", () => {
    expect(coveragePercent(1, 3)).toBe(33);
  });
});
