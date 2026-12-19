import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowPathIcon, CheckIcon, ChevronDownIcon, TruckIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { listToText, textToList } from "./groupModel";
import GovernorateMultiSelect from "./GovernorateMultiSelect";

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

const TRIGGERS: Array<{ value: RoutingDraft["shipmentCreateTrigger"]; label: string }> = [
  { value: "ON_ORDER", label: "عند إنشاء الطلب" },
  { value: "ON_CONFIRM", label: "عند تأكيد الطلب" },
  { value: "ON_READY", label: "عند الجاهزية للشحن" },
];

const TRIGGER_LABELS: Record<RoutingDraft["shipmentCreateTrigger"], string> = {
  ON_ORDER: "عند إنشاء الطلب",
  ON_CONFIRM: "عند تأكيد الطلب",
  ON_READY: "عند الجاهزية للشحن",
};

const CONTROL_CLASS =
  "h-11 w-full rounded-lg border border-border/80 bg-background px-3 text-base text-foreground outline-hidden transition-colors caret-primary placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:cursor-not-allowed disabled:opacity-50 sm:h-9 sm:px-2.5 sm:text-xs";
const NUMBER_CLASS = `${CONTROL_CLASS} font-mono tabular-nums`;
const LABEL_CLASS = "mb-1 block text-[11px] font-semibold text-foreground";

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

const CarrierEligibilityPanel: React.FC = () => {
  const [carriers, setCarriers] = useState<CarrierRow[]>([]);
  const [initialDrafts, setInitialDrafts] = useState<Record<string, RoutingDraft>>({});
  const [drafts, setDrafts] = useState<Record<string, RoutingDraft>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadCarriers = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response: any = await apiClient.get("/shipping-companies", {
        params: { all: "true", includeAllAccounts: "true", status: "active" },
      });
      const list: CarrierRow[] = Array.isArray(response?.data?.data) ? response.data.data : [];
      const active = list
        .filter((carrier) => carrier.isActive === true)
        .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "ar"));
      const nextDrafts: Record<string, RoutingDraft> = {};
      for (const carrier of active) nextDrafts[carrier.id] = toDraft(carrier);
      setCarriers(active);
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
    <section data-testid="carrier-eligibility-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-foreground">أهلية الشركات</h2>
          {!loading && !loadError ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
              {carriers.length}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => void loadCarriers()}
          disabled={loading}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-50 sm:h-8"
        >
          <ArrowPathIcon className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          تحديث
        </button>
      </div>

      {loading && carriers.length === 0 ? (
        <div className="border-t border-border/60 px-4 py-4 sm:px-5" aria-label="جاري تحميل الشركات">
          <div className="space-y-3">
            {[0, 1, 2].map((item) => (
              <div key={item} className="flex animate-pulse items-center gap-3">
                <div className="size-10 rounded-xl bg-muted/70" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-32 rounded bg-muted/70" />
                  <div className="h-2.5 w-56 max-w-full rounded bg-muted/50" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : loadError && carriers.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-5 sm:px-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">تعذر تحميل إعدادات الشركات</h3>
            <p className="mt-1 text-xs text-destructive">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadCarriers()}
            className="inline-flex h-10 items-center rounded-lg border border-border/80 bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.98] sm:h-9"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : carriers.length === 0 ? (
        <div className="flex flex-col items-start gap-3 border-t border-border/60 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <TruckIcon className="size-5" aria-hidden="true" />
            </span>
            <h3 className="text-sm font-semibold text-foreground">لا توجد شركات شحن مفعّلة</h3>
          </div>
          <Link
            to="/shipping-companies"
            className="inline-flex h-10 items-center rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 active:scale-[0.98] sm:h-9"
          >
            شركات الشحن
          </Link>
        </div>
      ) : (
        <>
          {loadError ? (
            <div className="mx-4 mb-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive sm:mx-5">
              {loadError}
            </div>
          ) : null}
          <div className="border-t border-border/60">
            {carriers.map((carrier) => {
              const draft = drafts[carrier.id] || toDraft(carrier);
              const dirty = Boolean(dirtyById[carrier.id]);
              const saving = savingId === carrier.id;
              const expanded = expandedId === carrier.id;
              const panelId = `carrier-rules-${carrier.id}`;
              const toggle = () => setExpandedId(expanded ? null : carrier.id);
              const triggerId = `trigger-${carrier.id}`;
              return (
                <div key={carrier.id} className="border-t border-border/60 first:border-t-0" data-testid={`carrier-rule-${carrier.id}`}>
                  <div className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary" aria-hidden="true">
                      <TruckIcon className="size-[18px]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="min-w-0 text-sm font-semibold leading-6 text-foreground">
                          <button
                            type="button"
                            onClick={toggle}
                            aria-expanded={expanded}
                            aria-controls={panelId}
                            className="rounded-sm text-start underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70"
                          >
                            {carrier.name}
                          </button>
                        </h3>
                        <span className="font-mono text-[10px] text-muted-foreground" dir="ltr">
                          {carrier.providerKey || "MANUAL"}
                        </span>
                        <span className="rounded-md border border-primary/15 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                          مفعّلة
                        </span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span>
                          الإنشاء التلقائي:{" "}
                          <span className="font-medium text-foreground">
                            {draft.autoCreateShipments ? TRIGGER_LABELS[draft.shipmentCreateTrigger] : "متوقف"}
                          </span>
                        </span>
                        <span>
                          الأولوية:{" "}
                          <bdi dir="ltr" className="font-mono font-semibold tabular-nums text-foreground">
                            {draft.routingPriority || "100"}
                          </bdi>
                        </span>
                        <span className="hidden sm:inline">
                          الحد اليومي:{" "}
                          {draft.dailyLimit ? (
                            <bdi dir="ltr" className="font-mono font-semibold tabular-nums text-foreground">
                              {draft.dailyLimit}
                            </bdi>
                          ) : (
                            "بلا حد"
                          )}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={toggle}
                      aria-label={expanded ? `إغلاق إعدادات ${carrier.name}` : `فتح إعدادات ${carrier.name}`}
                      aria-expanded={expanded}
                      aria-controls={panelId}
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.97] sm:size-8"
                    >
                      <ChevronDownIcon className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
                    </button>
                  </div>

                  {expanded ? (
                    <form
                      id={panelId}
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleSave(carrier);
                      }}
                      className="border-t border-border/50 bg-muted/15 px-4 py-4 sm:px-5"
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <label className="inline-flex cursor-pointer items-center gap-2.5 text-xs font-semibold text-foreground">
                          <input
                            type="checkbox"
                            checked={draft.autoCreateShipments}
                            onChange={(event) =>
                              updateDraft(carrier.id, { autoCreateShipments: event.target.checked })
                            }
                            className="peer sr-only"
                          />
                          <span
                            aria-hidden="true"
                            className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border border-border/70 bg-muted transition-colors after:absolute after:start-0.5 after:top-0.5 after:size-3.5 after:rounded-full after:bg-card after:shadow-xs after:transition-[inset-inline-start] peer-checked:border-primary peer-checked:bg-primary peer-checked:after:start-[1.125rem] peer-focus-visible:ring-2 peer-focus-visible:ring-primary/70 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background"
                          />
                          إنشاء الشحنات تلقائياً
                        </label>
                        <div className="flex items-center gap-2">
                          <label htmlFor={triggerId} className="shrink-0 text-[11px] font-medium text-muted-foreground">
                            التوقيت
                          </label>
                          <select
                            id={triggerId}
                            aria-label={`توقيت الإنشاء التلقائي لـ ${carrier.name}`}
                            value={draft.shipmentCreateTrigger}
                            disabled={!draft.autoCreateShipments}
                            onChange={(event) =>
                              updateDraft(carrier.id, {
                                shipmentCreateTrigger: event.target.value as RoutingDraft["shipmentCreateTrigger"],
                              })
                            }
                            className={`${CONTROL_CLASS} w-full min-w-0 sm:w-44`}
                          >
                            {TRIGGERS.map((item) => (
                              <option key={item.value} value={item.value}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div>
                          <label htmlFor={`priority-${carrier.id}`} className={LABEL_CLASS}>
                            الأولوية
                          </label>
                          <input
                            id={`priority-${carrier.id}`}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            dir="ltr"
                            value={draft.routingPriority}
                            onChange={(event) => updateDraft(carrier.id, { routingPriority: event.target.value })}
                            placeholder="100"
                            className={`${NUMBER_CLASS} text-start`}
                          />
                        </div>
                        <div>
                          <label htmlFor={`maxCod-${carrier.id}`} className={LABEL_CLASS}>
                            أقصى COD (ج.م)
                          </label>
                          <input
                            id={`maxCod-${carrier.id}`}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            dir="ltr"
                            value={draft.maxCodAmount}
                            onChange={(event) => updateDraft(carrier.id, { maxCodAmount: event.target.value })}
                            placeholder="بدون حد"
                            className={`${NUMBER_CLASS} text-start`}
                          />
                        </div>
                        <div>
                          <label htmlFor={`daily-${carrier.id}`} className={LABEL_CLASS}>
                            الحد اليومي للشحنات
                          </label>
                          <input
                            id={`daily-${carrier.id}`}
                            type="number"
                            min={0}
                            step={1}
                            inputMode="numeric"
                            dir="ltr"
                            value={draft.dailyLimit}
                            onChange={(event) => updateDraft(carrier.id, { dailyLimit: event.target.value })}
                            placeholder="بدون حد"
                            className={`${NUMBER_CLASS} text-start`}
                          />
                        </div>
                        <div className="col-span-2 lg:col-span-4">
                          <GovernorateMultiSelect
                            label="المحافظات المغطاة"
                            value={textToList(draft.coverageGovernorates)}
                            onChange={(next) =>
                              updateDraft(carrier.id, { coverageGovernorates: listToText(next) })
                            }
                            emptyLabel="كل المحافظات"
                            testId={`carrier-coverage-${carrier.id}`}
                          />
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border/60 pt-3">
                        <button
                          type="submit"
                          disabled={saving || !dirty}
                          className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 sm:h-9"
                        >
                          {saving ? (
                            <ArrowPathIcon className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <CheckIcon className="size-3.5" aria-hidden="true" />
                          )}
                          {saving ? "جاري الحفظ..." : "حفظ القواعد"}
                        </button>
                        {dirty ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                            <span className="size-1.5 rounded-full bg-destructive" aria-hidden="true" />
                            تغييرات غير محفوظة
                          </span>
                        ) : null}
                      </div>
                    </form>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
};

export default CarrierEligibilityPanel;
