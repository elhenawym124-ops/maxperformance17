import { AgencyPayment } from "../dashboard/types";

/** تمويل الإعلانات أمانة عند الوكالة — مش سداد فاتورة، فما بيدخلش في المحصّل. */
export const isAdFunding = (payment: AgencyPayment) => payment.kind === "AD_FUNDING";

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  CASH: "نقدي",
  BANK: "تحويل بنكي",
  WALLET: "محفظة",
  OTHER: "أخرى",
};

export interface PaymentSummary {
  /** كل دفعات الشهر اللي بتظهر في القائمة */
  total: number;
  /** الدفعات اللي تخص الفاتورة والمقدمات (بدون تمويل الإعلانات) */
  fees: number;
  adFunding: number;
  adFundingCount: number;
  /** من دفعات الفاتورة والمقدمات: نقدي */
  cash: number;
  /** من دفعات الفاتورة والمقدمات: محفظة */
  wallet: number;
}

export function summarizePayments(payments: AgencyPayment[]): PaymentSummary {
  const summary: PaymentSummary = {
    total: 0,
    fees: 0,
    adFunding: 0,
    adFundingCount: 0,
    cash: 0,
    wallet: 0,
  };
  for (const payment of payments) {
    const amount = Number(payment.amount) || 0;
    summary.total += amount;
    if (isAdFunding(payment)) {
      summary.adFunding += amount;
      summary.adFundingCount += 1;
      continue;
    }
    summary.fees += amount;
    if (payment.method === "CASH") summary.cash += amount;
    else if (payment.method === "WALLET") summary.wallet += amount;
  }
  return summary;
}

/** نسبة التغطية الحقيقية — بتعدّي 100% لما المدفوع يزيد عن الفاتورة. */
export const coveragePercent = (paid: number, total: number) =>
  total > 0 ? Math.round((paid / total) * 100) : 0;
