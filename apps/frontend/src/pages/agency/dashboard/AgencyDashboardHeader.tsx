import React from "react";
import {
  AlertCircle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  FileText,
  History,
  LayoutGrid,
  Palette,
  Plus,
  Receipt,
  RefreshCw,
  Users,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyTabId } from "./tabs";

interface AgencyDashboardHeaderProps {
  appInactiveNotice: string | null;
  loading: boolean;
  activeTab: AgencyTabId;
  monthLabel: string;
  clientsCount: number;
  approvalsCount: number;
  unpaidInvoicesCount: number;
  proposalsCount: number;
  activityCount: number;
  onRefresh: () => void;
  onOpenNewClient: () => void;
  onTabChange: (tab: AgencyTabId) => void;
  onNavigateToMarketplace: () => void;
}

type TabMeta = {
  id: AgencyTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: "clients" | "proposals" | "invoices" | "approvals" | "activity";
  urgent?: boolean;
};

const TABS: TabMeta[] = [
  { id: "overview", label: "نظرة عامة", icon: BarChart3 },
  { id: "proposals", label: "العروض", icon: FileText, count: "proposals" },
  { id: "clients", label: "العملاء", icon: Users, count: "clients" },
  { id: "invoices", label: "الفواتير", icon: Receipt, count: "invoices", urgent: true },
  { id: "approvals", label: "الموافقات", icon: CheckCircle2, count: "approvals" },
  { id: "activity", label: "السجل", icon: History, count: "activity" },
  { id: "suite", label: "الأدوات", icon: LayoutGrid },
  { id: "visual-identity", label: "الهوية", icon: Palette },
];

export const AgencyDashboardHeader: React.FC<AgencyDashboardHeaderProps> = ({
  appInactiveNotice,
  loading,
  activeTab,
  monthLabel,
  clientsCount,
  approvalsCount,
  unpaidInvoicesCount,
  proposalsCount,
  activityCount,
  onRefresh,
  onOpenNewClient,
  onTabChange,
  onNavigateToMarketplace,
}) => {
  const counts: Record<string, number> = {
    clients: clientsCount,
    proposals: proposalsCount,
    invoices: unpaidInvoicesCount,
    approvals: approvalsCount,
    activity: activityCount,
  };

  return (
    <div className="space-y-3">
      {appInactiveNotice && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-warning/30 bg-warning/10 p-3.5 text-warning">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="size-5 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm font-black leading-6">
              {appInactiveNotice}
            </p>
          </div>
          <Button
            size="sm"
            onClick={onNavigateToMarketplace}
            className="h-9 text-xs font-bold shrink-0 w-full sm:w-auto bg-warning text-warning-foreground hover:bg-warning/90"
          >
            تفعيل من المتجر
          </Button>
        </div>
      )}

      <div className="border-b border-border/60">
        <div className="flex items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="grid place-items-center size-10 rounded-xl bg-primary/10 text-primary shrink-0">
              <Briefcase className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-foreground leading-tight">
                إدارة الوكالة
              </h1>
              <p className="text-[11px] font-mono tabular-nums text-muted-foreground mt-0.5">
                {monthLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
              aria-label="تحديث البيانات"
              className="h-10 sm:h-9 w-10 sm:w-auto px-0 sm:px-3 font-bold active:scale-[0.97]"
            >
              <RefreshCw
                className={`size-4 sm:size-3.5 sm:ms-1.5 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">تحديث</span>
            </Button>
            <Button
              onClick={onOpenNewClient}
              className="h-10 sm:h-9 px-3 text-xs font-black active:scale-[0.97]"
            >
              <Plus className="size-4 ms-1" aria-hidden="true" />
              عميل جديد
            </Button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="أقسام الوكالة"
          className="-mx-3 px-3 sm:mx-0 sm:px-0 flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {TABS.map((tab) => {
            const active = tab.id === activeTab;
            const count = tab.count ? counts[tab.count] : undefined;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`agency-panel-${tab.id}`}
                onClick={() => onTabChange(tab.id)}
                className={`relative shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs sm:text-sm font-bold border-b-2 -mb-px transition-colors ${
                  active
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-4" />
                <span>{tab.label}</span>
                {count !== undefined && count > 0 && (
                  <span
                    className={`hidden sm:inline font-mono text-[10px] tabular-nums px-1.5 rounded-full ${
                      tab.urgent
                        ? "bg-warning/15 text-warning"
                        : active
                          ? "bg-primary/10 text-primary"
                          : "bg-muted/60 text-muted-foreground"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
