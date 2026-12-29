import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../../services/apiClient";
import { getUnifiedOrderStatus } from "../../utils/statusRegistry";
import { formatMoney } from "./format";

type RecentOrder = {
  id?: string;
  orderNumber: string;
  customerName?: string | null;
  total?: number | string | null;
  status?: string | null;
  effectiveStatus?: string | null;
  createdAt?: string;
};

type Props = { companyId?: string | null; currency?: string | null };

/** Uses the orders list itself, so each employee sees only the orders they may open. */
export function RecentOrders({ companyId, currency }: Props) {
  const { t: translate, i18n } = useTranslation();
  const t = translate as (key: string, options?: Record<string, unknown>) => string;
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery<RecentOrder[]>({
    queryKey: ["company-dashboard", "recent-orders", companyId],
    queryFn: async () => {
      const response = await apiClient.get("/orders-new/simple", {
        params: { page: 1, limit: 5 }, _skipErrorToast: true,
      } as Record<string, unknown>);
      const body = response.data as { data?: RecentOrder[] | { orders?: RecentOrder[] }; orders?: RecentOrder[] };
      const list = Array.isArray(body?.data) ? body.data : body?.data?.orders ?? body?.orders ?? [];
      return list.slice(0, 5);
    },
    staleTime: 60_000,
    retry: false,
  });
  const locale = i18n.language?.startsWith("ar") ? "ar-EG-u-nu-latn" : "en-US";

  return (
    <section className="p-4 sm:p-5" aria-label={t("companyDashboard.overview.recentOrders")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground">{t("companyDashboard.overview.recentOrders")}</h2>
        <button type="button" onClick={() => navigate("/orders")} className="rounded-md px-1.5 py-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {t("companyDashboard.overview.allOrders")}
        </button>
      </div>
      {isLoading ? (
        <div className="space-y-2" aria-hidden>
          {[0, 1, 2].map((row) => <div key={row} className="h-10 animate-pulse rounded-lg bg-muted/50 motion-reduce:animate-none" />)}
        </div>
      ) : isError || !data?.length ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {t(isError ? "companyDashboard.overview.recentOrdersFailed" : "companyDashboard.overview.noOrdersYet")}
        </p>
      ) : (
        <ul className="-mx-2">
          {data.map((order) => {
            const status = getUnifiedOrderStatus(order);
            return (
              <li key={order.id ?? order.orderNumber}>
                <button
                  type="button"
                  onClick={() => navigate(`/orders/${encodeURIComponent(order.orderNumber)}`)}
                  className="flex min-h-10 w-full items-center gap-3 rounded-lg px-2 py-1.5 text-start text-sm transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-foreground">{order.customerName || order.orderNumber}</span>
                    <span className="block truncate text-[11px] tabular-nums text-muted-foreground">
                      {order.createdAt && new Date(order.createdAt).toLocaleString(locale, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                    </span>
                  </span>
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium ${status.colorClass}`}>{status.labelKey ? t(status.labelKey, { defaultValue: status.label }) : status.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatMoney(Number(order.total ?? 0), currency)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
