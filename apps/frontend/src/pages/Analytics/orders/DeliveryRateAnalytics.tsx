import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Truck,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  MapPin,
  Building2,
} from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import ResponsiveContainer from "../../../components/ui/DeferredResponsiveContainer";
import analyticsService from "../../../services/analyticsService";
import PeriodSelector, { PeriodRange } from "../../../components/common/PeriodSelector";
import { Card, CardContent } from "../../../components/ui/card";
import { Button } from "../../../components/ui/button";
import {
  shippingReportsService,
  ShippingCompanyRow,
} from "../../../services/shippingReportsService";

interface DeliverySummary {
  totalOrders: number;
  deliveredOrders: number;
  shippedOrders: number;
  cancelledOrders: number;
  returnedOrders: number;
  deliveryRate: string | number;
  failureRate: string | number;
  pendingOrders: number;
}

interface DeliveryStats {
  summary: DeliverySummary;
  regionPerformance: Array<{
    name: string;
    total: number;
    delivered: number;
    cancelled: number;
    returned: number;
    deliveryRate: string | number;
  }>;
}

const num = (value: string | number | null | undefined) => Number(value) || 0;

const DeliveryRateAnalytics: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<PeriodRange | null>(null);
  const [stats, setStats] = useState<DeliveryStats | null>(null);
  const [carriers, setCarriers] = useState<ShippingCompanyRow[]>([]);

  const fetchData = useCallback(async () => {
    if (!range) return;
    try {
      setLoading(true);
      const [res, carrierRes] = await Promise.all([
        analyticsService.getDeliveryRateAnalytics(range.period, range.startDate, range.endDate),
        shippingReportsService.getByShippingCompany({
          from: range.startDate || undefined,
          to: range.endDate || undefined,
        }),
      ]);
      const rateRes = res as { success?: boolean; data?: DeliveryStats };
      setStats(rateRes.success && rateRes.data ? rateRes.data : null);
      setCarriers(carrierRes?.rows || []);
    } catch (err) {
      console.error("DeliveryRateAnalytics error:", err);
      setStats(null);
      setCarriers([]);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    if (range) fetchData();
  }, [range, fetchData]);

  const summary = stats?.summary;
  const regions = (stats?.regionPerformance || []).map((r) => ({
    name: r.name,
    deliveryRate: num(r.deliveryRate),
    delivered: r.delivered,
    total: r.total,
  }));
  const activeCarriers = carriers.filter((c) => c.shipments > 0);

  const cards = [
    {
      title: "إجمالي الطلبات",
      val: num(summary?.totalOrders).toLocaleString("en-US"),
      icon: Truck,
      color: "text-primary",
      sub: `${num(summary?.deliveredOrders).toLocaleString("en-US")} طلب مسلّم`,
    },
    {
      title: "نسبة نجاح التوصيل",
      val: `${num(summary?.deliveryRate).toFixed(1)}%`,
      icon: CheckCircle2,
      color: "text-success",
      sub: "المسلّم ÷ إجمالي الطلبات",
    },
    {
      title: "قيد الانتظار / الشحن",
      val: num(summary?.pendingOrders).toLocaleString("en-US"),
      icon: Clock,
      color: "text-warning",
      sub: `${num(summary?.shippedOrders).toLocaleString("en-US")} قيد الشحن`,
    },
    {
      title: "مرتجعة / ملغية",
      val: (num(summary?.returnedOrders) + num(summary?.cancelledOrders)).toLocaleString("en-US"),
      icon: XCircle,
      color: "text-destructive",
      sub: `نسبة الفشل ${num(summary?.failureRate).toFixed(1)}%`,
      alert: true,
    },
  ];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border/70 rounded-xl px-5 py-3.5 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-primary/10 text-primary border border-primary/20">
            <Truck className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-foreground">تحليلات سرعة ونسب نجاح الشحن</h1>
            <p className="text-xs text-muted-foreground">معدلات التوصيل الفعلي ومقارنة أداء شركات الشحن</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <PeriodSelector onRangeChange={setRange} />
          <Button variant="outline" size="sm" onClick={fetchData} disabled={loading || !range} className="h-8 gap-1.5 text-xs font-mono border-border/70">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-primary" : ""}`} /> تحديث
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {cards.map((c, i) => (
          <Card key={i} className="border-border/70 shadow-sm bg-card">
            <CardContent className="p-3.5">
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <span>{c.title}</span><c.icon className={`h-3.5 w-3.5 ${c.color}`} />
              </div>
              <div className={`text-xl font-bold font-mono tabular-nums ${c.alert ? "text-destructive" : "text-foreground"}`}>
                {loading ? "..." : c.val}
              </div>
              <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{c.sub}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="border border-border/70 rounded-xl bg-card p-4 shadow-sm">
          <h3 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" /> نسبة النجاح حسب المحافظات
          </h3>
          {regions.length === 0 && !loading ? (
            <div className="h-[240px] flex items-center justify-center text-xs text-muted-foreground">
              لا توجد بيانات محافظات لهذه الفترة
            </div>
          ) : (
            <div className="h-[240px]">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={regions} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="currentColor" className="opacity-10" />
                  <XAxis type="number" stroke="currentColor" className="text-muted-foreground" fontSize={11} domain={[0, 100]} />
                  <YAxis dataKey="name" type="category" stroke="currentColor" className="text-muted-foreground" fontSize={11} width={90} />
                  <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", borderColor: "hsl(var(--border))", borderRadius: "8px", color: "hsl(var(--foreground))", fontSize: "12px" }} />
                  <Bar dataKey="deliveryRate" fill="var(--color-success)" name="نسبة التسليم %" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="border border-border/70 rounded-xl bg-card overflow-hidden shadow-sm flex flex-col">
          <div className="p-3 bg-muted/20 border-b border-border/70 flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-foreground flex items-center gap-2">
              <Building2 className="h-4 w-4 text-primary" /> كفاءة شركات الشحن
            </span>
            <Link to="/shipping-companies/performance" className="text-primary hover:underline whitespace-nowrap">
              التقرير الكامل
            </Link>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-xs">
              <thead className="bg-muted/30 border-b border-border/70 text-muted-foreground text-[11px] font-medium">
                <tr>
                  <th className="py-2.5 px-3.5 text-start">شركة الشحن</th>
                  <th className="py-2.5 px-3.5 text-center">الشحنات</th>
                  <th className="py-2.5 px-3.5 text-center">نسبة التسليم</th>
                  <th className="py-2.5 px-3.5 text-center">نسبة المرتجع</th>
                  <th className="py-2.5 px-3.5 text-center">متوسط زمن التسليم</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {activeCarriers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-muted-foreground">
                      {loading ? "جاري التحميل..." : "لا توجد شحنات مسجلة لشركات الشحن في هذه الفترة"}
                    </td>
                  </tr>
                ) : (
                  activeCarriers.map((c) => (
                    <tr key={c.shippingCompanyId} className="hover:bg-muted/20 transition-colors">
                      <td className="py-2.5 px-3.5 font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <Truck className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          {c.name}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-foreground tabular-nums">
                        {c.shipments.toLocaleString("en-US")}
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono font-bold text-foreground tabular-nums">
                        {c.deliveryRate}%
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono text-foreground tabular-nums">
                        {c.returnRate}%
                      </td>
                      <td className="py-2.5 px-3.5 text-center font-mono text-foreground tabular-nums">
                        {c.avgDeliveryHours > 0 ? `${c.avgDeliveryHours} ساعة` : "…"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DeliveryRateAnalytics;
