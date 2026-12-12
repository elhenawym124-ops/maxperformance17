import React from "react";
import { AlertTriangle, ArrowLeft, BarChart3, CheckCircle2, Clock3, FileText, Inbox } from "lucide-react";
import { formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";

export interface OverviewPerformance {
  spend: number;
  sales: number;
  orders: number;
  roas: number;
  cpa: number;
  aov: number;
}

interface Props {
  currency?: string;
  performance: OverviewPerformance;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  pendingApprovals: number;
  lastSyncedAt?: string;
  onOpenTab: (tab: "account" | "performance" | "report" | "approvals") => void;
}

const Kpi: React.FC<{ label: string; value: string; sub?: string; tone?: string }> = ({
  label,
  value,
  sub,
  tone = "text-foreground",
}) => (
  <div className="bg-card px-3 py-2.5">
    <p className="text-[12px] text-muted-foreground">{label}</p>
    <p className={`mt-0.5 text-[16px] font-bold tabular-nums ${tone}`}>{value}</p>
    {sub && <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">{sub}</p>}
  </div>
);

type AlertTone = "warning" | "primary" | "success" | "muted";

const ALERT_TONE: Record<AlertTone, { box: string; icon: string; Icon: React.ElementType }> = {
  warning: { box: "text-warning", icon: "text-warning", Icon: AlertTriangle },
  primary: { box: "text-primary", icon: "text-primary", Icon: Inbox },
  success: { box: "text-success", icon: "text-success", Icon: CheckCircle2 },
  muted: { box: "text-muted-foreground", icon: "text-muted-foreground", Icon: Clock3 },
};

export const ClientOverviewTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  performance,
  totalAmount,
  paidAmount,
  remainingAmount,
  pendingApprovals,
  lastSyncedAt,
  onOpenTab,
}) => {
  const advance = Math.max(0, paidAmount - totalAmount);

  const alerts: Array<{
    key: string;
    tone: AlertTone;
    text: string;
    action: string;
    tab: "account" | "performance" | "report" | "approvals";
  }> = [];

  if (remainingAmount > 0) {
    alerts.push({
      key: "due",
      tone: "warning",
      text: `فاتورة الشهر لسه عليها ${formatNumber(remainingAmount)} ${currency}`,
      action: "افتح الفاتورة",
      tab: "account",
    });
  }
  if (pendingApprovals > 0) {
    alerts.push({
      key: "approvals",
      tone: "primary",
      text: `${formatNumber(pendingApprovals)} موافقة مستنية قرار`,
      action: "راجع الموافقات",
      tab: "approvals",
    });
  }
  if (advance > 0) {
    alerts.push({
      key: "advance",
      tone: "success",
      text: `العميل دافع زيادة ${formatNumber(advance)} ${currency} — رصيد دائن للشهر الجاي`,
      action: "تفاصيل التحصيل",
      tab: "account",
    });
  }
  if (!lastSyncedAt) {
    alerts.push({
      key: "sync",
      tone: "muted",
      text: "مفيش مزامنة بيانات من ميتا لسه — أرقام الأداء من إدخال يدوي",
      action: "بيانات الأداء",
      tab: "performance",
    });
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-lg border border-border/70 bg-card">
        <header className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
          <h2 className="text-[13px] font-bold text-foreground">محتاج انتباهك</h2>
          {alerts.length > 0 && (
            <span className="text-[11px] text-muted-foreground tabular-nums">{formatNumber(alerts.length)} بند</span>
          )}
        </header>
        {alerts.length === 0 ? (
          <p className="flex items-center gap-2 px-3 py-3 text-[12px] text-muted-foreground">
            <CheckCircle2 className="size-4 text-success" aria-hidden />
            مفيش حاجة متأخرة الشهر ده.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {alerts.map((alert) => {
              const tone = ALERT_TONE[alert.tone];
              return (
                <li key={alert.key} className="flex items-center justify-between gap-2 px-3 py-2">
                  <p className={`flex min-w-0 items-center gap-2 text-[12px] font-medium ${tone.box}`}>
                    <tone.Icon className={`size-3.5 shrink-0 ${tone.icon}`} aria-hidden />
                    <span className="min-w-0">{alert.text}</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenTab(alert.tab)}
                    className="shrink-0 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
                  >
                    {alert.action}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[13px] font-bold text-foreground">
            <BarChart3 className="size-4 text-muted-foreground" aria-hidden />
            أداء الإعلانات
          </h2>
          <button
            type="button"
            onClick={() => onOpenTab("performance")}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-semibold text-primary transition-colors hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring"
          >
            كل الأيام
            <ArrowLeft className="size-3.5" aria-hidden />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70 sm:grid-cols-3 lg:grid-cols-6">
          <Kpi label="إنفاق إعلاني" value={`${formatNumber(performance.spend)} ${currency}`} />
          <Kpi label="المبيعات" value={`${formatNumber(performance.sales)} ${currency}`} />
          <Kpi label="الطلبات" value={formatNumber(performance.orders)} />
          <Kpi label="ROAS" value={performance.roas ? String(performance.roas) : "—"} sub="مبيعات ÷ إنفاق" />
          <Kpi label="تكلفة الطلب" value={performance.cpa ? formatNumber(performance.cpa) : "—"} />
          <Kpi label="متوسط الطلب" value={performance.aov ? formatNumber(performance.aov) : "—"} />
        </div>
      </section>

      {totalAmount > 0 && (
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <FileText className="size-3.5" aria-hidden />
          أرقام الحساب من كشف فواتير الشهر — التفاصيل في تاب «الحساب».
        </p>
      )}
    </div>
  );
};
