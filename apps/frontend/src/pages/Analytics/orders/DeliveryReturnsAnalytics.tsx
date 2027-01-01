// Logistics Operations & Delivery-Returns Cockpit v2.2 - Linear Chassis
import React, { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Truck,
  Building2,
  MapPin,
  AlertCircle,
  Package,
  Download,
  Search,
  PieChart as PieChartIcon,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { PieChart, Pie, Cell, Tooltip } from "recharts";
import DeferredResponsiveContainer from "../../../components/ui/DeferredResponsiveContainer";
import analyticsService from "../../../services/analyticsService";
import PeriodSelector, { PeriodKey, PeriodRange } from "../../../components/common/PeriodSelector";
import { DeliveryReturnsKpis, LogisticsSummary } from "./deliveryReturns/DeliveryReturnsKpis";
import { DeliveryReturnsBranchesTable, BranchPerformance } from "./deliveryReturns/DeliveryReturnsBranchesTable";
import { DeliveryReturnsGovTable, GovernoratePerformance } from "./deliveryReturns/DeliveryReturnsGovTable";
import { DeliveryReturnsReasonsCard, ReturnReasonStat, RestockStatus } from "./deliveryReturns/DeliveryReturnsReasonsCard";
import { DeliveryReturnsProductsTable, TopReturnedProduct } from "./deliveryReturns/DeliveryReturnsProductsTable";
import {
  DeliveryReturnsConfirmationTable,
  orderConfirmationSourceRows,
  type ConfirmationSourceAnalyticsRow,
  type ConfirmationAnalyticsSummary,
} from "./deliveryReturns/DeliveryReturnsConfirmationTable";
import { getConfirmationSourceLabel } from "../../orders/confirmationSource";
import { Card } from "../../../components/ui/card";
import { Button } from "../../../components/ui/button";

type ActiveTab = "overview" | "carriers" | "confirmation" | "branches" | "governorates" | "reasons" | "products";

interface DeliveryReturnsLogisticsData {
  summary: LogisticsSummary;
  carriers: BranchPerformance[];
  branches: BranchPerformance[];
  governorates: GovernoratePerformance[];
  returnReasons: ReturnReasonStat[];
  restockStatus: RestockStatus;
  topReturnedProducts: TopReturnedProduct[];
  confirmationSources?: ConfirmationSourceAnalyticsRow[];
  confirmationSummary?: ConfirmationAnalyticsSummary;
}

interface ApiResponse {
  success: boolean;
  data?: DeliveryReturnsLogisticsData;
  message?: string;
}

const DeliveryReturnsAnalytics: React.FC = () => {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [range, setRange] = useState<PeriodRange | null>(null);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");

  useEffect(() => {
    if (!range) return;
    const params: Record<string, string> = {
      period: range.period,
      ...(range.startDate ? { startDate: range.startDate } : {}),
      ...(range.endDate ? { endDate: range.endDate } : {}),
    };
    setSearchParams(params, { replace: true });
  }, [range, setSearchParams]);

  const query = useQuery({
    queryKey: ["analytics", "delivery-returns-logistics", range?.period, range?.startDate, range?.endDate],
    queryFn: (): Promise<ApiResponse> =>
      analyticsService.getDeliveryReturnsLogisticsAnalytics(range?.period, range?.startDate, range?.endDate) as Promise<ApiResponse>,
    select: (res): DeliveryReturnsLogisticsData | null => (res?.success && res?.data ? res.data : null),
    staleTime: 60_000,
    enabled: Boolean(range),
  });

  const data = query.data;
  const summary = data?.summary;
  const carriers = data?.carriers ?? [];
  const branches = data?.branches ?? [];
  const governorates = data?.governorates ?? [];
  const returnReasons = data?.returnReasons ?? [];
  const restockStatus = data?.restockStatus ?? { restockedCount: 0, pendingWithCarrierCount: 0, restockedValue: 0, pendingCarrierValue: 0, stockRecoveryRate: 0 };
  const topReturnedProducts = data?.topReturnedProducts ?? [];
  const confirmationSources = useMemo(
    () => orderConfirmationSourceRows(data?.confirmationSources),
    [data?.confirmationSources],
  );
  const confirmationSummary = data?.confirmationSummary;

  const compositionData = useMemo(() => {
    if (!summary || summary.totalShipped <= 0) return [];
    return [
      { key: "delivered", name: t("deliveryReturnsReport.delivered", "تم التسليم"), value: summary.deliveredOrders, color: "var(--color-success)" },
      { key: "returned", name: t("deliveryReturnsReport.returned", "مرتجع"), value: summary.returnedOrders, color: "var(--color-warning)" },
      { key: "inTransit", name: t("deliveryReturnsReport.inTransit", "في الطريق"), value: summary.inTransitOrders, color: "var(--color-info)" },
    ].filter((d) => d.value > 0);
  }, [summary, t]);

  const handleExport = () => {
    if (!data) return;
    if (activeTab === "confirmation") {
      if (confirmationSources.length === 0) return;
      const rows = confirmationSources.map((r) => {
        const hasFinished = (r.delivered || 0) + (r.returned || 0) > 0;
        return {
          المصدر: getConfirmationSourceLabel(r.key, t),
          الطلبات: r.totalOrders,
          اتلغى_قبل_الشحن: r.cancelledBeforeShipping,
          اتشحن: r.totalShipped,
          اتسلم: r.delivered,
          مرتجع: r.returned,
          في_الطريق: r.inTransit,
          نسبة_الحسم_التسليم: hasFinished ? `${r.deliveryRate}%` : "—",
          نسبة_المرتجع: hasFinished ? `${r.returnRate}%` : "—",
          المحصل: r.codCollected,
          خسارة_الشحن: r.lostShipping,
        };
      });
      const headers = Object.keys(rows[0]!);
      const csv = [headers.join(","), ...rows.map((r: any) => headers.map((h) => JSON.stringify(r[h] ?? "")).join(","))].join("\n");
      const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `delivery-returns-confirmation-${range?.period || "30"}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const source = activeTab === "carriers" ? carriers : branches;
    if (source.length === 0) return;
    const rows = source.map((b) => ({
      [activeTab === "carriers" ? "شركة_الشحن" : "الفرع"]: b.name,
      إجمالي_المشحون: b.totalShipped,
      تم_التسليم: b.delivered,
      مرتجع: b.returned,
      في_الطريق: b.inTransit,
      نسبة_الحسم: `${b.deliveryRate}%`,
      نسبة_المرتجع: `${b.returnRate}%`,
      نقد_محصل: b.codCollected,
    }));
    const headers = Object.keys(rows[0]!);
    const csv = [headers.join(","), ...rows.map((r: any) => headers.map((h) => JSON.stringify(r[h] ?? "")).join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `delivery-returns-${activeTab === "carriers" ? "carriers" : "branches"}-${range?.period || "30"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportDisabled =
    activeTab === "confirmation"
      ? confirmationSources.length === 0
      : (activeTab === "carriers" ? carriers : branches).length === 0;

  return (
    <div className="space-y-4 min-w-0 max-w-full" dir="rtl">
      {/* Control Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border/70 rounded-xl px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary border border-primary/20">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground">
              {t("deliveryReturnsReport.title", "إحصائيات الشحن والمرتجعات اللوجستية")}
            </h1>
            <p className="text-xs text-muted-foreground">
              {t("deliveryReturnsReport.subtitle", "أداء شركات الشحن، نسب الإرجاع والتسليم، وتغطية المحافظات")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <PeriodSelector
            initialPeriod={(searchParams.get("period") as PeriodKey) || "30"}
            initialStartDate={searchParams.get("startDate") || ""}
            initialEndDate={searchParams.get("endDate") || ""}
            onRangeChange={setRange}
          />
          <Button variant="outline" size="sm" onClick={handleExport} disabled={exportDisabled} className="h-8 px-2.5 gap-1.5 text-xs font-mono border-border/70">
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => query.refetch()} disabled={query.isFetching} className="h-8 gap-1.5 text-xs font-mono border-border/70">
            <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin text-primary" : ""}`} />
            تحديث
          </Button>
        </div>
      </div>

      {query.isError && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{t("deliveryReturnsReport.fetchError", "تعذر جلب بيانات الشحن")}</span>
          </div>
          <Button variant="outline" size="sm" onClick={() => query.refetch()} className="h-7 text-xs border-destructive/30">إعادة المحاولة</Button>
        </div>
      )}

      {/* Logistics KPIs Ribbon */}
      <DeliveryReturnsKpis summary={summary} />

      {/* Surface Chassis with Tabs */}
      <Card className="border-border/70 bg-card overflow-hidden shadow-sm min-w-0 max-w-full">
        <div className="p-3 border-b border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/20 min-w-0">
          <div className="inline-flex max-w-full items-center rounded-lg bg-muted/50 p-1 border border-border/70 text-xs overflow-x-auto">
            <button onClick={() => setActiveTab("overview")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "overview" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <PieChartIcon className="h-3.5 w-3.5 text-primary" />
              نظرة عامة
            </button>
            <button onClick={() => setActiveTab("carriers")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "carriers" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <Truck className="h-3.5 w-3.5 text-primary" />
              شركات الشحن ({carriers.length})
            </button>
            <button onClick={() => setActiveTab("confirmation")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "confirmation" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              {t("deliveryReturnsReport.confirmationSourceTab", "مصدر التأكيد")} ({confirmationSources.length})
            </button>
            <button onClick={() => setActiveTab("branches")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "branches" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <Building2 className="h-3.5 w-3.5 text-primary" />
              الفروع ({branches.length})
            </button>
            <button onClick={() => setActiveTab("governorates")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "governorates" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <MapPin className="h-3.5 w-3.5 text-warning" />
              المحافظات ({governorates.length})
            </button>
            <button onClick={() => setActiveTab("reasons")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "reasons" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <AlertCircle className="h-3.5 w-3.5 text-destructive" />
              أسباب الارتجاع ({returnReasons.length})
            </button>
            <button onClick={() => setActiveTab("products")} className={`px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${activeTab === "products" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
              <Package className="h-3.5 w-3.5 text-success" />
              المنتجات ({topReturnedProducts.length})
            </button>
          </div>

          {activeTab !== "overview" && (
            <div className="relative max-w-xs w-full">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="بحث في النتائج…" className="w-full ps-8 pe-3 py-1.5 text-xs bg-card border border-border/70 rounded-md outline-none focus:ring-1 focus:ring-primary text-foreground font-mono" />
            </div>
          )}
        </div>

        <div className="p-4 min-w-0">
          {activeTab === "overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-muted/15 rounded-xl p-3.5 border border-border/70 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-0.5">
                      <h4 className="text-xs font-semibold text-foreground">توزيع الشحنات</h4>
                      <span className="text-[10px] font-mono font-medium text-primary bg-primary/10 px-1.5 py-0.5 rounded border border-primary/20 tabular-nums">{summary?.totalShipped ?? 0} مشحون</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mb-2">نسب التسليم والارتجاع الإجمالية</p>
                  </div>
                  <div className="h-44 min-w-0">
                    <DeferredResponsiveContainer width="100%" height="100%" minWidth={0}>
                      <PieChart>
                        <Pie data={compositionData} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={70} paddingAngle={3} strokeWidth={0}>
                          {compositionData.map((entry) => (<Cell key={entry.key} fill={entry.color} />))}
                        </Pie>
                        <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "8px", fontSize: "12px", color: "hsl(var(--foreground))" }} />
                      </PieChart>
                    </DeferredResponsiveContainer>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-1 pt-2 border-t border-border/50 text-[11px]">
                    {compositionData.map((d) => {
                      const pctOfShipped = summary?.totalShipped ? Math.round((d.value / summary.totalShipped) * 1000) / 10 : 0;
                      return (
                        <div key={d.key} className="text-center">
                          <div className="flex items-center justify-center gap-1">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                            <span className="text-muted-foreground truncate text-[10px]">{d.name}</span>
                          </div>
                          <p className="font-mono font-bold text-foreground mt-0.5 tabular-nums text-xs">{d.value.toLocaleString()}</p>
                          <span className="font-mono text-[10px] text-muted-foreground tabular-nums">{pctOfShipped}%</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="lg:col-span-2">
                  <DeliveryReturnsReasonsCard reasons={returnReasons} restock={restockStatus} />
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-foreground">أداء شركات الشحن (أبرز النتائج)</h4>
                    <button onClick={() => setActiveTab("carriers")} className="text-xs text-primary hover:underline font-mono">
                      عرض كل الشركات ({carriers.length})
                    </button>
                  </div>
                  <DeliveryReturnsBranchesTable branches={carriers.slice(0, 5)} search="" firstColumnLabel="شركة الشحن" />
                </div>
                {branches.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h4 className="text-xs font-semibold text-foreground">أداء فروع الشحن (أبرز النتائج)</h4>
                      <button onClick={() => setActiveTab("branches")} className="text-xs text-primary hover:underline font-mono">
                        عرض كل الفروع ({branches.length})
                      </button>
                    </div>
                    <DeliveryReturnsBranchesTable branches={branches.slice(0, 5)} search="" />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === "carriers" && <DeliveryReturnsBranchesTable branches={carriers} search={search} firstColumnLabel="شركة الشحن" />}
          {activeTab === "confirmation" && (
            <DeliveryReturnsConfirmationTable
              rows={confirmationSources}
              summary={confirmationSummary}
              search={search}
            />
          )}
          {activeTab === "branches" && <DeliveryReturnsBranchesTable branches={branches} search={search} />}
          {activeTab === "governorates" && <DeliveryReturnsGovTable governorates={governorates} search={search} />}
          {activeTab === "reasons" && <DeliveryReturnsReasonsCard reasons={returnReasons} restock={restockStatus} />}
          {activeTab === "products" && <DeliveryReturnsProductsTable products={topReturnedProducts} search={search} />}
        </div>
      </Card>
    </div>
  );
};

export default DeliveryReturnsAnalytics;
