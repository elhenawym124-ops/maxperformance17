/**
 * لوحة الخطط داخل شاشة الحاسبة — حفظ snapshot + فتح تقرير خطة/فعلي
 *
 * نفس اللوحة بتتستخدم في كل الحاسبات: بتاخد calculatorKey + حالة الحاسبة الحالية (draft).
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Bookmark, FileBarChart2, Loader2, Save, Trash2 } from "lucide-react";
import {
  createPlan,
  deletePlan,
  listPlans,
  type MarketingPlan,
  type PlanTargets,
} from "@/services/marketingPlanService";
import MarketingPlanReport from "./MarketingPlanReport";

interface DraftPayload {
  inputs: Record<string, unknown>;
  results: Record<string, unknown>;
  currency: string;
  fxRate: number;
  suggestedTargets?: PlanTargets;
}

interface CalculatorPlansPanelProps {
  calculatorKey: string;
  draft: DraftPayload;
}

// تواريخ محلية صريحة — toISOString بيحوّل لـUTC وبيزيح اليوم في توقيت مصر
const toISODate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function monthBounds(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return { start: toISODate(start), end: toISODate(end) };
}

const TARGET_FIELDS: { key: keyof PlanTargets; label: string; suffix?: string }[] = [
  { key: "aov", label: "متوسط قيمة الطلب", suffix: "ج.م" },
  { key: "deliveryRate", label: "نسبة التسليم", suffix: "%" },
  { key: "returnRate", label: "نسبة المرتجعات", suffix: "%" },
  { key: "ordersPerDay", label: "طلبات مسلّمة/يوم" },
  { key: "breakEvenOrders", label: "طلبات التعادل" },
];

export default function CalculatorPlansPanel({ calculatorKey, draft }: CalculatorPlansPanelProps) {
  const bounds = useMemo(monthBounds, []);
  const [plans, setPlans] = useState<MarketingPlan[]>([]);
  const [selected, setSelected] = useState<MarketingPlan | null>(null);
  const [name, setName] = useState("");
  const [periodStart, setPeriodStart] = useState(bounds.start);
  const [periodEnd, setPeriodEnd] = useState(bounds.end);
  const [targetsOpen, setTargetsOpen] = useState(false);
  const [targets, setTargets] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const field of TARGET_FIELDS) {
      const value = draft.suggestedTargets?.[field.key];
      initial[field.key] = value === undefined ? "" : String(Number(value.toFixed(2)));
    }
    return initial;
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setPlans(await listPlans({ calculatorKey, limit: 60 }));
    } catch {
      setError("تعذر تحميل الخطط المحفوظة");
    } finally {
      setLoading(false);
    }
  }, [calculatorKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleSave = async () => {
    const planName = name.trim();
    if (!planName) {
      setError("اكتب اسم للخطة الأول");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const cleanTargets: PlanTargets = {};
      for (const field of TARGET_FIELDS) {
        const raw = targets[field.key];
        const num = Number(raw);
        if (raw && Number.isFinite(num) && num > 0) cleanTargets[field.key] = num;
      }
      const created = await createPlan({
        calculatorKey,
        name: planName,
        currency: draft.currency,
        fxRate: draft.fxRate,
        periodStart,
        periodEnd,
        inputs: draft.inputs,
        results: draft.results,
        targets: Object.keys(cleanTargets).length > 0 ? cleanTargets : null,
      });
      setName("");
      await refresh();
      setSelected(created);
    } catch {
      setError("تعذر حفظ الخطة — راجع الفترة والبيانات");
    } finally {
      setSaving(false);
    }
  };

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
    return <MarketingPlanReport plan={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <div className="space-y-4">
      <div className="bg-card border border-border/70 rounded-xl p-4 space-y-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Bookmark className="w-4 h-4 text-primary" />
          <h2 className="text-sm font-bold text-foreground">احفظ الوضع الحالي كخطة</h2>
        </div>
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          الخطة snapshot متجمّد لمدخلات ونتائج الحاسبة + أهداف قابلة للقياس. التقرير بيقارنها
          بالطلبات الفعلية لنفس الفترة.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <label className="space-y-1">
            <span className="text-[11px] text-muted-foreground block">اسم الخطة</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="مثال: خطة ديسمبر"
              className="w-full text-xs bg-background border border-border/70 rounded-lg px-2.5 py-1.5 text-foreground placeholder:text-muted-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-muted-foreground block">بداية الفترة</span>
            <input
              type="date"
              value={periodStart}
              onChange={(event) => setPeriodStart(event.target.value)}
              className="w-full text-xs bg-background border border-border/70 rounded-lg px-2.5 py-1.5 text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-muted-foreground block">نهاية الفترة</span>
            <input
              type="date"
              value={periodEnd}
              onChange={(event) => setPeriodEnd(event.target.value)}
              className="w-full text-xs bg-background border border-border/70 rounded-lg px-2.5 py-1.5 text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => setTargetsOpen((open) => !open)}
          className="text-[11px] text-primary hover:underline"
        >
          {targetsOpen ? "إخفاء الأهداف" : "تحويل الخطة لأهداف (اختياري)"}
        </button>

        {targetsOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-2.5 rounded-lg border border-border/60 bg-muted/10">
            {TARGET_FIELDS.map((field) => (
              <label key={field.key} className="space-y-1">
                <span className="text-[10px] text-muted-foreground block truncate">
                  {field.label} {field.suffix ? `(${field.suffix})` : ""}
                </span>
                <input
                  inputMode="decimal"
                  value={targets[field.key] ?? ""}
                  onChange={(event) =>
                    setTargets((prev) => ({ ...prev, [field.key]: event.target.value }))
                  }
                  placeholder="—"
                  className="w-full text-xs font-mono tabular-nums bg-background border border-border/70 rounded-lg px-2 py-1.5 text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                />
              </label>
            ))}
          </div>
        )}

        {error && <p className="text-[11px] text-destructive">{error}</p>}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-50 active:scale-[0.98] transition-all"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
          حفظ الخطة
        </button>
      </div>

      <div className="bg-card border border-border/70 rounded-xl overflow-hidden shadow-xs">
        <div className="px-4 py-3 border-b border-border/70 bg-muted/10 flex items-center justify-between">
          <h2 className="text-xs font-bold text-foreground flex items-center gap-2">
            <FileBarChart2 className="w-4 h-4 text-primary" />
            الخطط المحفوظة
          </h2>
          <span className="text-[10px] text-muted-foreground">{plans.length} خطة</span>
        </div>

        {loading ? (
          <div className="p-6 flex items-center justify-center text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        ) : plans.length === 0 ? (
          <p className="p-5 text-xs text-muted-foreground">
            مفيش خطط محفوظة للحاسبة دي. احفظ أول خطة فوق عشان يبقى عندك تقرير خطة/فعلي.
          </p>
        ) : (
          <ul className="divide-y divide-border/60">
            {plans.map((plan) => (
              <li key={plan.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{plan.name}</p>
                  <p className="text-[10px] text-muted-foreground font-mono tabular-nums">
                    {plan.periodStart} ← {plan.periodEnd}
                    {plan.targets ? " · بأهداف" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelected(plan)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border border-border/70 text-foreground hover:bg-muted/30"
                  >
                    <FileBarChart2 className="w-3 h-3" />
                    التقرير
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(plan)}
                    className="p-1 rounded-lg text-muted-foreground hover:text-destructive"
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
