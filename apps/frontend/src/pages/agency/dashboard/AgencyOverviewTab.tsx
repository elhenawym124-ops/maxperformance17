import React from "react";
import {
  DollarSign,
  ExternalLink,
  Plus,
  Receipt,
  Sliders,
  TrendingUp,
  Users,
} from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../../../components/ui/card";
import { AgencyClient, AgencyClientRow, PRICING_MODEL_LABELS } from "./types";
import { formatNumber } from "./money";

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
    totalExpenses: number;
    totalProfit: number;
    profitMarginPct: number;
    forecastRevenue: number;
    forecastSpend: number;
    pacingNowPercent: number;
  };
  clientRows: AgencyClientRow[];
  clients: AgencyClient[];
  currency: string;
  budgetWarningPercent?: number;
  budgetCriticalPercent?: number;
  onNavigateToClients: () => void;
  onOpenNewClient: () => void;
}

export const AgencyOverviewTab: React.FC<AgencyOverviewTabProps> = ({
  overview,
  clientRows,
  clients,
  currency,
  budgetWarningPercent = 85,
  budgetCriticalPercent = 100,
  onNavigateToClients,
  onOpenNewClient,
}) => {
  const totalPacingPct =
    overview.totalBudget > 0
      ? Math.round((overview.totalSpend / overview.totalBudget) * 100)
      : 0;
  const totalPacingTone =
    totalPacingPct >= budgetCriticalPercent
      ? "bg-destructive/10 text-destructive border-destructive/30"
      : totalPacingPct >= budgetWarningPercent
        ? "bg-warning/10 text-warning border-warning/30"
        : "bg-info/10 text-info border-info/30";

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <Card className="border-border/60 bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[12px] sm:text-xs font-bold text-muted-foreground">
                عملاء الوكالة
              </p>
              <p className="text-xl sm:text-2xl font-black mt-0.5 text-foreground font-mono tabular-nums">
                {overview.totalClients}
              </p>
              <p className="text-[12px] sm:text-[12px] text-success font-bold mt-0.5 font-mono tabular-nums">
                {overview.activeClients} عميل نشط
              </p>
            </div>
            <div className="p-2 sm:p-2.5 bg-info/10 text-info rounded-xl w-fit">
              <Users className="size-4 sm:size-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[12px] sm:text-xs font-bold text-muted-foreground">
                أرباح الوكالة (الشهر)
              </p>
              <p className="text-xl sm:text-2xl font-black mt-0.5 text-success font-mono tabular-nums">
                {formatNumber(overview.totalAgencyRevenue)} {currency}
              </p>
              <p className="text-[12px] sm:text-[12px] text-muted-foreground mt-0.5">
                من كافة نماذج التسعير
              </p>
            </div>
            <div className="p-2 sm:p-2.5 bg-success/10 text-success rounded-xl w-fit">
              <DollarSign className="size-4 sm:size-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[12px] sm:text-xs font-bold text-muted-foreground">
                استهلاك الميزانيات
              </p>
              <p className="text-sm sm:text-xl font-black mt-0.5 text-primary break-words font-mono tabular-nums">
                {formatNumber(overview.totalSpend)} / {formatNumber(overview.totalBudget)}{" "}
                {currency}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[12px] sm:text-[12px] font-bold text-muted-foreground">
                  الإنفاق:
                </span>
                <Badge
                  variant="outline"
                  className={`text-[12px] font-black px-1.5 py-0 font-mono tabular-nums ${totalPacingTone}`}
                >
                  {totalPacingPct}%
                </Badge>
              </div>
            </div>
            <div className="p-2 sm:p-2.5 bg-primary/10 text-primary rounded-xl w-fit">
              <TrendingUp className="size-4 sm:size-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/60 backdrop-blur-xs shadow-xs">
          <CardContent className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-[12px] sm:text-xs font-bold text-muted-foreground">
                فواتير بانتظار التحصيل
              </p>
              <p className="text-xl sm:text-2xl font-black mt-0.5 text-warning font-mono tabular-nums">
                {formatNumber(overview.totalUncollected)} {currency}
              </p>
              <p className="text-[12px] sm:text-[12px] text-muted-foreground mt-0.5 font-mono tabular-nums">
                {overview.unpaidInvoicesCount} غير مسددة
              </p>
            </div>
            <div className="p-2 sm:p-2.5 bg-warning/10 text-warning rounded-xl w-fit">
              <Receipt className="size-4 sm:size-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* الربحية والتوقع + ترتيب العملاء بالهامش */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Card className="border-border/60 shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-black">ربحية الشهر</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 p-4 pt-0">
            <div>
              <p className="text-[11px] text-muted-foreground">الإيراد</p>
              <p className="font-mono text-[14px] font-bold tabular-nums">{formatNumber(overview.totalAgencyRevenue)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">المصروفات</p>
              <p className="font-mono text-[14px] font-bold tabular-nums">{formatNumber(overview.totalExpenses)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">صافي الربح</p>
              <p
                className={`font-mono text-[14px] font-bold tabular-nums ${
                  overview.totalProfit >= 0 ? "text-success" : "text-destructive"
                }`}
              >
                {formatNumber(overview.totalProfit)}
                <span className="ms-1 text-[11px] font-semibold text-muted-foreground">
                  ({overview.profitMarginPct}%)
                </span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-black">توقع نهاية الشهر</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2 p-4 pt-0">
            <div>
              <p className="text-[11px] text-muted-foreground">إيراد متوقع</p>
              <p className="font-mono text-[14px] font-bold tabular-nums">{formatNumber(overview.forecastRevenue)}</p>
            </div>
            <div>
              <p className="text-[11px] text-muted-foreground">إنفاق متوقع</p>
              <p className="font-mono text-[14px] font-bold tabular-nums">{formatNumber(overview.forecastSpend)}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {clientRows.length > 0 && (
        <Card className="border-border/60 shadow-xs">
          <CardHeader className="p-4 pb-2">
            <CardTitle className="text-sm font-black">أداء العملاء بالهامش والصحة</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-[12px]">
                <thead>
                  <tr className="border-y border-border/70 text-muted-foreground">
                    <th className="px-3 py-2 text-start font-semibold">العميل</th>
                    <th className="px-3 py-2 text-start font-semibold">إيراد</th>
                    <th className="px-3 py-2 text-start font-semibold">مصروف</th>
                    <th className="px-3 py-2 text-start font-semibold">هامش</th>
                    <th className="px-3 py-2 text-start font-semibold">وتيرة</th>
                    <th className="px-3 py-2 text-start font-semibold">هدف ROAS</th>
                    <th className="px-3 py-2 text-start font-semibold">صحة</th>
                  </tr>
                </thead>
                <tbody>
                  {clientRows.slice(0, 8).map((row) => (
                    <tr key={row.id} className="border-b border-border/50 last:border-0">
                      <td className="max-w-[180px] truncate px-3 py-2 font-semibold text-foreground">
                        {row.name}
                        {row.ownerName && (
                          <span className="ms-1 text-[11px] font-normal text-muted-foreground">{row.ownerName}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(row.revenue)}</td>
                      <td className="px-3 py-2 font-mono tabular-nums">{formatNumber(row.expenses)}</td>
                      <td
                        className={`px-3 py-2 font-mono font-bold tabular-nums ${
                          row.marginPct >= 0 ? "text-success" : "text-destructive"
                        }`}
                      >
                        {row.marginPct}%
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {row.budget > 0 ? `${row.pacingPct}%` : "—"}
                      </td>
                      <td className="px-3 py-2 font-mono tabular-nums">
                        {row.targets.roas ? (
                          <span className={row.targets.roasHit ? "text-success" : "text-destructive"}>
                            {row.targets.actualRoas.toFixed(2)} / {row.targets.roas}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex min-w-9 justify-center rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
                            row.healthScore >= 70
                              ? "bg-success/10 text-success"
                              : row.healthScore >= 40
                              ? "bg-warning/10 text-warning"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {row.healthScore}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Ad Spend Tracker */}
      <Card className="border-border/60 shadow-xs">
        <CardHeader className="p-4 sm:p-6 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base font-black flex items-center gap-2">
                <Sliders className="size-4 text-primary" />
                معدل استهلاك الميزانيات الإعلانية (Pacing)
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                متابعة الإنفاق الإعلاني الفعلي مقارنة بالميزانية المرصودة لتفادي تجاوز السقف الشهري
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onNavigateToClients}
              className="text-xs font-bold w-fit"
            >
              إدارة العملاء
              <ExternalLink className="size-3.5 me-1" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-4 sm:p-6 pt-0">
          {clients.length === 0 ? (
            <div className="text-center py-8 border border-dashed rounded-xl bg-muted/10 space-y-2">
              <Users className="size-8 mx-auto text-muted-foreground/40" />
              <p className="text-xs font-bold text-muted-foreground">
                لا يوجد عملاء مضافون حتى الآن
              </p>
              <Button
                size="sm"
                onClick={onOpenNewClient}
                className="mt-2 text-xs font-bold h-9"
              >
                <Plus className="size-3.5 ms-1" />
                إضافة أول عميل للوكالة
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {clients.slice(0, 5).map((c) => {
                const budget = Number(c.monthlyBudget) || 0;
                const spend = Number(c.currentSpend) || 0;
                const pct = budget > 0 ? Math.round((spend / budget) * 100) : 0;
                const isCritical = pct >= budgetCriticalPercent;
                const isOver = pct > 100;
                const isNear = pct >= budgetWarningPercent && !isCritical;

                return (
                  <div
                    key={c.id}
                    className="p-3 sm:p-3.5 rounded-xl border border-border/50 bg-background/50 space-y-2"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-black text-sm text-foreground">{c.name}</span>
                        <Badge
                          variant="outline"
                          className={`text-[12px] font-bold ${PRICING_MODEL_LABELS[c.pricingModel]?.badgeColor}`}
                        >
                          {PRICING_MODEL_LABELS[c.pricingModel]?.label || c.pricingModel}
                        </Badge>
                        {c.isOffPlatform && (
                          <Badge variant="secondary" className="text-[12px] font-medium">
                            خارج المنصة
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center justify-between sm:justify-end gap-2 font-bold font-mono tabular-nums">
                        <span className="text-muted-foreground">
                          <strong className="text-foreground">{formatNumber(spend)}</strong> /{" "}
                          {formatNumber(budget)} {currency}
                        </span>
                        <Badge
                          className={`text-[12px] font-black ${
                            isCritical
                              ? "bg-destructive text-white"
                              : isNear
                                ? "bg-warning text-warning-foreground"
                                : "bg-success text-white"
                          }`}
                        >
                          {pct}%
                        </Badge>
                      </div>
                    </div>
                    <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          isOver || isCritical
                            ? "bg-destructive"
                            : isNear
                              ? "bg-warning"
                              : "bg-success"
                        }`}
                        style={{ width: `${Math.min(pct, 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
