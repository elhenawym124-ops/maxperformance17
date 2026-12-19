import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowPathIcon,
  ArrowRightIcon,
  CheckIcon,
  TruckIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../services/apiClient";
import DistributionGroupsPanel from "./components/DistributionGroupsPanel";
import DistributionSimulatorPanel from "./components/DistributionSimulatorPanel";

interface CarrierRow {
  id: string;
  name: string;
  providerKey?: string | null;
  integrationMode?: string | null;
  isActive?: boolean;
  settings?: string | null;
}

interface RoutingDraft {
  autoCreateShipments: boolean;
  shipmentCreateTrigger: "ON_ORDER" | "ON_CONFIRM" | "ON_READY";
  routingPriority: string;
  coverageGovernorates: string;
  maxCodAmount: string;
  dailyLimit: string;
}

const parseSettings = (raw: unknown): any => {
  if (!raw) return {};
  if (typeof raw === "object") return raw;
  try {
    const parsed = JSON.parse(String(raw));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const toDraft = (carrier: CarrierRow): RoutingDraft => {
  const settings = parseSettings(carrier.settings);
  const rawTrigger = String(settings.shipmentCreateTrigger || "").toUpperCase();
  const trigger: RoutingDraft["shipmentCreateTrigger"] = ["ON_ORDER", "ON_CONFIRM", "ON_READY"].includes(rawTrigger)
    ? (rawTrigger as RoutingDraft["shipmentCreateTrigger"])
    : "ON_ORDER";
  const coverage = Array.isArray(settings.coverageGovernorates)
    ? settings.coverageGovernorates.join("، ")
    : String(settings.coverageGovernorates || "");
  return {
    autoCreateShipments: Boolean(settings.autoCreateShipments),
    shipmentCreateTrigger: trigger,
    routingPriority:
      settings.routingPriority !== undefined && settings.routingPriority !== null
        ? String(settings.routingPriority)
        : "",
    coverageGovernorates: coverage,
    maxCodAmount:
      settings.maxCodAmount !== undefined && settings.maxCodAmount !== null
        ? String(settings.maxCodAmount)
        : "",
    dailyLimit:
      settings.dailyLimit !== undefined && settings.dailyLimit !== null
        ? String(settings.dailyLimit)
        : "",
  };
};

const AutoDistributionRules: React.FC = () => {
  const [carriers, setCarriers] = useState<CarrierRow[]>([]);
  const [initialDrafts, setInitialDrafts] = useState<Record<string, RoutingDraft>>({});
  const [drafts, setDrafts] = useState<Record<string, RoutingDraft>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadCarriers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response: any = await apiClient.get("/shipping-companies", {
        params: { all: "true", includeAllAccounts: "true" },
      });
      const list: CarrierRow[] = Array.isArray(response?.data?.data) ? response.data.data : [];
      const sorted = [...list].sort((a, b) => {
        if (Boolean(a.isActive) !== Boolean(b.isActive)) return a.isActive ? -1 : 1;
        return String(a.name || "").localeCompare(String(b.name || ""), "ar");
      });
      const nextDrafts: Record<string, RoutingDraft> = {};
      for (const carrier of sorted) nextDrafts[carrier.id] = toDraft(carrier);
      setCarriers(sorted);
      setInitialDrafts(nextDrafts);
      setDrafts(nextDrafts);
    } catch (error: any) {
      const message = error?.response?.data?.error || error?.message || "تعذر تحميل شركات الشحن";
      setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCarriers();
  }, [loadCarriers]);

  const updateDraft = (id: string, patch: Partial<RoutingDraft>) => {
    setDrafts((previous) => ({
      ...previous,
      [id]: { ...previous[id], ...patch } as RoutingDraft,
    }));
  };

  const dirtyById = useMemo(() => {
    const result: Record<string, boolean> = {};
    for (const carrier of carriers) {
      result[carrier.id] =
        JSON.stringify(drafts[carrier.id] || {}) !== JSON.stringify(initialDrafts[carrier.id] || {});
    }
    return result;
  }, [carriers, drafts, initialDrafts]);

  const handleSave = async (carrier: CarrierRow) => {
    const draft = drafts[carrier.id];
    if (!draft) return;
    setSavingId(carrier.id);
    try {
      const response: any = await apiClient.put(`/shipping-companies/${carrier.id}`, {
        autoCreateShipments: Boolean(draft.autoCreateShipments),
        ...(draft.autoCreateShipments
          ? { shipmentCreateTrigger: draft.shipmentCreateTrigger }
          : {}),
        routingPriority: draft.routingPriority,
        coverageGovernorates: draft.coverageGovernorates,
        maxCodAmount: draft.maxCodAmount,
        dailyLimit: draft.dailyLimit,
      });
      if (response?.data?.success) {
        toast.success(`تم حفظ قواعد التوزيع لشركة ${carrier.name}`);
        await loadCarriers();
      } else {
        toast.error(response?.data?.error || response?.data?.message || "تعذر حفظ القواعد");
      }
    } catch (error: any) {
      toast.error(
        error?.response?.data?.error ||
          error?.response?.data?.message ||
          error?.message ||
          "تعذر حفظ القواعد",
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4" dir="rtl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            to="/shipping-companies"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
          >
            <ArrowRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
            شركات الشحن
          </Link>
          <h1 className="mt-2 flex items-center gap-2 text-xl font-bold text-foreground">
            <TruckIcon className="h-5 w-5 text-primary" aria-hidden="true" />
            قواعد التوزيع التلقائي للشحن
          </h1>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            مجموعات التوزيع تحدد الشركة لكل طلب: أولوية، تبادل متساوٍ، أوزان، أو دفعات بحصص.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadCarriers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-background px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-muted active:scale-[0.98] disabled:opacity-50"
        >
          <ArrowPathIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          تحديث
        </button>
      </div>

      <div className="grid grid-cols-1 gap-2 rounded-xl border border-border/70 bg-card p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
        {[
          { n: "1", title: "شركة مفعّلة وإنشاء تلقائي", desc: "وتوقيت الإنشاء مطابق لمرحلة الطلب" },
          { n: "2", title: "أهلية الشركة", desc: "التغطية، حد COD، والحد اليومي" },
          { n: "3", title: "المجموعة النشطة", desc: "تبادل / أوزان / دفعات بحصص / أولوية" },
          { n: "4", title: "الاحتياطي عند النفاد", desc: "العضو التالي، شركة بديلة، أو إيقاف وتنبيه" },
        ].map((step) => (
          <div key={step.n} className="flex items-start gap-2">
            <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
              {step.n}
            </span>
            <div>
              <div className="font-semibold text-foreground">{step.title}</div>
              <div className="mt-0.5 leading-relaxed text-muted-foreground">{step.desc}</div>
            </div>
          </div>
        ))}
      </div>

      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
        <ExclamationTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
        مع وجود مجموعة نشطة، كل الشركات المتكاملة (بما فيها Turbo) تدخل نفس محرك التوزيع. بدون مجموعات، Turbo يظل بمساره التلقائي المنفصل.
      </p>

      <DistributionGroupsPanel />
      <DistributionSimulatorPanel />

      <div className="flex flex-wrap items-end justify-between gap-2 pt-1">
        <div>
          <h2 className="text-sm font-bold text-foreground">إعدادات أهلية الشركات</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            التغطية، حد COD، الحد اليومي، والتوقيت لكل شركة قبل ما تدخل في المجموعات.
          </p>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border/70 bg-card p-8 text-center text-xs text-muted-foreground">
          جاري تحميل شركات الشحن...
        </div>
      ) : loadError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
          {loadError}
        </div>
      ) : carriers.length === 0 ? (
        <div className="rounded-xl border border-border/70 bg-card p-8 text-center text-sm text-muted-foreground">
          لا توجد شركات شحن مسجلة. أضف شركة شحن أولاً من صفحة شركات الشحن.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          {carriers.map((carrier) => {
            const draft = drafts[carrier.id] || toDraft(carrier);
            const dirty = Boolean(dirtyById[carrier.id]);
            const saving = savingId === carrier.id;
            return (
              <form
                key={carrier.id}
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSave(carrier);
                }}
                className="border-b border-border/60 p-4 last:border-b-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-foreground">{carrier.name}</h2>
                    <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                      {carrier.providerKey || "MANUAL"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        carrier.isActive
                          ? "bg-primary/10 text-primary"
                          : "border border-border/70 text-muted-foreground"
                      }`}
                    >
                      {carrier.isActive ? "مفعّلة" : "متوقفة"}
                    </span>
                    {!carrier.isActive ? (
                      <span className="text-[10px] text-muted-foreground">لا تدخل في التوزيع التلقائي</span>
                    ) : null}
                  </div>
                  <button
                    type="submit"
                    disabled={saving || !dirty}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
                  >
                    {saving ? (
                      <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {saving ? "جاري الحفظ..." : "حفظ القواعد"}
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
                  <div className="lg:col-span-2">
                    <label className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
                      <input
                        type="checkbox"
                        checked={draft.autoCreateShipments}
                        onChange={(event) =>
                          updateDraft(carrier.id, { autoCreateShipments: event.target.checked })
                        }
                        className="h-3.5 w-3.5 rounded border-border accent-primary"
                      />
                      إنشاء الشحنات تلقائياً
                    </label>
                    <select
                      aria-label={`توقيت الإنشاء التلقائي لـ ${carrier.name}`}
                      value={draft.shipmentCreateTrigger}
                      disabled={!draft.autoCreateShipments}
                      onChange={(event) =>
                        updateDraft(carrier.id, {
                          shipmentCreateTrigger: event.target.value as RoutingDraft["shipmentCreateTrigger"],
                        })
                      }
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                    >
                      <option value="ON_ORDER">عند إنشاء الطلب</option>
                      <option value="ON_CONFIRM">عند تأكيد الطلب</option>
                      <option value="ON_READY">عند الجاهزية للشحن</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor={`priority-${carrier.id}`} className="mb-1 block text-[11px] font-semibold text-foreground">
                      الأولوية
                    </label>
                    <input
                      id={`priority-${carrier.id}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={draft.routingPriority}
                      onChange={(event) => updateDraft(carrier.id, { routingPriority: event.target.value })}
                      placeholder="100"
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div>
                    <label htmlFor={`maxCod-${carrier.id}`} className="mb-1 block text-[11px] font-semibold text-foreground">
                      أقصى COD (ج.م)
                    </label>
                    <input
                      id={`maxCod-${carrier.id}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={draft.maxCodAmount}
                      onChange={(event) => updateDraft(carrier.id, { maxCodAmount: event.target.value })}
                      placeholder="بدون حد"
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div>
                    <label htmlFor={`daily-${carrier.id}`} className="mb-1 block text-[11px] font-semibold text-foreground">
                      الحد اليومي للشحنات
                    </label>
                    <input
                      id={`daily-${carrier.id}`}
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={draft.dailyLimit}
                      onChange={(event) => updateDraft(carrier.id, { dailyLimit: event.target.value })}
                      placeholder="بدون حد"
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </div>

                  <div className="sm:col-span-2 lg:col-span-2">
                    <label htmlFor={`coverage-${carrier.id}`} className="mb-1 block text-[11px] font-semibold text-foreground">
                      المحافظات المغطاة
                    </label>
                    <input
                      id={`coverage-${carrier.id}`}
                      type="text"
                      value={draft.coverageGovernorates}
                      onChange={(event) => updateDraft(carrier.id, { coverageGovernorates: event.target.value })}
                      placeholder="فارغ = كل المحافظات"
                      className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
                    />
                  </div>
                </div>
              </form>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AutoDistributionRules;
