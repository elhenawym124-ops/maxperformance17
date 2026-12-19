import React, { useCallback, useEffect, useState } from "react";
import { ArrowPathIcon, BeakerIcon, CheckCircleIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";

interface SimulationResult {
  found: boolean;
  carrier?: { id: string; name: string; providerKey?: string | null } | null;
  group?: { id: string; name: string; strategy?: string; resetPeriod?: string; onExhausted?: string } | null;
  strategy?: string | null;
  reason?: string | null;
  fallback?: boolean;
  periodKey?: string | null;
  sequence?: number | null;
  counters?: { usedBefore?: number | null; usedAfter?: number | null; quota?: number | null; cursorAfter?: number | null } | null;
  evaluation?: Array<{ memberId?: string; carrierId?: string; carrierName?: string | null; eligible?: boolean; reason?: string | null }>;
}

interface DecisionRow {
  id: string;
  orderNumber?: string | null;
  orderId?: string | null;
  carrierName?: string | null;
  carrierId?: string;
  strategy?: string;
  sequence?: number;
  status?: string;
  reason?: string | null;
  fallback?: boolean;
  createdAt?: string;
  periodKey?: string | null;
}

const STRATEGY_LABELS: Record<string, string> = {
  PRIORITY: "أولوية ثابتة",
  ROUND_ROBIN: "توزيع بالتساوي",
  WEIGHTED: "توزيع بأوزان",
  QUOTA_BATCH: "دفعات بحصص",
  LEAST_USED: "الأقل استخداماً",
  CHEAPEST: "الأقل تكلفة",
  FASTEST: "الأسرع توصيلاً",
  LEGACY_PRIORITY: "الترتيب القديم",
};
const REASON_LABELS: Record<string, string> = {
  ROUND_ROBIN_TURN: "دور التبادل",
  WEIGHTED_SHARE: "توزيع بالوزن",
  QUOTA_BATCH_TURN: "دور الدفعة",
  LEAST_USED: "الأقل استخداماً",
  PRIORITY_ORDER: "الأولوية",
  LOWEST_COST: "أقل تكلفة",
  FASTEST_ETA: "أسرع مدة توصيل",
  FALLBACK_CARRIER: "شركة بديلة",
  LEGACY_RULES: "قواعد الشركة القديمة",
  OUT_OF_COVERAGE: "خارج التغطية",
  ABOVE_MAX_COD: "أعلى من حد COD",
  DAILY_LIMIT_REACHED: "انتهى الحد اليومي",
  AUTO_CREATE_TRIGGER_MISMATCH: "التوقيت غير مطابق",
  EXCLUDED: "مستبعد",
  CARRIER_INACTIVE: "شركة موقوفة",
  MANUAL_NOT_ROUTED: "شحن يدوي",
  GROUP_QUOTA_EXHAUSTED: "انتهت حصة المجموعة",
  GROUP_EXHAUSTED_STOP: "الحصة انتهت — إيقاف",
  NO_ELIGIBLE_MEMBER: "لا يوجد عضو مؤهل",
  NO_ELIGIBLE_CARRIER_IN_GROUPS: "لا توجد شركة مؤهلة",
  NO_DISTRIBUTION_GROUP: "لا توجد مجموعة نشطة",
  NO_ELIGIBLE_CARRIER: "لا توجد شركة مؤهلة",
};
const STATUS_LABELS: Record<string, string> = {
  RESERVED: "محجوز",
  CONFIRMED: "مؤكد",
  RELEASED: "مُسترجع",
};

const labelReason = (reason?: string | null) =>
  (reason && REASON_LABELS[reason]) || reason || "—";

const DistributionSimulatorPanel: React.FC = () => {
  const [governorate, setGovernorate] = useState("القاهرة");
  const [city, setCity] = useState("");
  const [total, setTotal] = useState("1500");
  const [simulating, setSimulating] = useState(false);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [decisions, setDecisions] = useState<DecisionRow[]>([]);
  const [loadingDecisions, setLoadingDecisions] = useState(false);

  const loadDecisions = useCallback(async () => {
    setLoadingDecisions(true);
    try {
      const response: any = await apiClient.get("/shipping-companies/distribution/decisions", {
        params: { limit: 10 },
      });
      if (response?.data?.success) {
        setDecisions(Array.isArray(response.data.data) ? response.data.data : []);
      }
    } catch (_) {
      // Activity log is auxiliary; simulator remains usable if it fails.
    } finally {
      setLoadingDecisions(false);
    }
  }, []);

  useEffect(() => {
    void loadDecisions();
  }, [loadDecisions]);

  const handleSimulate = async () => {
    setSimulating(true);
    try {
      const response: any = await apiClient.post("/shipping-companies/distribution/simulate", {
        governorate,
        city,
        total: total === "" ? 0 : Number(total),
      });
      if (response?.data?.success) {
        setResult(response.data.data || null);
      } else {
        toast.error(response?.data?.error || "تعذر تشغيل المحاكاة");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "تعذر تشغيل المحاكاة");
    } finally {
      setSimulating(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card" data-testid="distribution-simulator-panel">
      <div className="grid grid-cols-1 gap-4 p-4 lg:grid-cols-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <BeakerIcon className="h-4 w-4 text-primary" aria-hidden="true" />
            محاكي التوزيع
          </h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            يعرض الشركة التالية حسب العدادات الحالية بدون استهلاك أي حصة.
          </p>
          <form
            className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
            onSubmit={(event) => {
              event.preventDefault();
              void handleSimulate();
            }}
          >
            <div>
              <label htmlFor="sim-governorate" className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                المحافظة
              </label>
              <input
                id="sim-governorate"
                data-testid="simulate-governorate"
                value={governorate}
                onChange={(event) => setGovernorate(event.target.value)}
                placeholder="القاهرة"
                className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="sim-city" className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                المدينة (اختياري)
              </label>
              <input
                id="sim-city"
                data-testid="simulate-city"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="مدينة نصر"
                className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <label htmlFor="sim-total" className="mb-1 block text-[10px] font-semibold text-muted-foreground">
                مبلغ الطلب / COD
              </label>
              <input
                id="sim-total"
                data-testid="simulate-total"
                type="number"
                min={0}
                value={total}
                onChange={(event) => setTotal(event.target.value)}
                className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div className="col-span-2 flex items-center gap-2 sm:col-span-3">
              <button
                type="submit"
                data-testid="distribution-simulate"
                disabled={simulating}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
              >
                {simulating ? (
                  <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <BeakerIcon className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                معاينة الاختيار
              </button>
            </div>
          </form>

          {result ? (
            <div
              data-testid="distribution-simulate-result"
              className="mt-3 rounded-lg border border-border/70 bg-background p-3 text-xs"
            >
              {result.found && result.carrier ? (
                <div className="flex flex-wrap items-center gap-2">
                  <CheckCircleIcon className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span className="text-muted-foreground">الشركة التالية:</span>
                  <span className="font-bold text-foreground">{result.carrier.name}</span>
                  {result.group ? (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                      {result.group.name}
                    </span>
                  ) : null}
                  {result.fallback ? (
                    <span className="rounded-full border border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground">
                      بديل
                    </span>
                  ) : null}
                </div>
              ) : (
                <div className="font-semibold text-destructive">
                  لم يتم اختيار شركة — {labelReason(result.reason)}
                </div>
              )}
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                <span>الاستراتيجية: {STRATEGY_LABELS[result.strategy || ""] || result.strategy || "—"}</span>
                <span>السبب: {labelReason(result.reason)}</span>
                {result.periodKey ? (
                  <span className="font-mono" dir="ltr">{result.periodKey}</span>
                ) : null}
                {result.counters && result.counters.usedAfter !== null && result.counters.usedAfter !== undefined ? (
                  <span>
                    الاستخدام بعد الاختيار: {result.counters.usedAfter}
                    {result.counters.quota ? `/${result.counters.quota}` : ""}
                  </span>
                ) : null}
              </div>
              {result.evaluation && result.evaluation.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.evaluation.map((item, index) => (
                    <span
                      key={`${item.memberId || index}`}
                      className={`rounded-md border px-1.5 py-0.5 text-[10px] ${
                        item.eligible
                          ? "border-primary/30 bg-primary/5 text-primary"
                          : "border-border/70 text-muted-foreground"
                      }`}
                    >
                      {item.carrierName || item.carrierId || "شركة"}
                      {item.eligible ? " — مؤهلة" : ` — ${labelReason(item.reason)}`}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="border-t border-border/60 pt-4 lg:border-s-0 lg:border-t-0 lg:border-s lg:border-border/60 lg:ps-4 lg:pt-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-foreground">آخر قرارات التوزيع</h3>
            <button
              type="button"
              onClick={() => void loadDecisions()}
              disabled={loadingDecisions}
              className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-[10px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
            >
              <ArrowPathIcon className={`h-3 w-3 ${loadingDecisions ? "animate-spin" : ""}`} aria-hidden="true" />
              تحديث
            </button>
          </div>
          {decisions.length === 0 ? (
            <div className="mt-3 rounded-lg border border-dashed border-border/70 p-4 text-center text-[11px] text-muted-foreground">
              لا توجد قرارات توزيع مسجلة بعد.
            </div>
          ) : (
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-start text-[11px]" data-testid="distribution-decisions-table">
                <thead className="text-[10px] text-muted-foreground">
                  <tr className="border-b border-border/60">
                    <th className="py-1.5 pe-2 text-start font-medium">الطلب</th>
                    <th className="py-1.5 pe-2 text-start font-medium">الشركة</th>
                    <th className="py-1.5 pe-2 text-start font-medium">النتيجة</th>
                    <th className="py-1.5 text-start font-medium">الحالة</th>
                  </tr>
                </thead>
                <tbody>
                  {decisions.map((decision) => (
                    <tr key={decision.id} className="border-b border-border/40 last:border-b-0">
                      <td className="py-1.5 pe-2 font-mono text-[10px] text-foreground" dir="ltr">
                        {decision.orderNumber || decision.orderId || "—"}
                      </td>
                      <td className="py-1.5 pe-2 text-foreground">{decision.carrierName || "—"}</td>
                      <td className="py-1.5 pe-2 text-muted-foreground">
                        {STRATEGY_LABELS[decision.strategy || ""] || decision.strategy || "—"}
                        {decision.sequence ? ` #${decision.sequence}` : ""}
                      </td>
                      <td className="py-1.5">
                        <span
                          className={`rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                            decision.status === "CONFIRMED"
                              ? "bg-primary/10 text-primary"
                              : decision.status === "RELEASED"
                                ? "border border-border/70 text-muted-foreground"
                                : "border border-border/70 text-foreground"
                          }`}
                        >
                          {STATUS_LABELS[decision.status || ""] || decision.status || "—"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default DistributionSimulatorPanel;
