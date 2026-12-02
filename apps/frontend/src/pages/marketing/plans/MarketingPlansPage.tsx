/**
 * صفحة «الخطط والأهداف» — مستعرض واحد لكل الخطط المحفوظة من حاسبات الربحية والتسعير.
 * نفس مكوّن التقرير المستخدم جوه الحاسبة (مصدر واحد للحقيقة).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { FileBarChart2, Loader2, RefreshCw, Target, Trash2 } from "lucide-react";
import {
  calculatorLabel,
  deletePlan,
  listPlans,
  type MarketingPlan,
} from "@/services/marketingPlanService";
import MarketingPlanReport from "./MarketingPlanReport";

export default function MarketingPlansPage() {
  const [plans, setPlans] = useState<MarketingPlan[]>([]);
  const [selected, setSelected] = useState<MarketingPlan | null>(null);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await listPlans({ limit: 120 }));
    } catch {
      setError("تعذر تحميل الخطط — راجع الصلاحيات");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const calculatorKeys = useMemo(
    () => Array.from(new Set(plans.map((plan) => plan.calculatorKey))),
    [plans],
  );

  const visiblePlans = useMemo(
    () => (filter === "all" ? plans : plans.filter((plan) => plan.calculatorKey === filter)),
    [plans, filter],
  );

  const handleDelete = async (plan: MarketingPlan) => {
    if (!window.confirm(`حذف خطة «${plan.name}»؟`)) return;
    try {
      await deletePlan(plan.id);
      if (selected?.id === plan.id) setSelected(null);
      await refresh();
    } catch {
      setError("تعذر حذف الخطة");
    }
  };

  if (selected) {
    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4" dir="rtl">
        <MarketingPlanReport plan={selected} onBack={() => setSelected(null)} />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-4" dir="rtl">
      <div className="bg-card border border-border/70 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs">
        <div>
          <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <Target className="w-5 h-5 text-primary" />
            الخطط والأهداف
          </h1>
          <p className="text-[11px] text-muted-foreground mt-1">
            خطط محفوظة من حاسبات الربحية والتسعير — كل خطة بتتقارن بالطلبات الفعلية لنفس الفترة.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            className="text-xs bg-background border border-border/70 rounded-lg px-2.5 py-1.5 text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
          >
            <option value="all">كل الحاسبات</option>
            {calculatorKeys.map((key) => (
              <option key={key} value={key}>
                {calculatorLabel(key)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border/70 text-foreground hover:bg-muted/30 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            تحديث
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-destructive px-1">{error}</p>}

      <div className="bg-card border border-border/70 rounded-xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-8 flex items-center justify-center text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin" />
          </div>
        ) : visiblePlans.length === 0 ? (
          <div className="p-6 space-y-1">
            <p className="text-sm font-semibold text-foreground">مفيش خطط محفوظة</p>
            <p className="text-[11px] text-muted-foreground">
              افتح أي حاسبة من «حاسبات الربحية والتسعير» → تاب «الخطة والتقرير» → احفظ الوضع الحالي
              كخطة.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {visiblePlans.map((plan) => (
              <li
                key={plan.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-semibold text-foreground truncate">{plan.name}</p>
                    <span className="text-[10px] px-2 py-0.5 rounded-full border border-border/70 text-muted-foreground">
                      {calculatorLabel(plan.calculatorKey)}
                    </span>
                    {plan.targets && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full border border-primary/25 text-primary">
                        أهداف
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground font-mono tabular-nums mt-0.5">
                    {plan.periodStart} ← {plan.periodEnd} · {plan.currency}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelected(plan)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border border-primary/30 text-primary hover:bg-primary/10"
                  >
                    <FileBarChart2 className="w-3.5 h-3.5" />
                    خطة مقابل فعلي
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(plan)}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive"
                    aria-label="حذف الخطة"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
