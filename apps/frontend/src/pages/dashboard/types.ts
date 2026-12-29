export type DashboardCompany = {
  id: string;
  name: string;
  plan?: string | null;
  currency?: string | null;
  isActive?: boolean;
  slug?: string | null;
  phone?: string | null;
};

export type DashboardUsageItem = {
  current?: number | null;
  limit?: number | null;
  percentage?: number | null;
};

export type DashboardUsage = {
  users?: DashboardUsageItem;
  customers?: DashboardUsageItem;
  conversations?: DashboardUsageItem;
};

export type DashboardCounts = {
  users?: number | null;
  customers?: number | null;
  products?: number | null;
  orders?: number | null;
  conversations?: number | null;
};

export type DashboardRecentActivity = {
  newUsers?: number | null;
  newCustomers?: number | null;
  newConversations?: number | null;
};

export type DashboardMetrics = {
  orders?: number | null;
  items?: number | null;
  visits?: number | null;
  conversionRate?: number | null;
  confirmedOrders?: number | null;
  confirmedRate?: number | null;
  cancelledOrders?: number | null;
  cancellationRate?: number | null;
  returnedOrders?: number | null;
  returnRate?: number | null;
  piecesPerOrder?: number | null;
};

export type DashboardOrderHealth = {
  trackedOrders?: number | null;
  excludedOrders?: number | null;
  confirmedOrders?: number | null;
  confirmedRate?: number | null;
  cancelledOrders?: number | null;
  cancellationRate?: number | null;
  returnedOrders?: number | null;
  returnRate?: number | null;
  deliveredOrders?: number | null;
  openOrders?: number | null;
  newOrders?: number | null;
  viewedOrders?: number | null;
  totalItems?: number | null;
  piecesPerOrder?: number | null;
};

export type DashboardTopProduct = {
  id?: string | null;
  revenue?: number | null;
  name: string;
  quantity?: number | null;
};

/** Sales are missing for users who may not see them; hours still ahead are null. */
export type DashboardTimelinePoint = {
  key: string;
  orders: number | null;
  previousOrders: number | null;
  sales?: number | null;
  previousSales?: number | null;
};

export type DashboardOrderStage = {
  stage: "waiting" | "preparing" | "shipping" | "delivered" | "lost";
  orders: number;
  statuses: string[];
};

export type DashboardAttention = {
  pendingOrders: number;
  lateToShip: number;
  outOfStock: number;
  lowStock: number;
  conversations: { count: number; oldestAt: string | null };
};

export type PreviousPeriod = {
  trackedOrders: number;
  confirmedRate: number;
  revenue?: number;
  aov?: number;
  visits: number;
  conversionRate: number;
  newCustomers: number;
  newConversations: number;
};

export type DashboardInstalledApp = {
  id: string;
  appId: string;
  slug: string;
  name: string;
  category: string;
  icon?: string | null;
  status: string;
  pricingModel: string;
  monthlyPrice?: number | null;
  description?: string | null;
  trialEndsAt?: string | null;
  daysRemainingInTrial?: number | null;
  settings?: Record<string, unknown> | null;
  installedAt?: string;
};

export type DashboardBusinessSpecialty = {
  id: string;
  slug: string;
  nameAr?: string | null;
  nameEn?: string | null;
  icon?: string | null;
  appSlugs?: string[];
};

export type DashboardSpecialtyMetrics = {
  medical?: { appointmentsToday: number; waitingConfirmation: number };
  dentalLab?: { activeCases: number; lateCases: number };
  education?: { sessionsToday: number; activeStudents: number; newStudents: number };
};

export type DashboardData = {
  company: DashboardCompany;
  dateRange?: { start?: string; end?: string; from?: string; to?: string; unit?: "hour" | "day" | "month" };
  counts?: DashboardCounts;
  usage?: DashboardUsage;
  /** Left out by the server for users who may not see company revenue. */
  financials?: { totalRevenue: number; grossProfit: number | null; costCoverage?: number; aov: number };
  recentActivity?: DashboardRecentActivity;
  metrics?: DashboardMetrics;
  orderHealth?: DashboardOrderHealth;
  inventory?: { lowStockCount: number; outOfStockCount: number };
  topProducts?: DashboardTopProduct[];
  timeline?: DashboardTimelinePoint[];
  orderStages?: DashboardOrderStage[];
  attention?: DashboardAttention;
  previousPeriod?: PreviousPeriod;
  businessSpecialty?: DashboardBusinessSpecialty | null;
  installedApps?: DashboardInstalledApp[];
  specialtyMetrics?: DashboardSpecialtyMetrics;
};

export type DashboardResponse = {
  success?: boolean;
  message?: string;
  data?: DashboardData;
};

export type FetchDashboardOptions = {
  force?: boolean;
  signal?: AbortSignal;
};


