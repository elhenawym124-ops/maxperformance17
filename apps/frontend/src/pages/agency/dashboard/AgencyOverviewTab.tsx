import React from "react";
import {
  CheckCircle2,
  ChevronLeft,
  MessageCircle,
  Plus,
  Receipt,
  Users,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyClient, PRICING_MODEL_LABELS } from "./types";
import { AgencyTabId } from "./tabs";
import {
  AgencyEmptyState,
  AgencyStatStrip,
  AgencySurface,
  AgencySurfaceHeader,
} from "./ui/AgencySurface";

interface AgencyOverviewTabProps {
  overview: {
    totalClients: number;
    activeClients: number;
    totalBudget: number;
    totalSpend: number;
    totalRetainers: number;
    totalAgencyRevenue: number;
    unpaidInvoicesCount: number;
    totalUncollected: number;
    pendingApprovals: number;
    expectedPacingPercent: number;
    currentDay: number;
    daysInMonth: number;
  };
  clients: AgencyClient[];
  currency: string;
  onOpenNewClient: () => void;
  onNavigate: (tab: AgencyTabId) => void;
}

const percent = (value: number, total: number) => (total > 0 ? Math.round((value / total) * 100) : 0);

export const AgencyOverviewTab: React.FC<AgencyOverviewTabProps> = ({
  overview,
  clients,
  currency,
  onOpenNewClient,
  onNavigate,
}) => {
  const budgetUse = percent(overview.totalSpend, overview.totalBudget);
  const isOverBudget = overview.totalSpend > overview.totalBudget && overview.totalBudget > 0;

  return (
    <AgencySurface aria-label="نظرة عامة على الوكالة">
      <AgencyStatStrip
        items={[
          {
            label: "عملاء الوكالة",
            value: overview.totalClients,
            hint: `${overview.activeClients} نشط`,
          },
          {
            label: "أرباح الشهر",
            value: `${overview.totalAgencyRevenue.toLocaleString("en-US")} ${currency}`,
            tone: "success",
          },
          {
            label: "غير محصّل",
            value: `${overview.totalUncollected.toLocaleString("en-US")} ${currency}`,
            tone: overview.totalUncollected > 0 ? "warning" : "neutral",
            hint: `${overview.unpaidInvoicesCount} فاتورة`,
          },
          {
            label: "استهلاك الميزانية",
            value: `${budgetUse}%`,
            tone: isOverBudget ? "danger" : budgetUse > 85 ? "warning" : "primary",
            hint: `${overview.totalSpend.toLocaleString("en-US")} / ${overview.totalBudget.toLocaleString("en-US")}`,
          },
        ]}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x sm:rtl:divide-x-reverse divide-border/60 border-b border-border/60">
        <button
          type="button"
          onClick={() => onNavigate("invoices")}
          className="flex items-center gap-3 px-3.5 sm:px-5 py-3 text-start hover:bg-muted/30 transition-colors min-h-[52px]"
        >
          <Receipt className="size-4 text-warning shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold text-foreground">الفواتير المعلقة</span>
            <span className="block text-[11px] text-muted-foreground font-mono tabular-nums">
              {overview.unpaidInvoicesCount}
            </span>
          </span>
          <ChevronLeft className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate("approvals")}
          className="flex items-center gap-3 px-3.5 sm:px-5 py-3 text-start hover:bg-muted/30 transition-colors min-h-[52px]"
        >
          <CheckCircle2 className="size-4 text-primary shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold text-foreground">موافقات بانتظار العميل</span>
            <span className="block text-[11px] text-muted-foreground font-mono tabular-nums">
              {overview.pendingApprovals}
            </span>
          </span>
          <ChevronLeft className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onNavigate("clients")}
          className="flex items-center gap-3 px-3.5 sm:px-5 py-3 text-start hover:bg-muted/30 transition-colors min-h-[52px]"
        >
          <MessageCircle className="size-4 text-success shrink-0" aria-hidden="true" />
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold text-foreground">عقود الاشتراك الشهري</span>
            <span className="block text-[11px] text-muted-foreground font-mono tabular-nums">
              {overview.totalRetainers.toLocaleString("en-US")} {currency}
            </span>
          </span>
          <ChevronLeft className="size-4 text-muted-foreground shrink-0" aria-hidden="true" />
        </button>
      </div>

      <AgencySurfaceHeader
        title="استهلاك ميزانيات الحملات"
        count={clients.length}
        actions={
          <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
            يوم {overview.currentDay}/{overview.daysInMonth} · متوقع {overview.expectedPacingPercent}%
          </span>
        }
      />

      {clients.length === 0 ? (
        <AgencyEmptyState
          icon={<Users className="size-9" />}
          title="لا يوجد عملاء بعد"
          action={
            <Button onClick={onOpenNewClient} className="h-10 text-xs font-black">
              <Plus className="size-4 ms-1" />
              إضافة أول عميل
            </Button>
          }
        />
      ) : (
        <ul role="list" className="divide-y divide-border/60">
          {clients.slice(0, 6).map((client) => {
            const budget = Number(client.monthlyBudget) || 0;
            const spend = Number(client.currentSpend) || 0;
            const used = percent(spend, budget);
            const over = used > 100;
            const model = PRICING_MODEL_LABELS[client.pricingModel];
            return (
              <li key={client.id} className="px-3.5 sm:px-5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-black text-foreground truncate">
                      {client.name}
                    </span>
                    <span className="hidden sm:inline text-[10px] font-bold text-muted-foreground bg-muted/50 rounded px-1.5 py-0.5 whitespace-nowrap">
                      {model?.label || client.pricingModel}
                    </span>
                    {client.isOffPlatform && (
                      <span className="text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                        خارج المنصة
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums font-black shrink-0 ${
                      over ? "text-destructive" : used > 85 ? "text-warning" : "text-success"
                    }`}
                  >
                    {used}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      over ? "bg-destructive" : used > 85 ? "bg-warning" : "bg-success"
                    }`}
                    style={{ width: `${Math.min(used, 100)}%` }}
                  />
                </div>
                <p className="text-[11px] font-mono tabular-nums text-muted-foreground">
                  {spend.toLocaleString("en-US")} / {budget.toLocaleString("en-US")} {currency}
                </p>
              </li>
            );
          })}
        </ul>
      )}

      {clients.length > 6 && (
        <button
          type="button"
          onClick={() => onNavigate("clients")}
          className="w-full min-h-[44px] px-5 py-3 text-xs font-bold text-primary hover:bg-muted/30 transition-colors border-t border-border/60"
        >
          عرض كل العملاء ({clients.length})
        </button>
      )}
    </AgencySurface>
  );
};
