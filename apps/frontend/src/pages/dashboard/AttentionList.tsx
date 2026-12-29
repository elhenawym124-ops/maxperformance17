import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, ChevronLeft, ClipboardList, Clock, MessageSquare, PackageX, ShoppingCart, Truck } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { formatCount } from "./format";
import type { DashboardAttention } from "./types";

type Props = {
  attention?: DashboardAttention;
  /** Hides order and stock work from companies, or employees, without a store. */
  showCommerce: boolean;
  inboxPath: string | null;
};

const LATE_TO_SHIP_STATUSES = "CONFIRMED,READY_FOR_PROCESSING,PROCESSING,PREPARING,READY,READY_TO_SHIP,PACKAGED,STOCK_SHORTAGE";

const useLateTasks = () =>
  useQuery<number>({
    queryKey: ["dashboard-late-tasks"],
    queryFn: async () => {
      const response = await apiClient.get("/tasks/escalation/attention", { _skipErrorToast: true } as Record<string, unknown>);
      const payload = (response.data as { data?: { count?: number }; count?: number }) ?? {};
      return Number(payload.data?.count ?? payload.count ?? 0) || 0;
    },
    staleTime: 60_000,
    retry: false,
  }).data ?? 0;

export function AttentionList({ attention, showCommerce, inboxPath }: Props) {
  const { t: translate } = useTranslation();
  const t = translate as (key: string, options?: Record<string, unknown>) => string;
  const navigate = useNavigate();
  const lateTasks = useLateTasks();

  const waitingSince = (iso?: string | null): string | undefined => {
    if (!iso) return undefined;
    const hours = Math.floor((Date.now() - new Date(iso).getTime()) / 3_600_000);
    if (hours < 1) return undefined;
    return hours < 48
      ? t("companyDashboard.attention.oldestHours", { count: hours })
      : t("companyDashboard.attention.oldestDays", { count: Math.floor(hours / 24) });
  };

  const rows = [
    {
      id: "conversations", icon: MessageSquare, count: inboxPath ? attention?.conversations?.count : 0,
      href: inboxPath ?? "", note: waitingSince(attention?.conversations?.oldestAt), urgent: true,
    },
    { id: "pendingOrders", icon: ShoppingCart, count: showCommerce ? attention?.pendingOrders : 0, href: "/orders?status=PENDING", urgent: true },
    { id: "lateToShip", icon: Truck, count: showCommerce ? attention?.lateToShip : 0, href: `/orders?status=${LATE_TO_SHIP_STATUSES}`, urgent: true },
    { id: "lateTasks", icon: Clock, count: lateTasks, href: "/tasks", urgent: true },
    { id: "outOfStock", icon: PackageX, count: showCommerce ? attention?.outOfStock : 0, href: "/products?stock=out-of-stock" },
    { id: "lowStock", icon: ClipboardList, count: showCommerce ? attention?.lowStock : 0, href: "/products?stock=low-stock" },
  ].filter((row) => (row.count ?? 0) > 0);

  return (
    <section className="flex min-w-0 flex-col p-4 sm:p-5" aria-label={t("companyDashboard.attention.title")}>
      <h2 className="mb-2 text-sm font-semibold text-foreground">{t("companyDashboard.attention.title")}</h2>
      {rows.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 py-8 text-center text-sm text-muted-foreground">
          <CheckCircle2 className="size-6 text-success" aria-hidden />
          {t("companyDashboard.attention.empty")}
        </div>
      ) : (
        <ul className="-mx-2">
          {rows.map(({ id, icon: Icon, count, href, note, urgent }) => (
            <li key={id}>
              <button
                type="button"
                onClick={() => navigate(href)}
                className="flex min-h-12 w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-muted/50 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Icon className={`size-4 shrink-0 ${urgent ? "text-destructive" : "text-warning"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-foreground">{t(`companyDashboard.attention.${id}`)}</span>
                  {note && <span className="block text-[11px] text-muted-foreground">{note}</span>}
                </span>
                <span className="text-base font-bold tabular-nums text-foreground">{formatCount(count)}</span>
                <ChevronLeft className="size-4 shrink-0 text-muted-foreground ltr:rotate-180" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
