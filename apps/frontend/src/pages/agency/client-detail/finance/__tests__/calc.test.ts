import {
  AgencyClientWithExpenses,
  ClientExpense,
} from "../types";
import {
  adCustodyTotals,
  clientLedger,
  clientExpenses,
  financeTotals,
  monthFinance,
  monthRange,
  walletMovements,
} from "../calc";

const baseClient = (overrides: Partial<AgencyClientWithExpenses> = {}): AgencyClientWithExpenses => ({
  id: "cli_test",
  name: "Test Client",
  pricingModel: "RETAINER",
  baseRetainer: 10000,
  monthlyBudget: 0,
  currentSpend: 0,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
  extraServices: [
    { id: "ex1", month: "2026-12", title: "لوجو", category: "LOGO_DESIGN", amount: 2000 },
  ],
  services: [{ serviceId: "srv1", name: "SEO", price: 3000, billing: "MONTHLY", status: "active" }],
  expenses: [
    { id: "exp1", month: "2026-12", date: "2026-12-05", category: "TOOLS", title: "أدوات", amount: 1000 },
  ] as ClientExpense[],
  payments: [
    { id: "p1", month: "2026-12", amount: 5000, kind: "INVOICE" },
    { id: "p2", month: "2026-12", amount: 4000, kind: "AD_FUNDING" },
  ],
  ...overrides,
});

describe("client finance calc", () => {
  it("يحسب الإيراد من الأتعاب + الخدمات + البنود الإضافية", () => {
    const month = monthFinance(baseClient(), "2026-12");
    expect(month.fee).toBe(10000);
    expect(month.services).toBe(3000);
    expect(month.extras).toBe(2000);
    expect(month.revenue).toBe(15000);
  });

  it("يستبعد تمويل الإعلانات (AD_FUNDING) من المحصّل والمتبقي", () => {
    const month = monthFinance(baseClient(), "2026-12");
    expect(month.collected).toBe(5000);
    expect(month.outstanding).toBe(10000);
  });

  it("صافي الربح = الإيراد − المصروفات والهامش نسبة منه", () => {
    const month = monthFinance(baseClient(), "2026-12");
    expect(month.expenses).toBe(1000);
    expect(month.profit).toBe(14000);
    expect(month.margin).toBeCloseTo(93.33, 1);
  });

  it("مصروف مدفوع من فلوس العميل (AD_CUSTODY) مش تكلفة على الوكالة", () => {
    const client = baseClient({
      expenses: [
        { id: "exp1", month: "2026-12", date: "2026-12-05", category: "TOOLS", title: "أدوات", amount: 1000 },
        {
          id: "expCustody",
          month: "2026-12",
          date: "2026-12-06",
          category: "ADS",
          title: "إعلانات من رصيد العميل",
          amount: 1500,
          kind: "EXPENSE",
          fundType: "AD_CUSTODY",
          paidFromTreasury: true,
        },
      ] as ClientExpense[],
    });
    const month = monthFinance(client, "2026-12");
    expect(month.expenses).toBe(1000);
    expect(month.profit).toBe(14000);
    expect(clientExpenses(client)).toHaveLength(1);
  });

  it("walletMovements يفسّر رصيد المحفظة التراكمي بنفس معادلة السيرفر", () => {
    const client = baseClient({
      createdAt: "2026-12-01T00:00:00.000Z",
      pricingModel: "RETAINER",
      baseRetainer: 1000,
      services: [],
      extraServices: [],
      payments: [{ id: "p1", month: "2026-12", amount: 5000, kind: "INVOICE" }],
      monthlyLogs: [{ month: "2026-12", adSpend: 2000, salesRevenue: 0, ordersCount: 0, unitsSold: 0 }],
      expenses: [
        { id: "exp1", month: "2026-12", date: "2026-12-05", category: "TOOLS", title: "أدوات", amount: 1000 },
        {
          id: "expCustody",
          month: "2026-12",
          date: "2026-12-06",
          category: "ADS",
          title: "إعلانات من رصيد العميل",
          amount: 700,
          kind: "EXPENSE",
          fundType: "AD_CUSTODY",
          paidFromTreasury: true,
        },
        {
          id: "expRefund",
          month: "2026-12",
          date: "2026-12-07",
          category: "OTHER",
          title: "رد أمانة",
          amount: 300,
          kind: "AD_REFUND",
        },
      ] as ClientExpense[],
    });
    // 5,000 دفعة − 1,000 فاتورة − 2,000 إنفاق − 700 مصروف رصيده − 300 رد = 1,000
    expect(walletMovements(client, "2026-12")).toEqual({
      paymentsIn: 5000,
      feesBilled: 1000,
      adSpend: 2000,
      clientFundedExpenses: 700,
      refunds: 300,
      expected: 1000,
    });
  });

  it("عميل من غير تاريخ انضمام: مفيش فواتير متخيّلة", () => {
    const client = baseClient({ createdAt: undefined, services: [], extraServices: [] });
    expect(walletMovements(client, "2026-12").feesBilled).toBe(0);
  });

  it("كشف الحساب يستبعد تمويل الإعلانات ويحسب الرصيد الجاري", () => {
    const lines = clientLedger(baseClient(), ["2026-12"]);
    expect(lines).toHaveLength(2);
    expect(lines[0].kind).toBe("invoice");
    expect(lines[0].debit).toBe(15000);
    expect(lines[1].credit).toBe(5000);
    expect(lines[1].balance).toBe(10000);
  });

  it("monthRange يرجّع شهور تصاعدية وينتهي بالشهر المطلوب", () => {
    const months = monthRange(3, "2026-02");
    expect(months).toEqual(["2025-12", "2026-01", "2026-02"]);
  });

  it("adCustodyTotals بتحسب الأمانة من رصيد المحفظة الموحّد", () => {
    const client = baseClient({
      createdAt: "2026-12-01T00:00:00.000Z",
      pricingModel: "RETAINER",
      baseRetainer: 1000,
      services: [],
      extraServices: [],
      payments: [{ id: "p1", month: "2026-12", amount: 5000, kind: "INVOICE" }],
      monthlyLogs: [{ month: "2026-12", adSpend: 2000, salesRevenue: 0, ordersCount: 0, unitsSold: 0 }],
      expenses: [
        {
          id: "expRefund",
          month: "2026-12",
          date: "2026-12-07",
          category: "ADS",
          title: "رد أمانة",
          amount: 500,
          kind: "AD_REFUND",
        },
      ] as ClientExpense[],
    });
    const totals = adCustodyTotals(client, "2026-12");
    expect(totals.funded).toBe(5000);
    expect(totals.refunded).toBe(500);
    expect(totals.balance).toBe(1500);
  });

  it("شهر بدون بيانات مالية يرجّع صفر بدل أرقام مخترعة", () => {
    const month = monthFinance(baseClient({ services: [], extraServices: [] }), "2025-06");
    expect(month.revenue).toBe(0);
    expect(month.expenses).toBe(0);
    expect(financeTotals([month]).outstanding).toBe(0);
  });
});
