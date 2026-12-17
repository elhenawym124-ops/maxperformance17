/**
 * حسابات ربحية العميل — نفس قواعد الفواتير بالظبط:
 *   الإيراد    = أتعاب نموذج التسعير + الخدمات الشهرية + البنود الإضافية
 *   المصروفات  = المصروفات المباشرة المسجلة على العميل
 *   صافي الربح = الإيراد − المصروفات   |   الهامش = صافي الربح ÷ الإيراد
 *   المحصّل    = الدفعات المسجلة على الشهر  |  المتبقي = الإيراد − المحصّل
 * الإنفاق الإعلاني مش تكلفة على الوكالة (فلوس العميل) إلا لو اتسجل مصروف بتصنيف ADS.
 */
import { AR_MONTHS } from "../../dashboard/money";
import {
  AgencyClientWithExpenses,
  ClientExpense,
  EXPENSE_CATEGORY_LABEL,
  LedgerLine,
  MonthFinance,
} from "./types";

const num = (value: unknown): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const currentMonthKey = (): string => new Date().toISOString().slice(0, 7);

/** آخر `count` شهر منتهية بـ endMonth — تصاعدي. */
export function monthRange(count: number, endMonth: string): string[] {
  const parts = String(endMonth || currentMonthKey()).split("-");
  const year = Number(parts[0]);
  const month = Number(parts[1]);
  const safeYear = Number.isFinite(year) ? year : new Date().getFullYear();
  const fallbackMonth = new Date().getMonth() + 1;
  const safeMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? month : fallbackMonth;
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(safeYear, safeMonth - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

export function monthLabel(month: string): string {
  const [year, m] = String(month).split("-");
  const label = AR_MONTHS[Number(m) - 1] || month;
  return `${label} ${year}`;
}

function performanceForMonth(client: AgencyClientWithExpenses, month: string) {
  const logs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
  const log = logs.find((l) => l && l.month === month);
  if (log) {
    return {
      spend: num(log.adSpend),
      sales: num(log.salesRevenue),
      orders: num(log.ordersCount),
      units: num(log.unitsSold),
    };
  }
  if (month === currentMonthKey()) {
    return {
      spend: num(client.currentSpend),
      sales: num(client.monthlySales),
      orders: num(client.monthlyOrders),
      units: num(client.monthlyUnits),
    };
  }
  return { spend: 0, sales: 0, orders: 0, units: 0 };
}

function agencyFee(client: AgencyClientWithExpenses, month: string): number {
  const { spend, sales, orders, units } = performanceForMonth(client, month);
  const rate = num(client.pricingRate);
  const retainer = num(client.baseRetainer ?? (client as any).monthlyRetainer);
  const perOrder = num(client.feePerOrder);
  const perItem = num(client.feePerItem);

  switch (client.pricingModel) {
    case "PERCENT_SPEND":
      return Math.round(spend * (rate / 100));
    case "PERCENT_SALES":
      return Math.round(sales * (rate / 100));
    case "FIXED_ORDER":
      return Math.round(orders * perOrder);
    case "FIXED_ITEM":
      return Math.round(units * perItem);
    case "HYBRID": {
      if (client.hybridType === "PERCENT_SALES") return retainer + Math.round(sales * (rate / 100));
      if (client.hybridType === "FIXED_ORDER") return retainer + Math.round(orders * perOrder);
      return retainer + Math.round(spend * (rate / 100));
    }
    case "RETAINER":
    default:
      return retainer;
  }
}

/** الخدمات الشهرية المتعاقد عليها — نفس قاعدة الباك إند (بدون الموقوفة والمرة الواحدة). */
export function monthlyServicesTotal(client: AgencyClientWithExpenses): number {
  const services = Array.isArray(client.services) ? client.services : [];
  return services
    .filter((s) => s && s.status !== "paused" && s.billing !== "ONE_TIME")
    .reduce((sum, s) => sum + num(s.price), 0);
}

/** حركات العميل كلها من الأحدث — بدون فلترة نوع. */
export function clientMoves(client: AgencyClientWithExpenses): ClientExpense[] {
  const list = Array.isArray(client.expenses) ? client.expenses : [];
  return list
    .filter((e) => e && e.id)
    .map((e) => ({ ...e, amount: num(e.amount) }))
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

/** مصروف مدفوع من فلوس العميل — بيخصم من محفظته ومش تكلفة على الوكالة. */
export function isClientFundedExpense(expense: ClientExpense): boolean {
  return String(expense.fundType || "") === "AD_CUSTODY";
}

/** تكلفة على الوكالة بس (EXPENSE) — حركات الأمانة ومصروف فلوس العميل مش تكلفة. */
export function clientExpenses(client: AgencyClientWithExpenses): ClientExpense[] {
  return clientMoves(client).filter(
    (e) => (e.kind || "EXPENSE") === "EXPENSE" && !isClientFundedExpense(e),
  );
}

/** شحن حسابات إعلانية + رد أمانة — حركات فلوس مش تكلفة. */
export function clientAdMoves(client: AgencyClientWithExpenses): ClientExpense[] {
  return clientMoves(client).filter((e) => (e.kind || "EXPENSE") !== "EXPENSE");
}

export function expensesForMonth(client: AgencyClientWithExpenses, month: string): ClientExpense[] {
  return clientExpenses(client).filter((e) => e.month === month);
}

export function adMovesForMonth(client: AgencyClientWithExpenses, month: string): ClientExpense[] {
  return clientAdMoves(client).filter((e) => e.month === month);
}

export interface AdCustodyTotals {
  funded: number;
  spent: number;
  toppedUp: number;
  refunded: number;
  /** المتبقي للعميل عند الوكالة */
  balance: number;
  /** المتبقي عند منصة الإعلانات (المشحون − المصروف) */
  adCredit: number;
}

/** المحفظة موحّدة: كل دفعات العميل بتموّل نفس الرصيد، والشحن مش بيقلل الأمانة. */
export function adCustodyTotals(
  client: AgencyClientWithExpenses,
  nowMonth: string = currentMonthKey(),
): AdCustodyTotals {
  const payments = Array.isArray(client.payments) ? client.payments : [];
  const logs = Array.isArray(client.monthlyLogs) ? client.monthlyLogs : [];
  const moves = clientAdMoves(client);
  const funded = payments.reduce((sum, p) => sum + num(p?.amount), 0);
  const spent = logs.reduce((sum, log) => sum + num((log as { adSpend?: number })?.adSpend), 0);
  const toppedUp = moves.filter((m) => m.kind === "AD_TOPUP").reduce((sum, m) => sum + m.amount, 0);
  const refunded = moves.filter((m) => m.kind === "AD_REFUND").reduce((sum, m) => sum + m.amount, 0);
  return {
    funded,
    spent,
    toppedUp,
    refunded,
    balance: walletMovements(client, nowMonth).expected,
    adCredit: toppedUp - spent,
  };
}

export interface WalletMovements {
  /** كل الدفعات الداخلة للمحفظة (أتعاب + تمويل/شحن إعلانات). */
  paymentsIn: number;
  /** فواتير الشهور المستحقة — بتستهلك المحفظة. */
  feesBilled: number;
  /** إنفاق إعلاني مسحوب من المحفظة. */
  adSpend: number;
  /** مصروفات مدفوعة من رصيد العميل. */
  clientFundedExpenses: number;
  /** ردود أمانة للعميل. */
  refunds: number;
  /** المتوقع = الداخل − الفواتير − المسحوب (نفس معادلة دفتر السيرفر). */
  expected: number;
}

const monthsBetween = (startMonth: string, endMonth: string): number => {
  const [startYear, startNumber] = startMonth.split("-").map(Number);
  const [endYear, endNumber] = endMonth.split("-").map(Number);
  if (!startYear || !startNumber || !endYear || !endNumber) return 0;
  return Math.max(0, (endYear - startYear) * 12 + (endNumber - startNumber)) + 1;
};

/** حركة المحفظة الكلية — بتفسّر الرقم التراكمي بدل ما يتعرض لوحده. */
export function walletMovements(
  client: AgencyClientWithExpenses,
  nowMonth: string = currentMonthKey(),
): WalletMovements {
  const paymentsIn = (Array.isArray(client.payments) ? client.payments : []).reduce(
    (sum, p) => sum + num(p?.amount),
    0,
  );
  const adSpend = (Array.isArray(client.monthlyLogs) ? client.monthlyLogs : []).reduce(
    (sum, log) => sum + num((log as { adSpend?: number })?.adSpend),
    0,
  );
  const clientFundedExpenses = clientMoves(client)
    .filter((e) => (e.kind || "EXPENSE") === "EXPENSE" && isClientFundedExpense(e))
    .reduce((sum, e) => sum + Math.abs(e.amount), 0);
  const refunds = clientMoves(client)
    .filter((e) => e.kind === "AD_REFUND")
    .reduce((sum, e) => sum + Math.abs(e.amount), 0);
  // فواتير الشهور من نفس حاسبة كشف الحساب — نفس معادلة السيرفر بالظبط.
  const startMonth = client.createdAt ? String(client.createdAt).slice(0, 7) : "";
  const months =
    startMonth && startMonth <= nowMonth
      ? monthRange(Math.min(monthsBetween(startMonth, nowMonth), 60), nowMonth)
      : [];
  const feesBilled = months.reduce((sum, month) => sum + monthFinance(client, month).revenue, 0);
  return {
    paymentsIn,
    feesBilled,
    adSpend,
    clientFundedExpenses,
    refunds,
    expected: paymentsIn - feesBilled - adSpend - clientFundedExpenses - refunds,
  };
}

export function monthFinance(client: AgencyClientWithExpenses, month: string): MonthFinance {
  const empty: MonthFinance = {
    month,
    fee: 0,
    services: 0,
    extras: 0,
    revenue: 0,
    expenses: 0,
    profit: 0,
    margin: 0,
    collected: 0,
    outstanding: 0,
  };

  // الشهور اللي قبل انضمام العميل للوكالة مايتمّش فيها إيراد متخيّل من الاشتراك الشهري
  const startMonth = client.createdAt ? String(client.createdAt).slice(0, 7) : "";
  if (startMonth && month < startMonth) return empty;

  const fee = agencyFee(client, month);
  const services = monthlyServicesTotal(client);
  const extras = (Array.isArray(client.extraServices) ? client.extraServices : [])
    .filter((s) => s && (!s.month || s.month === month))
    .reduce((sum, s) => sum + num(s.amount), 0);
  const revenue = fee + services + extras;
  const expenses = expensesForMonth(client, month).reduce((sum, e) => sum + e.amount, 0);
  const profit = revenue - expenses;
  // AD_FUNDING أمانة إعلانات على خزينة منفصلة — مش سداد فاتورة (نفس قاعدة الفواتير في الباك إند)
  const collected = (Array.isArray(client.payments) ? client.payments : [])
    .filter((p) => p && p.month === month && p.kind !== "AD_FUNDING")
    .reduce((sum, p) => sum + num(p.amount), 0);

  return {
    month,
    fee,
    services,
    extras,
    revenue,
    expenses,
    profit,
    margin: revenue > 0 ? (profit / revenue) * 100 : 0,
    collected,
    outstanding: Math.max(0, revenue - collected),
  };
}

export function financeSeries(client: AgencyClientWithExpenses, months: string[]): MonthFinance[] {
  return months.map((month) => monthFinance(client, month));
}

export interface FinanceTotals {
  revenue: number;
  expenses: number;
  profit: number;
  margin: number;
  collected: number;
  outstanding: number;
}

export function financeTotals(series: MonthFinance[]): FinanceTotals {
  const revenue = series.reduce((sum, m) => sum + m.revenue, 0);
  const expenses = series.reduce((sum, m) => sum + m.expenses, 0);
  const profit = revenue - expenses;
  const collected = series.reduce((sum, m) => sum + m.collected, 0);
  return {
    revenue,
    expenses,
    profit,
    margin: revenue > 0 ? (profit / revenue) * 100 : 0,
    collected,
    outstanding: series.reduce((sum, m) => sum + m.outstanding, 0),
  };
}

/** كشف حساب العميل: فاتورة كل شهر (مدين) + الدفعات (دائن) — برصيد جاري. */
export function clientLedger(client: AgencyClientWithExpenses, months: string[]): LedgerLine[] {
  const raw: Array<Omit<LedgerLine, "balance">> = [];

  months.forEach((month) => {
    const finance = monthFinance(client, month);
    if (finance.revenue > 0) {
      raw.push({
        id: `inv-${month}`,
        // الفاتورة بتاريخ أول الشهر (استحقاق) — قبل أي دفعة اتحصّلت في نفس الشهر
        date: `${month}-01`,
        label: `أتعاب ${monthLabel(month)}`,
        kind: "invoice",
        debit: finance.revenue,
        credit: 0,
      });
    }
    (Array.isArray(client.payments) ? client.payments : [])
      .filter((p) => p && p.month === month && num(p.amount) > 0 && p.kind !== "AD_FUNDING")
      .forEach((p) => {
        raw.push({
          id: `pay-${p.id}`,
          date: String(p.date || p.createdAt || `${month}-01`).slice(0, 10),
          label: p.kind === "ADVANCE" ? "دفعة مقدمة" : "تحصيل فاتورة",
          kind: "payment",
          debit: 0,
          credit: num(p.amount),
        });
      });
  });

  // نفس التاريخ: الفاتورة الأول عشان الرصيد مايبقاش سالب قبلها
  raw.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    if (byDate !== 0) return byDate;
    if (a.kind === b.kind) return 0;
    return a.kind === "invoice" ? -1 : 1;
  });

  let balance = 0;
  return raw.map((line) => {
    balance += line.debit - line.credit;
    return { ...line, balance };
  });
}

export interface CategoryBreakdown {
  key: string;
  label: string;
  amount: number;
  percent: number;
}

export function expensesByCategory(expenses: ClientExpense[]): CategoryBreakdown[] {
  const total = expenses.reduce((sum, e) => sum + e.amount, 0);
  const map = new Map<string, number>();
  expenses.forEach((e) => {
    const key = String(e.category || "OTHER");
    map.set(key, (map.get(key) || 0) + e.amount);
  });
  return Array.from(map.entries())
    .map(([key, amount]) => ({
      key,
      label: EXPENSE_CATEGORY_LABEL[key] || key,
      amount,
      percent: total > 0 ? (amount / total) * 100 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
}

/** CSV لتقرير ١٢ شهر — بيتنزّل من المتصفح بدون باك إند. */
export function buildFinanceCsv(
  clientName: string,
  series: MonthFinance[],
  currency: string,
): string {
  const header = [
    "الشهر",
    `الإيراد (${currency})`,
    `المصروفات (${currency})`,
    `صافي الربح (${currency})`,
    "الهامش %",
    `المحصّل (${currency})`,
    `المتبقي (${currency})`,
  ];
  const rows = series.map((m) => [
    m.month,
    m.revenue,
    m.expenses,
    m.profit,
    m.margin.toFixed(1),
    m.collected,
    m.outstanding,
  ]);
  const titleRow = [`العميل: ${clientName}`, "", "", "", "", "", ""];
  const totals = financeTotals(series);
  const totalRow = [
    "الإجمالي",
    totals.revenue,
    totals.expenses,
    totals.profit,
    totals.margin.toFixed(1),
    totals.collected,
    totals.outstanding,
  ];
  return [titleRow, header, ...rows, totalRow]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\r\n");
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
