import React from "react";
import {
  Activity,
  AlertCircle,
  Archive,
  BarChart3,
  Briefcase,
  CheckCircle2,
  FileText,
  Layers,
  Palette,
  Plus,
  Receipt,
  RefreshCw,
  Settings2,
  Users,
} from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";

interface AgencyDashboardHeaderProps {
  appInactiveNotice: string | null;
  loading: boolean;
  activeTab: string;
  clientsCount: number;
  approvalsCount: number;
  unpaidInvoicesCount: number;
  proposalsCount?: number;
  onRefresh: () => void;
  onOpenNewClient: () => void;
  onTabChange: (tab: string) => void;
  onNavigateToMarketplace: () => void;
}

type TabKey =
  | "overview"
  | "proposals"
  | "clients"
  | "playbooks"
  | "invoices"
  | "approvals"
  | "activity"
  | "archive"
  | "suite"
  | "visual-identity"
  | "settings";

const TABS: Array<{
  key: TabKey;
  label: string;
  icon: React.ElementType;
  count?: "clients" | "approvals";
  dot?: boolean;
  warning?: boolean;
}> = [
  { key: "overview", label: "نظرة عامة", icon: BarChart3 },
  { key: "proposals", label: "عروض وخطط النمو", icon: FileText },
  { key: "clients", label: "العملاء والأسعار", icon: Users, count: "clients" },
  { key: "playbooks", label: "القوالب", icon: Layers },
  { key: "invoices", label: "الفواتير والأرباح", icon: Receipt, dot: true },
  { key: "approvals", label: "الموافقات", icon: CheckCircle2, count: "approvals" },
  { key: "activity", label: "سجل النشاط", icon: Activity },
  { key: "archive", label: "الأرشيف", icon: Archive },
  { key: "suite", label: "الأدوات المتكاملة", icon: Briefcase },
  { key: "visual-identity", label: "الهوية البصرية", icon: Palette, warning: true },
  { key: "settings", label: "الإعدادات", icon: Settings2 },
];

export const AgencyDashboardHeader: React.FC<AgencyDashboardHeaderProps> = ({
  appInactiveNotice,
  loading,
  activeTab,
  clientsCount,
  approvalsCount,
  unpaidInvoicesCount,
  onRefresh,
  onOpenNewClient,
  onTabChange,
  onNavigateToMarketplace,
}) => {
  const stripRef = React.useRef<HTMLDivElement>(null);

  // على الموبايل الشريط بيتزحلق: خلّي التاب النشط ظاهر بالكامل بدل ما يبقى مقصوص.
  // ResizeObserver لازم لأن الشريط بياخد عرضه الحقيقي بعد تحميل الهيكل.
  React.useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;

    const centerActive = () => {
      if (strip.scrollWidth <= strip.clientWidth + 1) return;
      const active = strip.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;

      // scrollIntoView("nearest") بيعتبر الجزء الظاهر كفاية، فبنزحلق بالحساب
      // عشان آخر تاب (الإعدادات) يبان بالكامل وميتقصّش من حافة الشريط.
      const stripRect = strip.getBoundingClientRect();
      const activeRect = active.getBoundingClientRect();
      if (activeRect.left < stripRect.left) {
        strip.scrollLeft -= stripRect.left - activeRect.left + 8;
      } else if (activeRect.right > stripRect.right) {
        strip.scrollLeft += activeRect.right - stripRect.right + 8;
      }
    };

    const frame = window.setTimeout(centerActive, 150);
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(centerActive) : null;
    observer?.observe(strip);

    return () => {
      window.clearTimeout(frame);
      observer?.disconnect();
    };
  }, [activeTab, loading, clientsCount, approvalsCount, unpaidInvoicesCount]);

  const counts: Record<string, number> = {
    clients: clientsCount,
    approvals: approvalsCount,
  };

  return (
    <div className="space-y-3">
      {appInactiveNotice && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-xl border border-warning/30 bg-warning/10 p-3.5 text-warning sm:flex-row sm:items-center sm:p-4">
          <div className="flex items-start gap-3 sm:items-center">
            <div className="mt-0.5 shrink-0 rounded-lg bg-warning/20 p-2 text-warning sm:mt-0">
              <AlertCircle className="size-5" />
            </div>
            <div>
              <h3 className="text-[13px] font-bold">{appInactiveNotice}</h3>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                فعّل تطبيق الوكالة من متجر التطبيقات للبدء.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            className="h-9 w-full shrink-0 text-[12px] font-bold sm:w-auto"
            onClick={onNavigateToMarketplace}
          >
            تفعيل التطبيق من المتجر
          </Button>
        </div>
      )}

      <div className="space-y-3 border-b border-border/70 pb-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="shrink-0 rounded-lg border border-primary/20 bg-primary/10 p-2 text-primary">
              <Briefcase className="size-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight sm:text-xl">إدارة الوكالة</h1>
                <Badge
                  variant="secondary"
                  className="border border-primary/20 bg-primary/10 px-1.5 py-0 text-[12px] font-bold text-primary"
                >
                  محرك الوكالات الاحترافي 2026
                </Badge>
              </div>
              {/* عدّادات التنقّل على الديسكتوب — التنقّل نفسه في القائمة الجانبية */}
              <p className="mt-0.5 hidden items-center gap-1.5 text-[12px] text-muted-foreground lg:flex">
                <span>
                  <span className="font-bold tabular-nums text-foreground">{clientsCount}</span> عميل
                </span>
                <span className="text-border">·</span>
                <span>
                  <span className="font-bold tabular-nums text-foreground">{approvalsCount}</span> موافقة
                </span>
                {unpaidInvoicesCount > 0 && (
                  <>
                    <span className="text-border">·</span>
                    <span className="text-warning">
                      <span className="font-bold tabular-nums">{unpaidInvoicesCount}</span> فاتورة غير مسددة
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={onRefresh}
              disabled={loading}
              className="h-10 shrink-0 px-3 font-bold sm:h-9"
              title="تحديث البيانات"
            >
              <RefreshCw className={`me-1.5 size-3.5 ${loading ? "animate-spin" : ""}`} />
              تحديث
            </Button>
            <Button
              onClick={onOpenNewClient}
              className="h-10 flex-1 px-4 text-[13px] font-bold sm:h-9 sm:flex-initial"
            >
              <Plus className="me-1.5 size-4" />
              إضافة عميل جديد
            </Button>
          </div>
        </div>

        {/* التنقّل: سكرول على الموبايل، والتافات تلتف على الديسكتوب بدل ما تتقص */}
        {/* التنقّل: القائمة الجانبية على الديسكتوب (≥1024) — الشريط ده للموبايل/التابلت فقط */}
        <div className="relative -mx-3 px-3 sm:mx-0 sm:px-0 lg:hidden">
          <div
            ref={stripRef}
            className="no-scrollbar mt-1 flex items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible"
          >
            {TABS.map(({ key, label, icon: Icon, count, dot, warning }) => {
              const isActive = activeTab === key;
              const base =
                "min-h-[44px] shrink-0 rounded-lg px-3 py-2 text-[12px] font-bold transition-colors flex items-center gap-2";
              const activeClass = warning
                ? "bg-warning text-warning-foreground"
                : "bg-primary text-primary-foreground";
              const idleClass = "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground";
              const badge = count !== undefined ? counts[count] : undefined;

              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onTabChange(key)}
                  aria-current={isActive ? "page" : undefined}
                  className={`${base} ${isActive ? activeClass : idleClass}`}
                >
                  <Icon className={`size-4 ${warning && !isActive ? "text-warning" : ""}`} />
                  <span>{label}</span>
                  {badge !== undefined && badge > 0 && (
                    <span
                      className={`rounded-full px-1.5 text-[11px] font-bold tabular-nums ${
                        isActive ? "bg-card/25 text-white" : "bg-muted-foreground/15 text-muted-foreground"
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                  {dot && unpaidInvoicesCount > 0 && (
                    <span className="size-1.5 rounded-full bg-warning" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
