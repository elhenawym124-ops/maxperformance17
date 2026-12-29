import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowPathIcon,
  BeakerIcon,
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
} from "@heroicons/react/24/outline";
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
  evaluation?: Array<{
    memberId?: string;
    carrierId?: string;
    carrierName?: string | null;
    name?: string | null;
    eligible?: boolean;
    reason?: string | null;
  }>;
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
  DEFAULT_ACCOUNT: "الحساب الافتراضي",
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
  DEFAULT_ACCOUNT: "خارج كل المجموعات",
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

const CONTROL_CLASS =
  "h-11 w-full rounded-lg border border-border/80 bg-background px-3 text-base text-foreground outline-hidden transition-colors caret-primary placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 sm:h-9 sm:px-2.5 sm:text-xs";
const NUMBER_CLASS = `${CONTROL_CLASS} text-start font-mono tabular-nums`;
const FIELD_LABEL = "mb-1 block text-[11px] font-semibold text-foreground";

const EvaluationList: React.FC<{ items?: SimulationResult["evaluation"] }> = ({ items }) => {
  if (!items || items.length === 0) return null;
  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      <p className="text-[10px] font-semibold text-muted-foreground">أهلية الأعضاء</p>
      <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {items.map((item, index) => {
          const eligible = Boolean(item.eligible);
          return (
            <li
              key={`${item.memberId || item.carrierId || index}`}
              className="flex min-w-0 items-start gap-1.5 text-[11px] leading-5"
            >
              {eligible ? (
                <CheckCircleIcon className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              ) : (
                <XCircleIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
              <span className={`min-w-0 ${eligible ? "text-foreground" : "text-muted-foreground"}`}>
                <span className="font-medium">{item.carrierName || item.name || "شركة"}</span>
                <span> — {eligible ? "مؤهلة" : labelReason(item.reason)}</span>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const SimulationResultView: React.FC<{ result: SimulationResult }> = ({ result }) => {
  if (result.found && result.carrier) {
    const usedAfter = result.counters?.usedAfter;
    return (
      <div
        data-testid="distribution-simulate-result"
        className="mt-4 rounded-xl border border-primary/15 bg-primary/5 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
              <CheckCircleIcon className="size-4 shrink-0" aria-hidden="true" />
              الشركة التالية
            </div>
            <p className="mt-1 text-base font-bold leading-6 text-primary">{result.carrier.name}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {result.group ? (
              <span className="rounded-md border border-primary/15 bg-card/70 px-2 py-1 text-[10px] font-semibold text-primary">
                {result.group.name}
              </span>
            ) : null}
            {result.fallback ? (
              <span className="rounded-md border border-primary/15 bg-card/70 px-2 py-1 text-[10px] font-medium text-primary">
                بديل
              </span>
            ) : null}
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-primary/10 pt-3 text-[11px]">
          <div>
            <dt className="text-primary">الاستراتيجية</dt>
            <dd className="mt-0.5 font-medium text-primary">
              {STRATEGY_LABELS[result.strategy || ""] || result.strategy || "—"}
            </dd>
          </div>
          <div>
            <dt className="text-primary">السبب</dt>
            <dd className="mt-0.5 font-medium text-primary">{labelReason(result.reason)}</dd>
          </div>
          {result.periodKey && result.group?.resetPeriod && result.group.resetPeriod !== "NONE" ? (
            <div>
              <dt className="text-primary">الفترة</dt>
              <dd className="mt-0.5 font-mono font-medium text-primary">
                <bdi dir="ltr">{result.periodKey}</bdi>
              </dd>
            </div>
          ) : null}
          {usedAfter !== null && usedAfter !== undefined ? (
            <div>
              <dt className="text-primary">الاستخدام بعد الاختيار</dt>
              <dd className="mt-0.5 font-mono font-medium tabular-nums text-primary">
                <bdi dir="ltr">
                  {usedAfter}
                  {result.counters?.quota ? `/${result.counters.quota}` : ""}
                </bdi>
              </dd>
            </div>
          ) : null}
        </dl>
        <EvaluationList items={result.evaluation} />
      </div>
    );
  }

  return (
    <div
      data-testid="distribution-simulate-result"
      className="mt-4 rounded-xl border border-destructive/25 bg-destructive/5 p-4"
    >
      <div className="flex items-start gap-2.5">
        <XCircleIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-destructive">لم يتم اختيار شركة</p>
          <p className="mt-1 text-sm font-medium text-foreground">{labelReason(result.reason)}</p>
        </div>
      </div>
      <EvaluationList items={result.evaluation} />
    </div>
  );
};

const DistributionSimulatorPanel: React.FC = () => {
  const [governorate, setGovernorate] = useState("القاهرة");
  const [city, setCity] = useState("");
  const [total, setTotal] = useState("1500");
  const [weightKg, setWeightKg] = useState("");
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
        weightKg: weightKg === "" ? 0 : Number(weightKg),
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
    <section
      className="grid grid-cols-1 lg:grid-cols-12"
      data-testid="distribution-simulator-panel"
    >
      <div className="px-4 py-4 sm:px-5 lg:col-span-5">
        <div className="flex items-center gap-2">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
            <BeakerIcon className="size-4" />
          </span>
          <h2 className="text-sm font-bold text-foreground">محاكي التوزيع</h2>
        </div>
        <form
          className="mt-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSimulate();
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sim-governorate" className={FIELD_LABEL}>
                المحافظة
              </label>
              <input
                id="sim-governorate"
                data-testid="simulate-governorate"
                value={governorate}
                onChange={(event) => setGovernorate(event.target.value)}
                placeholder="القاهرة"
                className={CONTROL_CLASS}
              />
            </div>
            <div>
              <label htmlFor="sim-city" className={FIELD_LABEL}>
                المدينة (اختياري)
              </label>
              <input
                id="sim-city"
                data-testid="simulate-city"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="مدينة نصر"
                className={CONTROL_CLASS}
              />
            </div>
            <div>
              <label htmlFor="sim-total" className={FIELD_LABEL}>
                مبلغ الطلب / COD
              </label>
              <input
                id="sim-total"
                data-testid="simulate-total"
                type="number"
                min={0}
                dir="ltr"
                value={total}
                onChange={(event) => setTotal(event.target.value)}
                className={NUMBER_CLASS}
              />
            </div>
            <div>
              <label htmlFor="sim-weight" className={FIELD_LABEL}>
                الوزن (كجم)
              </label>
              <input
                id="sim-weight"
                data-testid="simulate-weight"
                type="number"
                min={0}
                step="0.1"
                dir="ltr"
                value={weightKg}
                onChange={(event) => setWeightKg(event.target.value)}
                placeholder="اختياري"
                className={NUMBER_CLASS}
              />
            </div>
          </div>
          <button
            type="submit"
            data-testid="distribution-simulate"
            disabled={simulating}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-50 sm:h-10"
          >
            {simulating ? (
              <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <BeakerIcon className="size-3.5" aria-hidden="true" />
            )}
            معاينة الاختيار
          </button>
        </form>
        {result ? <SimulationResultView result={result} /> : null}
      </div>

      <div className="border-t border-border/60 px-4 py-4 sm:px-5 lg:col-span-7 lg:border-s lg:border-t-0">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-foreground">آخر قرارات التوزيع</h3>
          <button
            type="button"
            onClick={() => void loadDecisions()}
            disabled={loadingDecisions}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-50 sm:h-8"
          >
            <ArrowPathIcon className={`size-3.5 ${loadingDecisions ? "animate-spin" : ""}`} aria-hidden="true" />
            تحديث
          </button>
        </div>

        {loadingDecisions && decisions.length === 0 ? (
          <div className="mt-3 space-y-2.5" aria-label="جاري تحميل القرارات">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex animate-pulse items-center gap-4 py-1.5">
                <div className="h-2.5 w-20 rounded bg-muted/70" />
                <div className="h-2.5 w-24 rounded bg-muted/60" />
                <div className="h-2.5 flex-1 rounded bg-muted/50" />
              </div>
            ))}
          </div>
        ) : decisions.length === 0 ? (
          <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-border/70 px-3.5 py-4">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/50 text-muted-foreground" aria-hidden="true">
              <ClockIcon className="size-4" />
            </span>
            <p className="text-xs text-muted-foreground">لا توجد قرارات مسجلة بعد.</p>
          </div>
        ) : (
          <div className="mt-2 overflow-x-auto" data-testid="distribution-decisions-table">
            <table className="w-full text-start text-[11px]">
              <thead className="text-[10px] text-muted-foreground">
                <tr className="border-b border-border/60">
                  <th className="pb-2 pe-3 text-start font-medium">الطلب</th>
                  <th className="pb-2 pe-3 text-start font-medium">الشركة</th>
                  <th className="pb-2 pe-3 text-start font-medium">النتيجة</th>
                  <th className="pb-2 text-start font-medium">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {decisions.map((decision) => (
                  <tr key={decision.id} className="border-b border-border/40 last:border-b-0">
                    <td className="whitespace-nowrap py-2 pe-3 font-mono text-[10px] text-foreground">
                      <bdi dir="ltr">{decision.orderNumber || decision.orderId || "—"}</bdi>
                    </td>
                    <td className="py-2 pe-3 font-medium text-foreground">
                      {decision.carrierName || "—"}
                    </td>
                    <td className="py-2 pe-3 text-muted-foreground">
                      {STRATEGY_LABELS[decision.strategy || ""] || decision.strategy || "—"}
                      {decision.sequence ? (
                        <bdi dir="ltr" className="font-mono">
                          {" "}#{decision.sequence}
                        </bdi>
                      ) : null}
                    </td>
                    <td className="py-2">
                      <span
                        className={`inline-flex whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium ${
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
    </section>
  );
};

export default DistributionSimulatorPanel;
