export interface DailyLog {
  id?: string;
  date: string; // YYYY-MM-DD
  month?: string; // YYYY-MM
  adSpend: number;
  salesRevenue: number;
  ordersCount: number;
  unitsSold: number;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface MonthlyLog {
  month: string;
  adSpend: number;
  salesRevenue: number;
  ordersCount: number;
  unitsSold: number;
  isPaid?: boolean;
  paidAt?: string;
  notes?: string;
}

export type PricingModel =
  | "RETAINER"
  | "PERCENT_SPEND"
  | "PERCENT_SALES"
  | "FIXED_ORDER"
  | "FIXED_ITEM"
  | "HYBRID";

export type HybridType = "PERCENT_SPEND" | "PERCENT_SALES" | "FIXED_ORDER";

export interface ExtraServiceItem {
  id: string;
  month: string;
  title: string;
  category: string;
  amount: number;
  date?: string;
  notes?: string;
}

/** كشف الشهر كما يحسبه السيرفر (نفس حاسبة شاشة الفواتير). */
export interface AgencyClientStatementSummary {
  month: string;
  baseAgencyFee: number;
  extraServicesSum: number;
  servicesSum: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: "paid" | "partial" | "unpaid" | string;
  isPaid: boolean;
  adCustody?: {
    funded: number;
    spent: number;
    balance: number;
    lowBalance: boolean;
    threshold?: number;
  };
}

/** أرصدة محفظة العميل (حساب واحد) كما يرجعها السيرفر مع كل عميل. */
export interface AgencyClientLedgerSnapshot {
  expected: { WALLET?: number };
  ledger: { WALLET?: number | null };
  drift: { WALLET?: number | null };
}

/** عضو فريق الوكالة (لاختيار مسؤول عن العميل). */
export interface AgencyTeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
}

/** صف العميل في نظرة عامة الوكالة: ربحية + وتيرة + صحة + أهداف. */
export interface AgencyClientRow {
  id: string;
  name: string;
  status: string;
  revenue: number;
  expenses: number;
  profit: number;
  marginPct: number;
  budget: number;
  spend: number;
  pacingPct: number;
  paymentStatus: string;
  remainingAmount: number;
  pendingApprovals: number;
  healthScore: number;
  ownerName: string;
  targets: {
    roas: number | null;
    cpa: number | null;
    roasHit: boolean | null;
    cpaHit: boolean | null;
    actualRoas: number;
    actualCpa: number;
  };
}

export interface AgencyClient {
  id: string;
  name: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  pricingModel: PricingModel;
  pricingRate?: number;
  baseRetainer?: number;
  feePerOrder?: number;
  feePerItem?: number;
  hybridType?: HybridType;
  monthlyBudget: number;
  currentSpend: number;
  monthlySales?: number;
  monthlyOrders?: number;
  monthlyUnits?: number;
  isOffPlatform?: boolean;
  adAccountId?: string;
  dataSource?: "META" | "CSV" | "MANUAL" | string;
  lastSyncedAt?: string;
  lastSyncSource?: string;
  status: "active" | "lead" | "paused" | "completed";
  acquisitionSource?: string;
  linkedCompanyId?: string | null;
  ownerId?: string;
  ownerName?: string;
  targets?: { roas?: number; cpa?: number };
  notes?: string;
  extraServices?: ExtraServiceItem[];
  services?: ClientSubscribedService[];
  monthlyLogs?: MonthlyLog[];
  dailyLogs?: DailyLog[];
  /** كشف الشهر الجاهز من السيرفر — موجود في رد GET /agency/clients */
  statement?: AgencyClientStatementSummary;
  /** أرصدة محفظة العميل (أتعاب/أمانة) — موجودة في رد GET /agency/clients */
  ledger?: AgencyClientLedgerSnapshot;
  createdAt: string;
}

export interface AgencyApproval {
  id: string;
  clientId: string;
  clientName?: string;
  title: string;
  description?: string;
  mediaUrl?: string;
  copyText?: string;
  channel: string;
  status:
    | "INTERNAL_REVIEW"
    | "CLIENT_REVIEW"
    | "APPROVED"
    | "CHANGES_REQUESTED"
    | "pending"
    | "approved"
    | "changes_requested"
    | "internal_review";
  clientFeedback?: string;
  deadline?: string;
  shareToken?: string;
  publicToken?: string;
  createdAt: string;
}

export interface AgencyService {
  id: string;
  name: string;
  price: number;
  billing: "MONTHLY" | "ONE_TIME" | "PERCENT" | string;
  description?: string;
  active?: boolean;
  createdAt?: string;
}

export interface ClientSubscribedService {
  serviceId: string;
  name: string;
  price: number;
  billing: string;
  status?: "active" | "paused";
  addedAt?: string;
}

export interface AgencyPayment {
  id: string;
  month: string;
  amount: number;
  method: "CASH" | "BANK" | "WALLET" | "OTHER" | string;
  kind: "INVOICE" | "ADVANCE" | "EXTRA" | "AD_FUNDING" | string;
  date?: string;
  reference?: string;
  note?: string;
  receiptUrl?: string | null;
  createdAt?: string;
  /** حالة الترحيل للخزينة — من financial_postings، مش من الـ JSON */
  treasuryStatus?: TreasuryPostingStatus;
  treasuryPostingId?: string | null;
}

export type TreasuryPostingStatus =
  | "POSTED"
  | "PENDING_CONFIRM"
  | "VOID"
  | "REVERSED"
  | "NONE"
  | string;

export type AgencyFinanceMode = "OFF" | "SUGGEST" | "AUTO_CONFIRM";

export interface AgencyFinancePolicy {
  mode: AgencyFinanceMode;
  defaultTreasuryAccountId: string | null;
  autoPostEnabledAt: string | null;
  includeExtras: boolean;
  adSpendModel: "CLIENT_DIRECT" | "AGENCY_PAID";
  adsTreasuryAccountId?: string | null;
  adCustodyAlertThreshold?: number;
  expenseCategoryId: string | null;
}

export interface AgencyTreasuryAccount {
  id: string;
  name: string;
  type: string;
  currency: string;
  balance: number | string;
  isDefault?: boolean;
}

export interface AgencyProfileSettings {
  agencyName: string;
  legalName: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  taxId: string;
  commercialRegister: string;
}

export interface AgencyBillingSettings {
  currency: string;
  invoicePrefix: string;
  paymentTermsDays: number;
  invoiceFooter: string;
}

export interface AgencyOperationsSettings {
  approvalLinkExpiryDays: number;
  budgetWarningPercent: number;
  budgetCriticalPercent: number;
}

export type AgencyApprovalMode = "HUMAN" | "AUTO" | "AUTO_WITH_LIMITS";

export interface AgencyApprovalModeRule {
  mode: AgencyApprovalMode;
  maxAmount?: number | null;
  maxDailyCount?: number | null;
}

export interface AgencyApprovalActionDef {
  actionType: string;
  labelAr: string;
  category: "portfolio" | "operations" | "financial" | "ads";
  financialSensitive: boolean;
  supportsAmountLimit: boolean;
}

export const AGENCY_APPROVAL_ACTION_CATALOG: AgencyApprovalActionDef[] = [
  { actionType: "agency_client_create", labelAr: "إضافة عميل جديد للوكالة", category: "portfolio", financialSensitive: false, supportsAmountLimit: true },
  { actionType: "agency_client_update", labelAr: "تحديث بيانات ونموذج سعر العميل", category: "portfolio", financialSensitive: false, supportsAmountLimit: true },
  { actionType: "agency_client_link_company", labelAr: "ربط أو تجهيز مساحة عمل للعميل", category: "portfolio", financialSensitive: false, supportsAmountLimit: false },
  { actionType: "agency_client_restore", labelAr: "استرجاع عميل مؤرشف للوكالة", category: "portfolio", financialSensitive: false, supportsAmountLimit: false },
  { actionType: "agency_performance_record", labelAr: "تسجيل أداء وإنفاق العميل", category: "operations", financialSensitive: false, supportsAmountLimit: true },
  { actionType: "agency_payment_record", labelAr: "تسجيل دفعة مالية من عميل", category: "financial", financialSensitive: true, supportsAmountLimit: true },
  { actionType: "agency_payment_reverse", labelAr: "عكس أو إلغاء دفعة مالية مسجلة", category: "financial", financialSensitive: true, supportsAmountLimit: false },
  { actionType: "agency_client_ad_profile_update", labelAr: "تحديث ملف إعلانات العميل", category: "ads", financialSensitive: false, supportsAmountLimit: false },
  { actionType: "agency_create_client_ad_draft", labelAr: "إنشاء مسودة إعلان للعميل", category: "ads", financialSensitive: false, supportsAmountLimit: true },
  { actionType: "agency_publish_client_ad", labelAr: "نشر إعلان العميل", category: "ads", financialSensitive: true, supportsAmountLimit: false },
  { actionType: "agency_execute_client_ad_action", labelAr: "تعديل حملة العميل (إيقاف / تفعيل / ميزانية)", category: "ads", financialSensitive: true, supportsAmountLimit: true },
  { actionType: "agency_execute_pending_actions", labelAr: "تنفيذ توصيات ملخص الحملات", category: "ads", financialSensitive: true, supportsAmountLimit: true },
  { actionType: "agency_partnership_revoke", labelAr: "سحب أو إلغاء شراكة وكالة", category: "portfolio", financialSensitive: false, supportsAmountLimit: false },
  { actionType: "agency_client_link_partnership", labelAr: "ربط سجل العميل بالشراكة النشطة", category: "portfolio", financialSensitive: false, supportsAmountLimit: false },
];

export const DEFAULT_AGENCY_APPROVAL_MODES: Record<string, AgencyApprovalModeRule> = Object.fromEntries(
  AGENCY_APPROVAL_ACTION_CATALOG.map((item) => [
    item.actionType,
    { mode: "HUMAN" as AgencyApprovalMode, maxAmount: null, maxDailyCount: null },
  ]),
);

export interface AgencySettings {
  profile: AgencyProfileSettings;
  billing: AgencyBillingSettings;
  operations: AgencyOperationsSettings;
  approvalModes?: Record<string, AgencyApprovalModeRule>;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export const DEFAULT_AGENCY_SETTINGS: AgencySettings = {
  profile: {
    agencyName: "",
    legalName: "",
    phone: "",
    email: "",
    website: "",
    address: "",
    taxId: "",
    commercialRegister: "",
  },
  billing: {
    currency: "ج.م",
    invoicePrefix: "INV",
    paymentTermsDays: 7,
    invoiceFooter: "",
  },
  operations: {
    approvalLinkExpiryDays: 0,
    budgetWarningPercent: 85,
    budgetCriticalPercent: 100,
  },
  approvalModes: DEFAULT_AGENCY_APPROVAL_MODES,
  updatedAt: null,
  updatedBy: null,
};

export interface AgencyInvoiceBrand {
  name: string;
  legalName: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  taxId: string;
  commercialRegister: string;
  logo?: string | null;
}

export interface AgencyFinancePolicyResponse {
  policy: AgencyFinancePolicy;
  treasuryAppActive: boolean;
  accountingAppActive?: boolean;
  autoPostingEnabled?: boolean;
  glPostingActive?: boolean;
  treasuryAccounts: AgencyTreasuryAccount[];
  modeEffective: AgencyFinanceMode;
  guard: string | null;
  daysRemaining: number | null;
}

export interface AgencyCollectionItem {
  paymentId: string;
  clientId: string;
  clientName?: string;
  month: string | null;
  amount: number;
  method?: string | null;
  kind?: string | null;
  date?: string | null;
  status: TreasuryPostingStatus;
  postingId?: string | null;
  treasuryAccountId?: string | null;
  postedAt?: string | null;
}

export interface AgencyCollectionsResponse {
  items: AgencyCollectionItem[];
  summary: {
    count: number;
    collected: number;
    posted: number;
    postedCount: number;
    pending: number;
    pendingCount: number;
  };
  policy: AgencyFinancePolicy;
  mode: AgencyFinanceMode;
  /** إجمالي أمانات الإعلانات على مستوى الشركة */
  custodySummary?: {
    funded: number;
    spent: number;
    balance: number;
    lowBalanceCount: number;
  };
}

export interface ClientInvoiceStatement {
  clientId: string;
  clientName: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  pricingModel: PricingModel;
  isOffPlatform: boolean;
  month: string;
  performance: {
    spend: number;
    sales: number;
    orders: number;
    units: number;
    roas?: number;
    cpa?: number;
    aov?: number;
  };
  baseAgencyFee: number;
  calculationExplanation: string;
  extraServices: ExtraServiceItem[];
  extraServicesSum: number;
  servicesSum?: number;
  subscribedServices?: ClientSubscribedService[];
  totalAmount: number;
  isPaid: boolean;
  paidAt?: string | null;
  paidAmount?: number;
  remainingAmount?: number;
  paymentStatus?: "paid" | "partial" | "unpaid";
  payments?: AgencyPayment[];
  /** رصيد أمانة الإعلانات عبر كل الشهور (مش الشهر المختار) */
  adCustody?: AdCustodySummary;
  treasury?: {
    postedAmount: number;
    postedCount: number;
    pendingCount: number;
  };
}

export interface AdCustodySummary {
  funded: number;
  spent: number;
  balance: number;
  threshold: number;
  lowBalance: boolean;
  paymentsCount: number;
  lastFundedAt: string | null;
  /** المردود للعميل من الأمانة */
  refunded?: number;
  /** المشحون على حسابات الإعلانات */
  toppedUp?: number;
  /** المتبقي عند منصة الإعلانات = المشحون − المصروف */
  adCredit?: number;
  topUpsCount?: number;
}

export interface InvoicesResponse {
  month: string;
  agencyName: string;
  agency?: AgencyInvoiceBrand;
  billing?: AgencyBillingSettings;
  currency?: string;
  summary: {
    totalClientsCount: number;
    totalInvoiced: number;
    totalPaid: number;
    totalUnpaid: number;
    adCustody?: {
      funded: number;
      spent: number;
      balance: number;
      lowBalanceCount: number;
    };
  };
  statements: ClientInvoiceStatement[];
}

export const PRICING_MODEL_LABELS: Record<
  PricingModel,
  { label: string; desc: string; badgeColor: string }
> = {
  RETAINER: {
    label: "اشتراك شهري ثابت",
    desc: "مبلغ مقطوع شهرياً بغض النظر عن حجم الإنفاق أو المبيعات",
    badgeColor: "bg-success/10 text-success border-success/30",
  },
  PERCENT_SPEND: {
    label: "نسبة من ميزانية الإعلانات (%)",
    desc: "نسبة مئوية من إجمالي الإنفاق الإعلاني الفعلي خلال الشهر",
    badgeColor: "bg-info/10 text-info border-info/30",
  },
  PERCENT_SALES: {
    label: "نسبة من المبيعات (%)",
    desc: "عمولة أداء كنسبة من إجمالي إيرادات المبيعات المحققة",
    badgeColor: "bg-primary/10 text-primary border-primary/30",
  },
  FIXED_ORDER: {
    label: "قيمة ثابتة لكل طلب (CPO)",
    desc: "مبلغ محدد لكل أوردر مكتمل",
    badgeColor: "bg-warning/10 text-warning border-warning/30",
  },
  FIXED_ITEM: {
    label: "قيمة ثابتة لكل قطعة مباعة",
    desc: "مبلغ محدد لكل وحدة أو قطعة يتم بيعها",
    badgeColor: "bg-info/10 text-info border-info/30",
  },
  HYBRID: {
    label: "مبلغ ثابت + عمولة أداء",
    desc: "اشتراك شهري أساسي بالإضافة إلى نسبة أداء من الإنفاق أو المبيعات أو الأوردرات",
    badgeColor: "bg-info/10 text-info border-info/30",
  },
};

export const EXTRA_SERVICE_CATEGORY_LABELS: Record<string, string> = {
  LOGO_DESIGN: "تصميم هوية بصرية",
  VIDEO_REELS: "فيديو / ريلز",
  LANDING_PAGE: "صفحة هبوط",
  PHOTOSHOOT: "تصوير منتجات",
  COPYWRITING: "نصوص إعلانية",
  EXTERNAL_EXPENSE: "مصروف خارجي",
  OTHER: "خدمة إضافية",
};

export const EXTRA_SERVICE_PRESETS = [
  {
    category: "LOGO_DESIGN",
    title: "تصميم لوجو وهوية بصرية كاملة",
    defaultAmount: 3500,
  },
  {
    category: "VIDEO_REELS",
    title: "إنتاج ومونتاج فيديو إعلاني / ريلز احترافي",
    defaultAmount: 2500,
  },
  {
    category: "LANDING_PAGE",
    title: "تصميم وتطوير صفحة هبوط بيعية (Landing Page)",
    defaultAmount: 4000,
  },
  {
    category: "PHOTOSHOOT",
    title: "جلسة تصوير منتجات احترافية (Photoshoot)",
    defaultAmount: 3000,
  },
  {
    category: "COPYWRITING",
    title: "كتابة سيناريوهات ونصوص إعلانية (Copywriting)",
    defaultAmount: 1500,
  },
  {
    category: "EXTERNAL_EXPENSE",
    title: "مصروف إعلاني خارجي أو اشتراك أدوات",
    defaultAmount: 1000,
  },
  {
    category: "OTHER",
    title: "خدمة إضافية مخصصة",
    defaultAmount: 1000,
  },
];
