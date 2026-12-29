import { formatCount, formatMoney, percentChange } from "./format";
import type { Kpi } from "./KpiStrip";
import type { DashboardData } from "./types";

type Translate = (key: string, options?: Record<string, unknown>) => string;

export const buildCommerceKpis = (dashboard: DashboardData, t: Translate): Kpi[] => {
  const { financials, orderHealth, metrics, previousPeriod: before, company, recentActivity } = dashboard;
  const orders = orderHealth?.trackedOrders ?? 0;
  const items: Kpi[] = [];

  if (financials) {
    items.push({
      id: "sales", label: t("companyDashboard.overview.sales"), value: formatMoney(financials.totalRevenue, company.currency),
      change: percentChange(financials.totalRevenue, before?.revenue), href: "/analytics/orders",
    });
  }
  items.push({
    id: "orders", label: t("companyDashboard.rangeStats.orders"), value: formatCount(orders),
    change: percentChange(orders, before?.trackedOrders), href: "/orders",
  });
  if (financials) {
    items.push({
      id: "aov", label: t("companyDashboard.financials.aov"), value: formatMoney(financials.aov, company.currency),
      change: financials.aov > 0 ? percentChange(financials.aov, before?.aov) : null,
    });
    if (financials.grossProfit != null) {
      const coverage = Math.round(financials.costCoverage ?? 100);
      items.push({
        id: "profit", label: t("companyDashboard.financials.profit"), value: formatMoney(financials.grossProfit, company.currency),
        note: coverage < 100 ? t("companyDashboard.overview.profitCoverage", { percent: coverage }) : undefined,
      });
    }
  }
  items.push({
    id: "confirmed", label: t("companyDashboard.metrics.confirmationRate"), value: `${formatCount(orderHealth?.confirmedRate)}%`,
    change: orders > 0 && before?.trackedOrders ? (orderHealth?.confirmedRate ?? 0) - (before.confirmedRate ?? 0) : null,
    changeInPoints: true,
  });
  if (metrics?.visits != null) {
    items.push({
      id: "visits", label: t("companyDashboard.rangeStats.storeVisits"), value: formatCount(metrics.visits),
      change: percentChange(metrics.visits, before?.visits),
      note: t("companyDashboard.overview.conversionNote", { percent: formatCount(metrics.conversionRate) }),
      href: "/analytics/store",
    });
  } else {
    items.push({
      id: "customers", label: t("companyDashboard.metrics.newCustomers"), value: formatCount(recentActivity?.newCustomers),
      change: percentChange(recentActivity?.newCustomers, before?.newCustomers), href: "/customers",
    });
  }
  return items;
};

/** Companies that do not sell through orders, and the special work of those that do. */
export const buildSpecialtyKpis = (dashboard: DashboardData, t: Translate, hasCommerce: boolean): Kpi[] => {
  const { education, medical, dentalLab } = dashboard.specialtyMetrics ?? {};
  const before = dashboard.previousPeriod;
  const items: Kpi[] = [];
  const add = (id: string, value: number | null | undefined, href: string, change?: number | null) =>
    items.push({ id, label: t(`companyDashboard.specialty.${id}`), value: formatCount(value), href, change });

  if (education) {
    add("sessionsToday", education.sessionsToday, "/admin/education/calendar");
    add("activeStudents", education.activeStudents, "/admin/education/students");
    add("newStudents", education.newStudents, "/admin/education/students");
  }
  if (medical) {
    add("appointmentsToday", medical.appointmentsToday, "/admin/booking/dashboard");
    add("waitingConfirmation", medical.waitingConfirmation, "/admin/booking/dashboard");
  }
  if (dentalLab) {
    add("activeCases", dentalLab.activeCases, "/dental-lab");
    add("lateCases", dentalLab.lateCases, "/dental-lab");
  }
  if (!hasCommerce) {
    const { newCustomers, newConversations } = dashboard.recentActivity ?? {};
    add("newCustomers", newCustomers, "/customers", percentChange(newCustomers, before?.newCustomers));
    add("newConversations", newConversations, "/unified-inbox", percentChange(newConversations, before?.newConversations));
  }
  return items.slice(0, 6);
};
