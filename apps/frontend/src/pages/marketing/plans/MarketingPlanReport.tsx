/**
 * تقرير خطة مقابل فعلي — نقطة التعادل (pilot)
 *
 * المخطط: snapshot متجمّد وقت الحفظ.
 * الفعلي: بيُقرأ لحظيًا من /analytics/profit + /analytics/delivery-rate لنفس فترة الخطة.
 * مفيش رقم مخزّن — عشان التقرير ما يبقاش مصدر تالت للحقيقة.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CalendarDays,
  RefreshCw,
  Target,
} from "lucide-react";
import analyticsService from "@/services/analyticsService";
import {
  MarketingAlertBanner,
  MarketingChassisCard,
  MarketingMetricTile,
  MarketingTelemetryRibbon,
} from "../MarketingCalculatorComponents";
import { calculatorLabel, updatePlan, type MarketingPlan, type PlanTargets } from "@/services/marketingPlanService";
import {
  attainment,
  daysBetween,
  elapsedDays,
  leverDeviation,
  matchScore,
  projectedOrders,
  readNumber,
  statusFor,
  statusLabel,
  type ActualSnapshot,
  type PlanLever,
  type PlanUnit,
} from "./planMath";
import { buildPlanLevers, buildPlanTargets } from "./planProfiles";

interface ProfitEnvelope {
  success?: boolean;
  data?: {
    summary?: {
      totalRevenue?: number;
      totalCOGS?: number;
      totalOrders?: number;
    };
  };
}

interface DeliveryEnvelope {
  success?: boolean;
  data?: {
    summary?: {
      totalOrders?: number;
      returnedOrders?: number;
      deliveryRate?: string | number;
    };
  };
}

interface ReportProps {
  plan: MarketingPlan;
  onBack?: () => void;
}

const TARGET_EDIT_KEYS = ["aov", "deliveryRate", "returnRate", "ordersPerDay", "breakEvenOrders"] as const;

const TARGET_EDIT_LABELS: Record<(typeof TARGET_EDIT_KEYS)[number], string> = {
  aov: "متوسط قيمة الطلب",
  deliveryRate: "نسبة التسليم %",
  returnRate: "نسبة المرتجعات %",
  ordersPerDay: "طلبات/يوم",
  breakEvenOrders: "طلبات التعادل",
};

const money = (value: number, currency: string) =>
  `${Math.round(value).toLocaleString("en-US")} ${currency}`;

function formatLever(value: number, unit: PlanUnit, currency: string): string {
  if (unit === "percent") return `${value.toFixed(1)}%`;
  if (unit === "currency") return money(value, currency);
  return value.toLocaleString("en-US", { maximumFractionDigits: 1 });
}

function statusTone(status: ReturnType<typeof statusFor>): string {
  switch (status) {
    case "achieved":
      return "bg-success/10 text-success border-success/25";
    case "on_track":
      return "bg-primary/10 text-primary border-primary/25";
    case "at_risk":
      return "bg-warning/10 text-warning border-warning/25";
    case "off_track":
      return "bg-destructive/10 text-destructive border-destructive/25";
    default:
      return "bg-muted text-muted-foreground border-border/70";
  }
}

export default function MarketingPlanReport({ plan, onBack }: ReportProps) {
  const [profit, setProfit] = useState<ProfitEnvelope["data"]>();
  const [delivery, setDelivery] = useState<DeliveryEnvelope["data"]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [targetsOverride, setTargetsOverride] = useState<PlanTargets | null>(null);
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetForm, setTargetForm] = useState<Record<string, string>>({});
  const [savingTargets, setSavingTargets] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);

  const effectivePlan = useMemo(
    () => (targetsOverride ? { ...plan, targets: targetsOverride } : plan),
    [plan, targetsOverride],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const periodEnd = `${plan.periodEnd}T23:59:59`;
      const [profitRes, deliveryRes] = await Promise.all([
        analyticsService.getProfitAnalytics(undefined, plan.periodStart, periodEnd),
        analyticsService.getDeliveryRateAnalytics(undefined, plan.periodStart, periodEnd),
      ]);
      setProfit((profitRes as ProfitEnvelope)?.data);
      setDelivery((deliveryRes as DeliveryEnvelope)?.data);
    } catch {
      setError("تعذر قراءة أرقام الطلبات الفعلية — راجع الصلاحيات أو جرّب تحديث الصفحة");
    } finally {
      setLoading(false);
    }
  }, [plan.periodStart, plan.periodEnd]);

  useEffect(() => {
    void load();
  }, [load]);

  const actuals = useMemo<ActualSnapshot>(() => {
    const deliveredOrders = Number(profit?.summary?.totalOrders) || 0;
    const revenue = Number(profit?.summary?.totalRevenue) || 0;
    const cogs = Number(profit?.summary?.totalCOGS) || 0;
    const totalOrders = Number(delivery?.summary?.totalOrders) || 0;
    const returnedOrders = Number(delivery?.summary?.returnedOrders) || 0;
    const daysInPeriod = daysBetween(plan.periodStart, plan.periodEnd);
    const elapsed = Math.max(elapsedDays(plan), 1);

    return {
      deliveredOrders,
      revenue,
      cogs,
      aov: deliveredOrders > 0 ? revenue / deliveredOrders : 0,
      cogsPerOrder: deliveredOrders > 0 ? cogs / deliveredOrders : 0,
      deliveryRate: Number(delivery?.summary?.deliveryRate) || 0,
      returnRate: totalOrders > 0 ? (returnedOrders / totalOrders) * 100 : 0,
      ordersPerDay: deliveredOrders / elapsed,
      daysElapsed: elapsed,
      daysInPeriod,
    };
  }, [profit, delivery, plan]);

  const levers = useMemo(() => buildPlanLevers(effectivePlan, actuals), [effectivePlan, actuals]);
  const targets = useMemo(() => buildPlanTargets(effectivePlan, actuals), [effectivePlan, actuals]);
  const hasData = actuals.deliveredOrders > 0;
  const match = useMemo(() => matchScore(levers, hasData), [levers, hasData]);
  const targetScores = useMemo(() => targets.map((row) => attainment(row)), [targets]);
  const attainmentScore = useMemo(
    () => (targetScores.length ? targetScores.reduce((a, b) => a + b, 0) / targetScores.length : 0),
    [targetScores],
  );
  const projection = projectedOrders(actuals);
  const breakEvenTarget = targets.find((row) => row.key === "breakEvenOrders")?.target || 0;
  const plannedAov = levers.find((lever) => lever.key === "aov")?.planned || 0;

  const openTargetsEditor = () => {
    const initial: Record<string, string> = {};
    for (const key of TARGET_EDIT_KEYS) {
      const stored = readNumber(effectivePlan.targets, key, 0);
      const computed = targets.find((row) => row.key === key)?.target || 0;
      const value = stored > 0 ? stored : computed;
      initial[key] = value > 0 ? String(Math.round(value * 100) / 100) : "";
    }
    setTargetForm(initial);
    setTargetError(null);
    setEditingTargets(true);
  };

  const saveTargets = async () => {
    setSavingTargets(true);
    setTargetError(null);
    try {
      const clean: PlanTargets = {};
      for (const key of TARGET_EDIT_KEYS) {
        const raw = targetForm[key];
        const num = Number(raw);
        if (raw && Number.isFinite(num) && num > 0) clean[key] = num;
      }
      const updated = await updatePlan(plan.id, {
        targets: Object.keys(clean).length > 0 ? clean : null,
      });
      setTargetsOverride(updated.targets || null);
      setEditingTargets(false);
    } catch {
      setTargetError("تعذر حفظ الأهداف");
    } finally {
      setSavingTargets(false);
    }
  };

  const alerts = useMemo(() => {
    const out: { type: "success" | "warn" | "error"; title: string; msg: string }[] = [];
    if (actuals.deliveredOrders === 0) {
      out.push({
        type: "warn",
        title: "مفيش طلبات مُسلّمة في الفترة",
        msg: "الفعلي محسوب من الطلبات بحالة DELIVERED فقط. لو الفترة لسه ما بدأتش أو الطلبات لسه في الشحن، الأرقام هتبان صفر.",
      });
      return out;
    }
    if (breakEvenTarget > 0 && projection < breakEvenTarget) {
      out.push({
        type: "error",
        title: "المسار الحالي ما بيوصلش لنقطة التعادل",
        msg: `على المعدل الحالي (${Math.round(actuals.ordersPerDay)} أوردر/يوم) هتوصل ${projection.toLocaleString("en-US")} أوردر بنهاية الفترة، والمطلوب ${Math.round(breakEvenTarget).toLocaleString("en-US")}.`,
      });
    }
    const deliveryDev = levers.find((lever) => lever.key === "delivery");
    if (deliveryDev && leverDeviation(deliveryDev) < -0.05) {
      out.push({
        type: "warn",
        title: "نسبة التسليم أقل من الخطة",
        msg: `الفعلي ${deliveryDev.actual.toFixed(1)}% مقابل ${deliveryDev.planned.toFixed(1)}% في الخطة.`,
      });
    }
    const rtoDev = levers.find((lever) => lever.key === "rto");
    if (rtoDev && leverDeviation(rtoDev) < -0.1) {
      out.push({
        type: "warn",
        title: "نسبة عدم التسليم أعلى من الخطة",
        msg: `الفعلي ${rtoDev.actual.toFixed(1)}% مقابل ${rtoDev.planned.toFixed(1)}% في الخطة.`,
      });
    }
    if (out.length === 0) {
      out.push({
        type: "success",
        title: "التنفيذ مطابق للخطة",
        msg: "كل المؤشرات داخل نطاق الانحراف المقبول.",
      });
    }
    return out;
  }, [actuals, levers, projection, breakEvenTarget]);

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border/70 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                رجوع
              </button>
            )}
            <h2 className="text-sm sm:text-base font-bold text-foreground truncate">{plan.name}</h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full border border-border/70 text-muted-foreground">
              {calculatorLabel(plan.calculatorKey)}
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
            <CalendarDays className="w-3 h-3" />
            {plan.periodStart} ← {plan.periodEnd} · {actuals.daysElapsed}/{actuals.daysInPeriod} يوم
            ·عملة الخطة {plan.currency}
            {plan.fxRate !== 1 ? ` (سعر صرف مجمّد ${plan.fxRate})` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border/70 text-foreground hover:bg-muted/30 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          تحديث الفعلي
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-xl border border-destructive/30 bg-destructive/10 text-destructive text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="bg-card border border-border/70 rounded-xl overflow-hidden shadow-xs">
        <MarketingTelemetryRibbon
          items={[
            {
              label: "تطابق الخطة",
              value:
                loading ? "…" : levers.length === 0 || !hasData ? "—" : `${match.toFixed(0)}%`,
              sub:
                !hasData
                  ? "مفيش طلبات مُسلّمة في الفترة"
                  : levers.length === 0
                    ? "مؤشرات الخطة غير مكتملة"
                    : statusLabel(statusFor(match)),
              color:
                levers.length === 0 || !hasData
                  ? "muted"
                  : match >= 90
                    ? "emerald"
                    : match >= 75
                      ? "amber"
                      : "rose",
            },
            {
              label: "الوصول للأهداف",
              value:
                loading ? "…" : targets.length === 0 || !hasData ? "—" : `${attainmentScore.toFixed(0)}%`,
              sub:
                !hasData
                  ? "مفيش طلبات مُسلّمة في الفترة"
                  : targets.length === 0
                    ? "بدون أهداف محددة"
                    : statusLabel(statusFor(attainmentScore)),
              color:
                targets.length === 0 || !hasData
                  ? "muted"
                  : attainmentScore >= 90
                    ? "emerald"
                    : attainmentScore >= 75
                      ? "amber"
                      : "rose",
            },
            {
              label: "طلبات مُسلّمة",
              value: loading ? "…" : actuals.deliveredOrders.toLocaleString("en-US"),
              sub: breakEvenTarget > 0 ? `التعادل ${Math.round(breakEvenTarget).toLocaleString("en-US")}` : undefined,
              color: breakEvenTarget > 0 && actuals.deliveredOrders >= breakEvenTarget ? "emerald" : "primary",
            },
            {
              label: "متوسط قيمة الطلب",
              value: loading ? "…" : money(actuals.aov, plan.currency),
              sub: `المخطط ${money(plannedAov, plan.currency)}`,
              color: "primary",
            },
          ]}
        />
        <div className="p-3">
          <MarketingAlertBanner alerts={alerts} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <MarketingChassisCard
          title="المؤثرات: مخطط مقابل فعلي"
          badge={<TrendingUpBadge count={levers.length} />}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/60 text-muted-foreground">
                  <th className="py-1.5 text-right font-medium">المؤثر</th>
                  <th className="py-1.5 text-left font-medium">مخطط</th>
                  <th className="py-1.5 text-left font-medium">فعلي</th>
                  <th className="py-1.5 text-left font-medium">الفرق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {levers.map((lever) => (
                  <LeverRow key={lever.key} lever={lever} currency={plan.currency} hasData={hasData} />
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            درجة التطابق مرجّحة بأهمية كل مؤثر في هامش الربح. الفعلي من الطلبات المسلّمة فقط، وفترة
            المقارنة هي فترة الخطة.
          </p>
        </MarketingChassisCard>

        <MarketingChassisCard
          title="الأهداف والوصول"
          badge={
            <div className="flex items-center gap-1.5">
              <TargetBadge />
              <button
                type="button"
                onClick={() => (editingTargets ? setEditingTargets(false) : openTargetsEditor())}
                className="text-[10px] text-primary hover:underline"
              >
                {editingTargets ? "إلغاء" : "تعديل"}
              </button>
            </div>
          }
        >
          {editingTargets && (
            <div className="p-2.5 rounded-lg border border-border/60 bg-muted/10 space-y-2">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {TARGET_EDIT_KEYS.map((key) => (
                  <label key={key} className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground block truncate">
                      {TARGET_EDIT_LABELS[key]}
                    </span>
                    <input
                      inputMode="decimal"
                      value={targetForm[key] ?? ""}
                      onChange={(event) =>
                        setTargetForm((prev) => ({ ...prev, [key]: event.target.value }))
                      }
                      placeholder="—"
                      className="w-full text-xs font-mono tabular-nums bg-background border border-border/70 rounded-lg px-2 py-1 text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                    />
                  </label>
                ))}
              </div>
              {targetError && <p className="text-[11px] text-destructive">{targetError}</p>}
              <button
                type="button"
                onClick={() => void saveTargets()}
                disabled={savingTargets}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                {savingTargets ? "جاري الحفظ…" : "حفظ الأهداف"}
              </button>
            </div>
          )}

          <div className="space-y-2.5">
            {targets.map((row, index) => {
              const score = targetScores[index] ?? 0;
              const status = statusFor(score);
              const width = Math.min(100, Math.max(0, score));
              return (
                <div key={row.key} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-foreground">{row.label}</span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                        {formatLever(row.actual, row.unit, plan.currency)} /{" "}
                        {formatLever(row.target, row.unit, plan.currency)}
                      </span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${statusTone(status)}`}>
                        {statusLabel(status)}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        status === "achieved" || status === "on_track"
                          ? "bg-primary"
                          : status === "at_risk"
                            ? "bg-warning"
                            : "bg-destructive"
                      }`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 pt-1">
            <MarketingMetricTile
              label="المتوقع بنهاية الفترة"
              value={`${projection.toLocaleString("en-US")} أوردر`}
              sub="على المعدل اليومي الحالي"
              accent="blue"
            />
            <MarketingMetricTile
              label="متوسط ربح الأوردر"
              value={money(
                actuals.deliveredOrders > 0
                  ? (actuals.revenue - actuals.cogs) / actuals.deliveredOrders
                  : 0,
                plan.currency,
              )}
              sub="إيراد − تكلفة بضاعة"
              accent="emerald"
            />
          </div>
        </MarketingChassisCard>
      </div>

      <p className="text-[10px] text-muted-foreground px-1 leading-relaxed">
        المصدر: الطلبات المسجّلة بحالة DELIVERED لنفس فترة الخطة · أرقام الخطة snapshot متجمّد وقت
        الحفظ، مش بيتحدّث لوحدها.
      </p>
    </div>
  );
}

function LeverRow({
  lever,
  currency,
  hasData,
}: {
  lever: PlanLever;
  currency: string;
  hasData: boolean;
}) {
  const deviation = leverDeviation(lever);
  const pct = deviation * 100;
  const positive = deviation >= 0;
  return (
    <tr>
      <td className="py-1.5 text-muted-foreground">{lever.label}</td>
      <td className="py-1.5 text-left font-mono tabular-nums text-muted-foreground">
        {formatLever(lever.planned, lever.unit, currency)}
      </td>
      <td className="py-1.5 text-left font-mono tabular-nums text-foreground">
        {hasData ? formatLever(lever.actual, lever.unit, currency) : "—"}
      </td>
      <td
        className={`py-1.5 text-left font-mono tabular-nums font-semibold ${
          !hasData ? "text-muted-foreground" : positive ? "text-success" : "text-destructive"
        }`}
      >
        {hasData ? `${positive ? "+" : ""}${pct.toFixed(1)}%` : "—"}
      </td>
    </tr>
  );
}

function TrendingUpBadge({ count }: { count: number }) {
  return (
    <span className="text-[10px] px-2 py-0.5 rounded-full border border-border/70 text-muted-foreground">
      {count} مؤثرات
    </span>
  );
}

function TargetBadge() {
  return (
    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-border/70 text-muted-foreground">
      <Target className="w-3 h-3" />
      هدف
    </span>
  );
}
