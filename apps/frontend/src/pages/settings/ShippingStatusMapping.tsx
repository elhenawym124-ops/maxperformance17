import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  ArrowRight,
  History as HistoryIcon,
  Loader2,
  RotateCcw,
  Save,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../services/apiClient";

type MappingEntry = { orderStatus: string | null; paymentStatus: string | null };
type StatusMapping = Record<string, MappingEntry>;

interface StatusDefinition {
  key: string;
  labelAr: string;
  labelEn: string;
  defaultOrderStatus: string | null;
  defaultPaymentStatus: string | null;
}

interface HistoryChange {
  key: string;
  from: MappingEntry;
  to: MappingEntry;
}

interface HistoryEntry {
  at: string;
  byName?: string | null;
  by?: string | null;
  changes: HistoryChange[];
}

interface ProviderMapping {
  providerKey: string;
  name: string;
  carrierIds: string[];
  accounts?: CarrierAccountMapping[];
  rawStatuses?: RawStatusDefinition[];
  isActive: boolean;
  supported: boolean;
  statuses: StatusDefinition[];
  mapping: StatusMapping | null;
  rawMapping?: RawMapping;
  defaults: StatusMapping | null;
  customized: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  history: HistoryEntry[];
}

interface RawStatusDefinition {
  key: string;
  statusId: string;
  bucket: string;
  labelAr: string;
  labelEn: string;
}

interface RawMappingEntry {
  orderStatus: string | null;
  paymentStatus: string | null;
}

type RawMapping = Record<string, RawMappingEntry>;
type RawDraft = Record<string, { orderStatus: string; paymentStatus: string }>;

const RAW_INHERIT = "__inherit__";

const buildRawDraft = (
  rawStatuses: RawStatusDefinition[],
  rawMapping: RawMapping | undefined,
): RawDraft =>
  Object.fromEntries(
    rawStatuses.map((status) => {
      const hasOverride = Boolean(
        rawMapping && Object.prototype.hasOwnProperty.call(rawMapping, status.key),
      );
      return [
        status.key,
        {
          orderStatus: hasOverride ? rawMapping?.[status.key]?.orderStatus || "" : RAW_INHERIT,
          paymentStatus: hasOverride ? rawMapping?.[status.key]?.paymentStatus || "" : RAW_INHERIT,
        },
      ];
    }),
  );

const buildRawMappingFromDraft = (
  rawStatuses: RawStatusDefinition[],
  rawDraft: RawDraft,
  mapping: StatusMapping | null | undefined,
): RawMapping => {
  const result: RawMapping = {};
  for (const status of rawStatuses) {
    const entry = rawDraft[status.key];
    if (!entry) continue;
    const baseline = mapping?.[status.bucket] || { orderStatus: null, paymentStatus: null };
    const orderStatus =
      entry.orderStatus === RAW_INHERIT ? baseline.orderStatus ?? null : entry.orderStatus || null;
    const paymentStatus =
      entry.paymentStatus === RAW_INHERIT ? baseline.paymentStatus ?? null : entry.paymentStatus || null;
    const next = {
      orderStatus,
      paymentStatus,
    };
    if (next.orderStatus !== (baseline.orderStatus ?? null) || next.paymentStatus !== (baseline.paymentStatus ?? null)) {
      result[status.key] = next;
    }
  }
  return result;
};

const sortRawMapping = (rawMapping: RawMapping | undefined): RawMapping =>
  Object.fromEntries(
    Object.entries(rawMapping || {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, value]) => [key, value]),
  );

const EMPTY_RAW_STATUSES: RawStatusDefinition[] = [];
const EMPTY_RAW_MAPPING: RawMapping = {};

interface CarrierAccountMapping {
  id: string;
  name: string;
  isActive: boolean;
  hasOverride: boolean;
  mapping: StatusMapping | null;
  rawMapping?: RawMapping;
  customized: boolean;
  updatedAt: string | null;
  updatedByName: string | null;
  history: HistoryEntry[];
}

interface PaymentStatusOption {
  value: string;
  labelAr: string;
  labelEn: string;
}

interface OrderStatusOption {
  code: string;
  name: string;
}

const cloneMapping = (mapping: StatusMapping | null | undefined): StatusMapping =>
  JSON.parse(JSON.stringify(mapping || {})) as StatusMapping;

export const ShippingStatusMapping: React.FC = () => {
  const { i18n } = useTranslation();
  const isRtl = String(i18n.language || "").startsWith("ar");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [providers, setProviders] = useState<ProviderMapping[]>([]);
  const [paymentOptions, setPaymentOptions] = useState<PaymentStatusOption[]>([]);
  const [orderStatuses, setOrderStatuses] = useState<OrderStatusOption[]>([]);
  const [selectedKey, setSelectedKey] = useState("");
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [draft, setDraft] = useState<StatusMapping>({});
  const [rawDraft, setRawDraft] = useState<RawDraft>({});
  const [canEdit, setCanEdit] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError(false);
      const [mappingsRes, statusesRes] = await Promise.all([
        apiClient.get<any>("/settings/shipping-status-mappings"),
        apiClient.get<any>("/order-status?statusType=order"),
      ]);
      if (!mappingsRes.data?.success) throw new Error("mappings load failed");
      if (!statusesRes.data?.success || !Array.isArray(statusesRes.data.data)) throw new Error("statuses load failed");

      const list = (mappingsRes.data.data.providers || []) as ProviderMapping[];
      setProviders(list);
      setPaymentOptions((mappingsRes.data.data.paymentStatuses || []) as PaymentStatusOption[]);
      setOrderStatuses(statusesRes.data.data as OrderStatusOption[]);
      setCanEdit(mappingsRes.data.data.canEdit !== false);
      setSelectedKey((current) => {
        if (current && list.some((provider) => provider.providerKey === current)) return current;
        return (
          list.find((provider) => provider.supported && provider.isActive)?.providerKey ||
          list.find((provider) => provider.supported)?.providerKey ||
          list[0]?.providerKey ||
          ""
        );
      });
    } catch (error) {
      console.error("Error loading carrier status mappings:", error);
      setLoadError(true);
      toast.error("تعذر تحميل ربط حالات شركات الشحن");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const selectedProvider = useMemo(
    () => providers.find((provider) => provider.providerKey === selectedKey) || null,
    [providers, selectedKey],
  );
  const selectedAccount = useMemo(
    () => selectedProvider?.accounts?.find((account) => account.id === selectedAccountId) || null,
    [selectedProvider, selectedAccountId],
  );
  const activeMapping = selectedAccount ? selectedAccount.mapping : selectedProvider?.mapping || null;
  const activeCustomized = selectedAccount
    ? Boolean(selectedAccount.hasOverride)
    : Boolean(selectedProvider?.customized);
  const activeUpdatedAt = selectedAccount ? selectedAccount.updatedAt : selectedProvider?.updatedAt || null;
  const activeUpdatedByName = selectedAccount
    ? selectedAccount.updatedByName
    : selectedProvider?.updatedByName || null;
  const activeHistory = selectedAccount ? selectedAccount.history : selectedProvider?.history || [];
  const rawStatuses = selectedProvider?.rawStatuses || EMPTY_RAW_STATUSES;
  const activeRawMapping =
    (selectedAccount ? selectedAccount.rawMapping : selectedProvider?.rawMapping) || EMPTY_RAW_MAPPING;
  const rawInitialDraft = useMemo(
    () => buildRawDraft(rawStatuses, activeRawMapping),
    [rawStatuses, activeRawMapping],
  );
  const nextRawMapping = useMemo(
    () => buildRawMappingFromDraft(rawStatuses, rawDraft, draft),
    [rawStatuses, rawDraft, draft],
  );
  const rawHasChanges =
    JSON.stringify(sortRawMapping(nextRawMapping)) !==
    JSON.stringify(sortRawMapping(activeRawMapping));

  useEffect(() => {
    setDraft(cloneMapping(activeMapping));
    setRawDraft(rawInitialDraft);
    setShowAllHistory(false);
  }, [selectedProvider?.providerKey, selectedAccountId, activeMapping, rawInitialDraft]);

  const hasChanges =
    Boolean(activeMapping) &&
    (JSON.stringify(draft) !== JSON.stringify(activeMapping || {}) || rawHasChanges);
  const changedKeys = useMemo(
    () => {
      const changed = new Set(
        Object.keys(draft).filter(
          (key) => JSON.stringify(draft[key]) !== JSON.stringify(activeMapping?.[key]),
        ),
      );
      for (const status of rawStatuses) {
        const current = rawDraft[status.key];
        const initial = rawInitialDraft[status.key];
        if (current && initial && (current.orderStatus !== initial.orderStatus || current.paymentStatus !== initial.paymentStatus)) {
          changed.add(status.bucket);
        }
      }
      return changed;
    },
    [draft, activeMapping, rawStatuses, rawDraft, rawInitialDraft],
  );

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasChanges) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasChanges]);

  useEffect(() => {
    if (!hasChanges) return;
    const handleAnchorClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      const anchor = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      if (!window.confirm("عندك تغييرات غير محفوظة. تحب تسيبها وتكمل؟")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    document.addEventListener("click", handleAnchorClick, true);
    return () => document.removeEventListener("click", handleAnchorClick, true);
  }, [hasChanges]);

  useEffect(() => {
    if (!hasChanges) return;
    let isRestoring = false;
    const handleBrowserBack = (event: PopStateEvent) => {
      if (isRestoring) {
        isRestoring = false;
        return;
      }
      if (window.confirm("عندك تغييرات غير محفوظة. تحب تسيبها وترجع؟")) return;
      event.stopImmediatePropagation();
      isRestoring = true;
      window.history.forward();
    };
    window.addEventListener("popstate", handleBrowserBack, true);
    return () => window.removeEventListener("popstate", handleBrowserBack, true);
  }, [hasChanges]);

  const getOrderStatusName = (code: string | null) => {
    if (!code) return "";
    return orderStatuses.find((status) => status.code === code)?.name || code;
  };

  const getPaymentStatusName = (code: string | null) => {
    if (!code) return "";
    const option = paymentOptions.find((item) => item.value === code);
    return option ? (isRtl ? option.labelAr : option.labelEn) : code;
  };

  const formatChangeCount = (count: number) => {
    if (count === 1) return "تغيير واحد";
    if (count === 2) return "تغييران";
    if (count <= 10) return `${count} تغييرات`;
    return `${count} تغييرًا`;
  };

  const updateField = (statusKey: string, field: keyof MappingEntry, value: string) => {
    setDraft((previous) => ({
      ...previous,
      [statusKey]: {
        orderStatus: previous[statusKey]?.orderStatus ?? null,
        paymentStatus: previous[statusKey]?.paymentStatus ?? null,
        [field]: value || null,
      },
    }));
  };

  const updateRawField = (rawKey: string, field: "orderStatus" | "paymentStatus", value: string) => {
    setRawDraft((previous) => ({
      ...previous,
      [rawKey]: {
        orderStatus: previous[rawKey]?.orderStatus ?? RAW_INHERIT,
        paymentStatus: previous[rawKey]?.paymentStatus ?? RAW_INHERIT,
        [field]: value,
      },
    }));
  };

  const getCoarseStatusLabel = (bucketKey: string) => {
    const status = selectedProvider?.statuses.find((item) => item.key === bucketKey);
    return status ? (isRtl ? status.labelAr : status.labelEn) : bucketKey;
  };

  const getHistoryKeyLabel = (key: string) => {
    const rawStatus = rawStatuses.find((status) => status.key === key);
    return rawStatus ? `${isRtl ? rawStatus.labelAr : rawStatus.labelEn} #${rawStatus.statusId}` : key;
  };

  const handleResetDraft = () => {
    if (!selectedProvider?.defaults) return;
    setDraft(cloneMapping(selectedProvider.defaults));
    setRawDraft(buildRawDraft(rawStatuses, EMPTY_RAW_MAPPING));
  };

  const handleSelectProvider = (nextKey: string) => {
    if (nextKey === selectedKey) return;
    if (hasChanges && !window.confirm("عندك تغييرات غير محفوظة. تحب تسيبها وتغيّر شركة الشحن؟")) return;
    setSelectedKey(nextKey);
    setSelectedAccountId(null);
  };

  const handleSelectAccount = (nextId: string) => {
    const normalized = nextId || null;
    if (normalized === selectedAccountId) return;
    if (hasChanges && !window.confirm("عندك تغييرات غير محفوظة. تحب تسيبها وتغيّر حساب الشحن؟")) return;
    setSelectedAccountId(normalized);
  };

  const applySavedState = (data: any, accountScope: boolean) => {
    if (!selectedProvider) return;
    setProviders((previous) =>
      previous.map((provider) => {
        if (provider.providerKey !== selectedProvider.providerKey) return provider;
        if (accountScope && selectedAccount) {
          return {
            ...provider,
            accounts: (provider.accounts || []).map((account) =>
              account.id === selectedAccount.id
                ? {
                    ...account,
                    mapping: data.mapping,
                    rawMapping: data.rawMapping || {},
                    customized: data.customized,
                    hasOverride: true,
                    updatedAt: data.updatedAt,
                    updatedByName: data.updatedByName,
                    history: data.history || [],
                  }
                : account,
            ),
          };
        }
        return {
          ...provider,
          mapping: data.mapping,
          rawMapping: data.rawMapping || {},
          defaults: data.defaults,
          customized: data.customized,
          updatedAt: data.updatedAt,
          updatedByName: data.updatedByName,
          history: data.history || [],
          accounts: (provider.accounts || []).map((account) =>
            account.hasOverride
              ? account
              : {
                  ...account,
                  mapping: data.mapping,
                  rawMapping: data.rawMapping || {},
                  customized: data.customized,
                  updatedAt: data.updatedAt,
                  updatedByName: data.updatedByName,
                  history: data.history || [],
                },
          ),
        };
      }),
    );
    setDraft(cloneMapping(data.mapping));
    setRawDraft(buildRawDraft(rawStatuses, data.rawMapping || {}));
  };

  const handleSave = async () => {
    if (!selectedProvider) return;
    const accountScope = Boolean(selectedAccount);
    try {
      setSaving(true);
      const response = await apiClient.put<any>(
        `/settings/shipping-status-mappings/${encodeURIComponent(selectedProvider.providerKey)}`,
        {
          mapping: draft,
          ...(rawStatuses.length ? { rawMapping: nextRawMapping } : {}),
          ...(selectedAccount ? { shippingCompanyId: selectedAccount.id } : {}),
        },
      );
      if (!response.data?.success) throw new Error("mapping save failed");
      const data = response.data.data;
      applySavedState(data, accountScope);
      if (data.changed) toast.success("تم حفظ ربط حالات الشحن بنجاح");
      else toast.info("لا توجد تغييرات جديدة لحفظها");
    } catch (error: unknown) {
      console.error("Error saving carrier status mapping:", error);
      const err = error as { response?: { data?: { message?: string } }; message?: string };
      const errorCode = (err.response?.data as { code?: string } | undefined)?.code;
      const errorMessage =
        errorCode === "INSUFFICIENT_PERMISSIONS"
          ? "مش عندك صلاحية تعديل إعدادات ربط حالات الشحن."
          : err.response?.data?.message || err.message;
      toast.error(errorMessage || "فشل حفظ ربط حالات الشحن");
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAccountOverride = async () => {
    if (!selectedProvider || !selectedAccount) return;
    if (!window.confirm("إلغاء تخصيص الحساب ده والرجوع لإعداد المزوّد العام؟")) return;
    try {
      setSaving(true);
      const response = await apiClient.delete<any>(
        `/settings/shipping-status-mappings/${encodeURIComponent(selectedProvider.providerKey)}/accounts/${encodeURIComponent(selectedAccount.id)}`,
      );
      if (!response.data?.success) throw new Error("mapping reset failed");
      const data = response.data.data;
      setProviders((previous) =>
        previous.map((provider) =>
          provider.providerKey === selectedProvider.providerKey
            ? {
                ...provider,
                accounts: (provider.accounts || []).map((account) =>
                  account.id === selectedAccount.id
                    ? {
                        ...account,
                        mapping: data.mapping,
                        rawMapping: data.rawMapping || {},
                        customized: data.customized,
                        hasOverride: false,
                        updatedAt: data.updatedAt,
                        updatedByName: data.updatedByName,
                        history: data.history || [],
                      }
                    : account,
                ),
              }
            : provider,
        ),
      );
      setSelectedAccountId(null);
      setDraft(cloneMapping(data.mapping));
      setRawDraft(buildRawDraft(rawStatuses, data.rawMapping || {}));
      toast.success("تم الرجوع لإعداد المزوّد العام");
    } catch (error: unknown) {
      console.error("Error resetting account mapping:", error);
      toast.error("فشل إلغاء تخصيص حساب الشحن");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[350px] text-muted-foreground gap-2.5" dir="rtl">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span className="text-xs font-medium">جاري تحميل ربط حالات شركات الشحن...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="p-4 sm:p-6 w-full min-w-0 max-w-5xl mx-auto" dir="rtl">
        <div className="bg-card border border-border/70 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <h1 className="text-sm font-bold text-foreground">تعذر تحميل ربط حالات شركات الشحن</h1>
              <p className="text-xs text-muted-foreground mt-1">لم يتم تحميل الإعدادات الحالية، ولم يتم حفظ أي تغيير.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchData}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-medium text-foreground hover:bg-muted active:scale-[0.98]"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 w-full min-w-0 max-w-6xl mx-auto space-y-5" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div className="flex items-center gap-2.5">
          <Link
            to="/shipping-companies"
            className="p-1.5 rounded-lg border border-border/70 bg-card hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <ArrowRight className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
              <Truck className="w-4 h-4 text-primary" />
              ربط حالات شركات الشحن
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">حدّد حالة الطلب وحالة الدفع لكل حالة شحن قادمة من الشركة</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasChanges && <span className="text-[11px] font-medium text-warning-foreground dark:text-warning">تغييرات غير محفوظة</span>}
          <button
            type="button"
            disabled={!canEdit || !hasChanges || saving || !selectedProvider?.defaults}
            onClick={() => setDraft(cloneMapping(selectedProvider?.defaults))}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-40 active:scale-[0.98]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>الرجوع للافتراضي</span>
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canEdit || saving || !hasChanges || !selectedProvider?.supported}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 shadow-2xs cursor-pointer active:scale-[0.98]"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{saving ? "جاري الحفظ..." : "حفظ جدول الحالات"}</span>
          </button>
        </div>
      </div>

      {!canEdit && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-xs text-warning-foreground dark:text-warning">
          وضع العرض فقط: مش عندك صلاحية تعديل إعدادات ربط حالات الشحن.
        </div>
      )}

      <div className="bg-card border border-border/70 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <label htmlFor="shipping-status-provider" className="text-xs font-semibold text-foreground">
          شركة الشحن
        </label>
        <select
          id="shipping-status-provider"
          value={selectedKey}
          onChange={(event) => handleSelectProvider(event.target.value)}
          disabled={saving}
          className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer sm:w-auto sm:min-w-56"
        >
          {providers.map((provider) => (
            <option key={provider.providerKey} value={provider.providerKey}>
              {provider.name}
              {provider.supported ? "" : " — غير مدعوم"}
              {provider.isActive ? "" : " (غير مفعّل)"}
            </option>
          ))}
        </select>
        {selectedProvider?.accounts && (selectedProvider.accounts.length > 1 || selectedProvider.accounts.some((account) => account.hasOverride)) && (
          <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto">
            <label htmlFor="shipping-status-account" className="shrink-0 text-xs font-semibold text-foreground">
              حساب الشحن
            </label>
            <select
              id="shipping-status-account"
              value={selectedAccountId || ""}
              onChange={(event) => handleSelectAccount(event.target.value)}
              disabled={saving}
              className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer sm:w-auto sm:min-w-48"
            >
              <option value="">الإعداد العام (كل الحسابات)</option>
              {selectedProvider.accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                  {account.hasOverride ? " — إعداد خاص" : " — يتبع الإعداد العام"}
                  {account.isActive ? "" : " (غير مفعّل)"}
                </option>
              ))}
            </select>
          </div>
        )}
        {activeCustomized && (
          <span className="rounded-full border border-primary/20 bg-primary/5 px-2 py-0.5 text-[11px] font-medium text-primary">
            {selectedAccount ? "إعداد خاص بالحساب" : "إعداد مخصص"}
          </span>
        )}
        {selectedAccount?.hasOverride && (
          <button
            type="button"
            onClick={handleRemoveAccountOverride}
            disabled={saving}
            className="rounded-lg border border-border/70 bg-card px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            إلغاء تخصيص الحساب
          </button>
        )}
        {activeUpdatedAt && (
          <span className="text-[11px] text-muted-foreground">
            آخر تعديل: {activeUpdatedByName || "مستخدم"} · {new Date(activeUpdatedAt).toLocaleString(isRtl ? "ar-EG" : "en-GB")}
          </span>
        )}
      </div>

      {!providers.length ? (
        <div className="bg-card border border-border/70 rounded-xl p-8 text-center text-xs text-muted-foreground">
          لا توجد شركات شحن مسجلة لهذه الشركة.
        </div>
      ) : !selectedProvider?.supported ? (
        <div className="bg-card border border-border/70 rounded-xl p-8 text-center text-xs text-muted-foreground">
          هذا المزوّد لا يدعم ضبط الحالات من الإعدادات.
        </div>
      ) : (
        <>
          <div className="bg-card border border-border/70 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
              <h2 className="text-xs font-semibold text-foreground">جدول ربط الحالات</h2>
              <span className="text-[11px] text-muted-foreground font-mono tabular-nums">
                {selectedProvider.providerKey}
                {selectedAccount ? ` · ${selectedAccount.name}` : ""}
              </span>
            </div>
            <div className="hidden min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,230px)_minmax(0,210px)] gap-3 border-b border-border/60 bg-muted/20 px-3 py-2 text-[11px] font-semibold text-muted-foreground sm:grid">
              <span>حالة الشحن</span>
              <span>حالة الطلب</span>
              <span>حالة الدفع</span>
            </div>
            <div className="divide-y divide-border/60">
              {selectedProvider.statuses.map((status) => {
                const entry = draft[status.key] || { orderStatus: null, paymentStatus: null };
                const isChanged = changedKeys.has(status.key);
                return (
                  <div
                    key={status.key}
                    className={`grid min-w-0 grid-cols-1 gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,230px)_minmax(0,210px)] sm:items-end ${isChanged ? "bg-warning/5" : ""}`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-medium text-foreground">{isRtl ? status.labelAr : status.labelEn}</p>
                        {isChanged && (
                          <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium text-warning-foreground dark:text-warning">
                            متغير
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground font-mono mt-0.5">{status.key}</p>
                    </div>
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                      <span className="sm:sr-only">حالة الطلب</span>
                      <select
                        aria-label={`حالة الطلب لحالة ${status.labelAr}`}
                        value={entry.orderStatus || ""}
                        onChange={(event) => updateField(status.key, "orderStatus", event.target.value)}
                        disabled={saving || !canEdit}
                        className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <option value="">-- لا تغيّر حالة الطلب --</option>
                        {orderStatuses
                          .filter((option) => option.code !== "TRASH")
                          .map((option) => (
                            <option key={option.code} value={option.code}>
                              {getOrderStatusName(option.code)}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                      <span className="sm:sr-only">حالة الدفع</span>
                      <select
                        aria-label={`حالة الدفع لحالة ${status.labelAr}`}
                        value={entry.paymentStatus || ""}
                        onChange={(event) => updateField(status.key, "paymentStatus", event.target.value)}
                        disabled={saving || !canEdit}
                        className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <option value="">-- لا تغيّر حالة الدفع --</option>
                        {paymentOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {isRtl ? option.labelAr : option.labelEn}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                );
              })}
            </div>
          </div>

          {rawStatuses.length > 0 && (
            <details className="bg-card border border-border/70 rounded-xl overflow-hidden">
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-foreground">
                <span>تخصيص الحالات الخام ({rawStatuses.length})</span>
                <span className="text-[11px] font-normal text-muted-foreground">اختياري</span>
              </summary>
              <div className="border-t border-border/60">
                <p className="px-4 py-2 text-[11px] text-muted-foreground">
                  الحالة الخامة المختارة هنا تسبق إعداد مجموعتها.
                </p>
                <div className="hidden min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,230px)_minmax(0,210px)] gap-3 border-y border-border/60 bg-muted/20 px-3 py-2 text-[11px] font-semibold text-muted-foreground sm:grid">
                  <span>الحالة الخامة</span>
                  <span>حالة الطلب</span>
                  <span>حالة الدفع</span>
                </div>
                <div className="divide-y divide-border/60">
                  {rawStatuses.map((rawStatus) => {
                    const entry = rawDraft[rawStatus.key] || {
                      orderStatus: RAW_INHERIT,
                      paymentStatus: RAW_INHERIT,
                    };
                    const bucket = draft[rawStatus.bucket] || { orderStatus: null, paymentStatus: null };
                    const initial = rawInitialDraft[rawStatus.key];
                    const isChanged =
                      Boolean(initial) &&
                      (entry.orderStatus !== initial.orderStatus || entry.paymentStatus !== initial.paymentStatus);
                    const inheritedOrder = bucket.orderStatus
                      ? getOrderStatusName(bucket.orderStatus)
                      : "بدون تغيير";
                    const inheritedPayment = bucket.paymentStatus
                      ? getPaymentStatusName(bucket.paymentStatus)
                      : "بدون تغيير";
                    return (
                      <div
                        key={rawStatus.key}
                        className={`grid min-w-0 grid-cols-1 gap-3 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,230px)_minmax(0,210px)] sm:items-end ${isChanged ? "bg-warning/5" : ""}`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-foreground">
                            {isRtl ? rawStatus.labelAr : rawStatus.labelEn}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono text-muted-foreground">
                            #{rawStatus.statusId} · {getCoarseStatusLabel(rawStatus.bucket)}
                          </p>
                        </div>
                        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                          <span className="sm:sr-only">حالة الطلب للحالة الخام</span>
                          <select
                            aria-label={`حالة الطلب للحالة الخام ${rawStatus.labelAr}`}
                            value={entry.orderStatus}
                            onChange={(event) => updateRawField(rawStatus.key, "orderStatus", event.target.value)}
                            disabled={saving || !canEdit}
                            className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <option value={RAW_INHERIT}>يتبع قاعدة المجموعة: {inheritedOrder}</option>
                            <option value="">-- لا تغيّر حالة الطلب --</option>
                            {orderStatuses
                              .filter((option) => option.code !== "TRASH")
                              .map((option) => (
                                <option key={option.code} value={option.code}>
                                  {getOrderStatusName(option.code)}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label className="flex min-w-0 flex-col gap-1 text-[11px] font-medium text-muted-foreground">
                          <span className="sm:sr-only">حالة الدفع للحالة الخام</span>
                          <select
                            aria-label={`حالة الدفع للحالة الخام ${rawStatus.labelAr}`}
                            value={entry.paymentStatus}
                            onChange={(event) => updateRawField(rawStatus.key, "paymentStatus", event.target.value)}
                            disabled={saving || !canEdit}
                            className="w-full min-w-0 max-w-full rounded-lg border border-border/70 bg-background px-3 py-1.5 text-xs text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <option value={RAW_INHERIT}>يتبع قاعدة المجموعة: {inheritedPayment}</option>
                            <option value="">-- لا تغيّر حالة الدفع --</option>
                            {paymentOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {isRtl ? option.labelAr : option.labelEn}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    );
                  })}
                </div>
              </div>
            </details>
          )}

          <div className="bg-primary/5 border border-primary/20 rounded-xl p-3.5 flex items-start gap-3">
            <AlertTriangle className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="text-xs text-muted-foreground leading-relaxed">
              الربط بيغيّر حالة الطلب وحالة الدفع فقط. حالة الشحنة ومرحلتها بتفضل جاية من شركة الشحن، والربط بيتطبّق على التحديثات الجديدة.
            </p>
          </div>

          {!!activeHistory.length && (
            <div className="bg-card border border-border/70 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <HistoryIcon className="w-4 h-4 text-primary" />
                <span>آخر التعديلات</span>
              </div>
              <div className="space-y-1.5">
                {(showAllHistory ? activeHistory : activeHistory.slice(0, 6)).map((item, index) => (
                  <details key={`${item.at}-${index}`} className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2 text-[11px]">
                    <summary className="cursor-pointer text-muted-foreground">
                      <span className="font-medium text-foreground">{item.byName || "مستخدم"}</span>
                      {" · "}
                      {new Date(item.at).toLocaleString(isRtl ? "ar-EG" : "en-GB")}
                      {" · "}
                      {formatChangeCount(item.changes.length)}
                    </summary>
                    <div className="mt-2 space-y-1.5">
                      {item.changes.map((change) => (
                        <div key={change.key} className="text-[11px] text-muted-foreground">
                          <span className="font-mono text-foreground">{getHistoryKeyLabel(change.key)}</span>
                          {change.from.orderStatus !== change.to.orderStatus && (
                            <p>
                              {"الطلب: "}
                              {change.from.orderStatus ? getOrderStatusName(change.from.orderStatus) : "بدون تغيير"}
                              {" ← "}
                              {change.to.orderStatus ? getOrderStatusName(change.to.orderStatus) : "بدون تغيير"}
                            </p>
                          )}
                          {change.from.paymentStatus !== change.to.paymentStatus && (
                            <p>
                              {"الدفع: "}
                              {change.from.paymentStatus ? getPaymentStatusName(change.from.paymentStatus) : "بدون تغيير"}
                              {" ← "}
                              {change.to.paymentStatus ? getPaymentStatusName(change.to.paymentStatus) : "بدون تغيير"}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
                {activeHistory.length > 6 && (
                  <button
                    type="button"
                    onClick={() => setShowAllHistory((previous) => !previous)}
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    {showAllHistory ? "عرض أقل" : `عرض كل السجل (${activeHistory.length})`}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {canEdit && hasChanges && selectedProvider?.supported && (
        <div className="sticky bottom-4 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-background/95 px-4 py-3 shadow-lg backdrop-blur sm:-mx-6 sm:px-6 lg:bottom-0">
          <span className="text-xs font-semibold text-warning-foreground dark:text-warning">
            تغييرات غير محفوظة · {changedKeys.size} حالة
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetDraft}
              disabled={saving}
              className="rounded-lg border border-border/70 bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50 active:scale-[0.98]"
            >
              الرجوع للافتراضي
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50 shadow-2xs cursor-pointer active:scale-[0.98]"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>{saving ? "جاري الحفظ..." : "حفظ جدول الحالات"}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShippingStatusMapping;
