import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowPathIcon,
  PauseIcon,
  PencilSquareIcon,
  PlayIcon,
  PlusIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";

interface CarrierOption {
  id: string;
  name: string;
  providerKey?: string | null;
  integrationMode?: string | null;
  isActive?: boolean;
}

interface GroupMember {
  id?: string;
  shippingCompanyId: string;
  carrierName?: string | null;
  carrierActive?: boolean;
  isActive: boolean;
  priority: number;
  weight: number;
  quota: number | null;
  cost?: number | null;
  etaDays?: number | null;
  batchOrder: number;
  usedCount?: number;
}

interface DistributionGroup {
  id: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  priority: number;
  strategy: string;
  resetPeriod: string;
  onExhausted: string;
  scope?: any;
  fallbackCarrierIds: string[];
  periodKey?: string;
  cursor?: number;
  decisionSeq?: number;
  members: GroupMember[];
}

interface MemberEditor {
  shippingCompanyId: string;
  isActive: boolean;
  priority: string;
  weight: string;
  quota: string;
  cost: string;
  etaDays: string;
  batchOrder: string;
}

interface GroupEditorState {
  id?: string;
  name: string;
  isActive: boolean;
  priority: string;
  strategy: string;
  resetPeriod: string;
  onExhausted: string;
  scopeGovs: string;
  scopeExcluded: string;
  scopeCities: string;
  scopeStoreIds: string;
  minCod: string;
  maxCod: string;
  minWeight: string;
  maxWeight: string;
  weekdays: number[];
  hourStart: string;
  hourEnd: string;
  productIds: string;
  excludeProductIds: string;
  fallbackCarrierIds: string[];
  members: MemberEditor[];
}

const STRATEGY_LABELS: Record<string, string> = {
  PRIORITY: "أولوية ثابتة",
  ROUND_ROBIN: "توزيع بالتساوي",
  WEIGHTED: "توزيع بأوزان",
  QUOTA_BATCH: "دفعات بحصص",
  LEAST_USED: "الأقل استخداماً",
  CHEAPEST: "الأقل تكلفة",
  FASTEST: "الأسرع توصيلاً",
};
const WEEKDAY_LABELS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const RESET_LABELS: Record<string, string> = {
  NONE: "بدون تصفير",
  DAILY: "تصفير يومي",
  WEEKLY: "تصفير أسبوعي",
  MONTHLY: "تصفير شهري",
};
const EXHAUSTED_LABELS: Record<string, string> = {
  NEXT_MEMBER: "العضو التالي",
  FALLBACK_CARRIER: "شركة بديلة",
  STOP_AND_ALERT: "إيقاف وتنبيه",
};

const listToText = (value: unknown): string => {
  if (Array.isArray(value)) return value.map((v) => String(v)).join("، ");
  return String(value || "");
};
const textToList = (value: string): string[] =>
  String(value || "")
    .split(/[,،\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

const blankMember = (carrierId: string, index: number): MemberEditor => ({
  shippingCompanyId: carrierId,
  isActive: true,
  priority: "100",
  weight: "1",
  quota: "",
  cost: "",
  etaDays: "",
  batchOrder: String(index),
});

const blankEditor = (carriers: CarrierOption[]): GroupEditorState => ({
  name: "",
  isActive: true,
  priority: "100",
  strategy: "ROUND_ROBIN",
  resetPeriod: "NONE",
  onExhausted: "NEXT_MEMBER",
  scopeGovs: "",
  scopeExcluded: "",
  scopeCities: "",
  scopeStoreIds: "",
  minCod: "",
  maxCod: "",
  minWeight: "",
  maxWeight: "",
  weekdays: [],
  hourStart: "",
  hourEnd: "",
  productIds: "",
  excludeProductIds: "",
  fallbackCarrierIds: [],
  members: carriers.length > 0 ? [blankMember(carriers[0].id, 0)] : [],
});

const editorFromGroup = (group: DistributionGroup): GroupEditorState => {
  const scope = group.scope && typeof group.scope === "object" ? group.scope : {};
  return {
    id: group.id,
    name: group.name || "",
    isActive: group.isActive !== false,
    priority: String(group.priority ?? 100),
    strategy: group.strategy || "PRIORITY",
    resetPeriod: group.resetPeriod || "NONE",
    onExhausted: group.onExhausted || "NEXT_MEMBER",
    scopeGovs: listToText(scope.governorates),
    scopeExcluded: listToText(scope.excludedGovernorates),
    scopeCities: listToText(scope.cities),
    scopeStoreIds: listToText(scope.storeIds),
    minCod: scope.minCod ? String(scope.minCod) : "",
    maxCod: scope.maxCod ? String(scope.maxCod) : "",
    minWeight: scope.minWeightKg ? String(scope.minWeightKg) : "",
    maxWeight: scope.maxWeightKg ? String(scope.maxWeightKg) : "",
    weekdays: Array.isArray(scope.weekdays)
      ? scope.weekdays.map(Number).filter((day: number) => Number.isInteger(day) && day >= 0 && day <= 6)
      : [],
    hourStart:
      scope.hourStart === undefined || scope.hourStart === null ? "" : String(scope.hourStart),
    hourEnd: scope.hourEnd === undefined || scope.hourEnd === null ? "" : String(scope.hourEnd),
    productIds: listToText(scope.productIds ?? scope.includeProductIds),
    excludeProductIds: listToText(scope.excludeProductIds),
    fallbackCarrierIds: Array.isArray(group.fallbackCarrierIds) ? group.fallbackCarrierIds : [],
    members: (group.members || []).map((member, index) => ({
      shippingCompanyId: member.shippingCompanyId,
      isActive: member.isActive !== false,
      priority: String(member.priority ?? 100),
      weight: String(member.weight ?? 1),
      quota: member.quota === null || member.quota === undefined ? "" : String(member.quota),
      cost: member.cost === null || member.cost === undefined ? "" : String(member.cost),
      etaDays: member.etaDays === null || member.etaDays === undefined ? "" : String(member.etaDays),
      batchOrder: String(member.batchOrder ?? index),
    })),
  };
};

const DistributionGroupsPanel: React.FC = () => {
  const [groups, setGroups] = useState<DistributionGroup[]>([]);
  const [carriers, setCarriers] = useState<CarrierOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [editor, setEditor] = useState<GroupEditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadGroups = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response: any = await apiClient.get("/shipping-companies/distribution/groups");
      if (response?.data?.success) {
        setGroups(Array.isArray(response.data.data) ? response.data.data : []);
        setCarriers(Array.isArray(response.data.carriers) ? response.data.carriers : []);
      } else {
        setLoadError(response?.data?.error || "تعذر تحميل مجموعات التوزيع");
      }
    } catch (error: any) {
      setLoadError(error?.response?.data?.error || error?.message || "تعذر تحميل مجموعات التوزيع");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  const carrierNameById = useMemo(
    () => new Map(carriers.map((carrier) => [carrier.id, carrier.name])),
    [carriers],
  );

  const patchEditor = (patch: Partial<GroupEditorState>) => {
    setEditor((previous) => (previous ? { ...previous, ...patch } : previous));
  };
  const patchMember = (index: number, patch: Partial<MemberEditor>) => {
    setEditor((previous) => {
      if (!previous) return previous;
      return {
        ...previous,
        members: previous.members.map((member, i) => (i === index ? { ...member, ...patch } : member)),
      };
    });
  };

  const handleSave = async () => {
    if (!editor || saving) return;
    if (!editor.name.trim()) {
      toast.error("اسم المجموعة مطلوب");
      return;
    }
    if (editor.members.length === 0 || editor.members.some((m) => !m.shippingCompanyId)) {
      toast.error("اختر شركة شحن لكل عضو في المجموعة");
      return;
    }
    const scope: Record<string, unknown> = {};
    const govs = textToList(editor.scopeGovs);
    const excluded = textToList(editor.scopeExcluded);
    const cities = textToList(editor.scopeCities);
    const storeIds = textToList(editor.scopeStoreIds);
    if (govs.length) scope.governorates = govs;
    if (excluded.length) scope.excludedGovernorates = excluded;
    if (cities.length) scope.cities = cities;
    if (storeIds.length) scope.storeIds = storeIds;
    if (Number(editor.minCod) > 0) scope.minCod = Number(editor.minCod);
    if (Number(editor.maxCod) > 0) scope.maxCod = Number(editor.maxCod);
    if (Number(editor.minWeight) > 0) scope.minWeightKg = Number(editor.minWeight);
    if (Number(editor.maxWeight) > 0) scope.maxWeightKg = Number(editor.maxWeight);
    if (editor.weekdays.length > 0) scope.weekdays = editor.weekdays;
    if (editor.hourStart !== "" && editor.hourEnd !== "") {
      scope.hourStart = Number(editor.hourStart);
      scope.hourEnd = Number(editor.hourEnd);
    }
    const productIds = textToList(editor.productIds);
    const excludeProductIds = textToList(editor.excludeProductIds);
    if (productIds.length) scope.productIds = productIds;
    if (excludeProductIds.length) scope.excludeProductIds = excludeProductIds;

    const payload = {
      name: editor.name.trim(),
      isActive: editor.isActive,
      priority: editor.priority === "" ? 100 : Number(editor.priority),
      strategy: editor.strategy,
      resetPeriod: editor.resetPeriod,
      onExhausted: editor.onExhausted,
      scope,
      fallbackCarrierIds: editor.fallbackCarrierIds,
      members: editor.members.map((member, index) => ({
        shippingCompanyId: member.shippingCompanyId,
        isActive: member.isActive,
        priority: member.priority === "" ? 100 : Number(member.priority),
        weight: member.weight === "" ? 1 : Number(member.weight),
        quota: member.quota.trim() === "" ? null : Number(member.quota),
        cost: member.cost.trim() === "" ? null : Number(member.cost),
        etaDays: member.etaDays.trim() === "" ? null : Number(member.etaDays),
        batchOrder: member.batchOrder === "" ? index : Number(member.batchOrder),
      })),
    };

    setSaving(true);
    try {
      const response: any = editor.id
        ? await apiClient.put(`/shipping-companies/distribution/groups/${editor.id}`, payload)
        : await apiClient.post("/shipping-companies/distribution/groups", payload);
      if (response?.data?.success) {
        toast.success(editor.id ? "تم تحديث مجموعة التوزيع" : "تم إنشاء مجموعة التوزيع");
        setEditor(null);
        await loadGroups();
      } else {
        toast.error(response?.data?.error || "تعذر حفظ مجموعة التوزيع");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "تعذر حفظ مجموعة التوزيع");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (group: DistributionGroup) => {
    setBusyId(group.id);
    try {
      const response: any = await apiClient.patch(
        `/shipping-companies/distribution/groups/${group.id}/toggle`,
        { isActive: !group.isActive },
      );
      if (response?.data?.success) {
        toast.success(group.isActive ? "تم إيقاف المجموعة" : "تم تفعيل المجموعة");
        await loadGroups();
      } else {
        toast.error(response?.data?.error || "تعذر تغيير حالة المجموعة");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "تعذر تغيير حالة المجموعة");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (group: DistributionGroup) => {
    if (!window.confirm(`حذف مجموعة «${group.name}» وكل عداداتها؟`)) return;
    setBusyId(group.id);
    try {
      const response: any = await apiClient.delete(
        `/shipping-companies/distribution/groups/${group.id}`,
      );
      if (response?.data?.success) {
        toast.success("تم حذف مجموعة التوزيع");
        if (editor?.id === group.id) setEditor(null);
        await loadGroups();
      } else {
        toast.error(response?.data?.error || "تعذر حذف المجموعة");
      }
    } catch (error: any) {
      toast.error(error?.response?.data?.error || error?.message || "تعذر حذف المجموعة");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-border/70 bg-card" data-testid="distribution-groups-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
        <div>
          <h2 className="text-sm font-bold text-foreground">مجموعات التوزيع</h2>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            المجموعة النشطة توزّع الطلبات بنفسها؛ لو مفيش مجموعة نشطة يشتغل الترتيب القديم.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadGroups()}
            disabled={loading}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
          >
            <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            تحديث
          </button>
          <button
            type="button"
            data-testid="new-distribution-group"
            onClick={() => setEditor(blankEditor(carriers))}
            disabled={carriers.length === 0}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-40"
          >
            <PlusIcon className="h-4 w-4" aria-hidden="true" />
            مجموعة جديدة
          </button>
        </div>
      </div>

      {editor ? (
        <form
          data-testid="group-editor"
          className="border-b border-border/60 bg-muted/20 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSave();
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-foreground">
              {editor.id ? "تعديل مجموعة التوزيع" : "إنشاء مجموعة توزيع"}
            </h3>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="إغلاق المحرر"
            >
              <XMarkIcon className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label htmlFor="dist-group-name" className="mb-1 block text-[11px] font-semibold text-foreground">
                اسم المجموعة
              </label>
              <input
                id="dist-group-name"
                data-testid="group-name"
                value={editor.name}
                onChange={(event) => patchEditor({ name: event.target.value })}
                placeholder="مثال: توزيع القاهرة اليومي"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
            </div>
            <div>
              <label htmlFor="dist-group-strategy" className="mb-1 block text-[11px] font-semibold text-foreground">
                الاستراتيجية
              </label>
              <select
                id="dist-group-strategy"
                data-testid="group-strategy"
                value={editor.strategy}
                onChange={(event) => patchEditor({ strategy: event.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
              >
                {Object.entries(STRATEGY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dist-group-reset" className="mb-1 block text-[11px] font-semibold text-foreground">
                فترة التصفير
              </label>
              <select
                id="dist-group-reset"
                data-testid="group-reset"
                value={editor.resetPeriod}
                onChange={(event) => patchEditor({ resetPeriod: event.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
              >
                {Object.entries(RESET_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dist-group-exhausted" className="mb-1 block text-[11px] font-semibold text-foreground">
                عند انتهاء الحصة
              </label>
              <select
                id="dist-group-exhausted"
                data-testid="group-exhausted"
                value={editor.onExhausted}
                onChange={(event) => patchEditor({ onExhausted: event.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none focus:border-primary"
              >
                {Object.entries(EXHAUSTED_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dist-group-priority" className="mb-1 block text-[11px] font-semibold text-foreground">
                أولوية المجموعة
              </label>
              <input
                id="dist-group-priority"
                data-testid="group-priority"
                type="number"
                min={0}
                value={editor.priority}
                onChange={(event) => patchEditor({ priority: event.target.value })}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-foreground">المحافظات المغطاة</span>
              <input
                data-testid="group-governorates"
                value={editor.scopeGovs}
                onChange={(event) => patchEditor({ scopeGovs: event.target.value })}
                placeholder="فاضي = كل المحافظات؛ مثال: القاهرة، الجيزة"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">محافظات مستبعدة</span>
              <input
                data-testid="group-excluded"
                value={editor.scopeExcluded}
                onChange={(event) => patchEditor({ scopeExcluded: event.target.value })}
                placeholder="مثال: أسوان"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">مدن محددة</span>
              <input
                data-testid="group-cities"
                value={editor.scopeCities}
                onChange={(event) => patchEditor({ scopeCities: event.target.value })}
                placeholder="فاضي = كل المدن"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">معرّفات المتاجر</span>
              <input
                value={editor.scopeStoreIds}
                onChange={(event) => patchEditor({ scopeStoreIds: event.target.value })}
                placeholder="فاضي = كل المتاجر"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">أقل COD (ج.م)</span>
              <input
                data-testid="group-min-cod"
                type="number"
                min={0}
                value={editor.minCod}
                onChange={(event) => patchEditor({ minCod: event.target.value })}
                placeholder="بدون حد"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">أقصى COD (ج.م)</span>
              <input
                data-testid="group-max-cod"
                type="number"
                min={0}
                value={editor.maxCod}
                onChange={(event) => patchEditor({ maxCod: event.target.value })}
                placeholder="بدون حد"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">أقل وزن (كجم)</span>
              <input
                data-testid="group-min-weight"
                type="number"
                min={0}
                step="0.1"
                value={editor.minWeight}
                onChange={(event) => patchEditor({ minWeight: event.target.value })}
                placeholder="بدون حد"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">أقصى وزن (كجم)</span>
              <input
                data-testid="group-max-weight"
                type="number"
                min={0}
                step="0.1"
                value={editor.maxWeight}
                onChange={(event) => patchEditor({ maxWeight: event.target.value })}
                placeholder="بدون حد"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">من الساعة</span>
              <input
                data-testid="group-hour-start"
                type="number"
                min={0}
                max={23}
                value={editor.hourStart}
                onChange={(event) => patchEditor({ hourStart: event.target.value })}
                placeholder="0 — 23"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div>
              <span className="mb-1 block text-[11px] font-semibold text-foreground">إلى الساعة</span>
              <input
                data-testid="group-hour-end"
                type="number"
                min={0}
                max={23}
                value={editor.hourEnd}
                onChange={(event) => patchEditor({ hourEnd: event.target.value })}
                placeholder="0 — 23"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs tabular-nums text-foreground outline-none focus:border-primary"
              />
            </div>
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-foreground">أيام العمل</span>
              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1.5">
                {WEEKDAY_LABELS.map((label, day) => (
                  <label key={label} className="inline-flex items-center gap-1 text-[11px] text-foreground">
                    <input
                      type="checkbox"
                      data-testid={`group-weekday-${day}`}
                      checked={editor.weekdays.includes(day)}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...new Set([...editor.weekdays, day])]
                          : editor.weekdays.filter((value) => value !== day);
                        patchEditor({ weekdays: next });
                      }}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-foreground">معرّفات منتجات محددة</span>
              <input
                data-testid="group-product-ids"
                value={editor.productIds}
                onChange={(event) => patchEditor({ productIds: event.target.value })}
                placeholder="فاضي = كل المنتجات"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <div className="sm:col-span-2">
              <span className="mb-1 block text-[11px] font-semibold text-foreground">منتجات مستبعدة</span>
              <input
                data-testid="group-exclude-product-ids"
                value={editor.excludeProductIds}
                onChange={(event) => patchEditor({ excludeProductIds: event.target.value })}
                placeholder="معرّفات مفصولة بفاصلة"
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-[11px] font-semibold text-foreground">
              <input
                type="checkbox"
                checked={editor.isActive}
                onChange={(event) => patchEditor({ isActive: event.target.checked })}
                className="h-3.5 w-3.5 rounded border-border accent-primary"
              />
              المجموعة نشطة
            </label>
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-[11px] font-bold text-foreground">أعضاء المجموعة</h4>
              <button
                type="button"
                data-testid="add-group-member"
                onClick={() => {
                  const used = new Set(editor.members.map((m) => m.shippingCompanyId));
                  const next = carriers.find((carrier) => !used.has(carrier.id)) || carriers[0];
                  patchEditor({
                    members: [
                      ...editor.members,
                      blankMember(next?.id || "", editor.members.length),
                    ],
                  });
                }}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-[11px] font-medium text-foreground hover:bg-muted"
              >
                <PlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                إضافة عضو
              </button>
            </div>
            <div className="mt-2 space-y-2">
              {editor.members.map((member, index) => (
                <div
                  key={index}
                  className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-background p-2 sm:grid-cols-12 sm:items-end"
                  data-testid={`group-member-row-${index}`}
                >
                  <div className="col-span-2 sm:col-span-3">
                    <label className="mb-1 block text-[10px] text-muted-foreground">شركة الشحن</label>
                    <select
                      data-testid={`member-carrier-${index}`}
                      value={member.shippingCompanyId}
                      onChange={(event) => patchMember(index, { shippingCompanyId: event.target.value })}
                      className="h-8 w-full rounded-md border border-border bg-card px-1.5 text-[11px] text-foreground outline-none focus:border-primary"
                    >
                      {carriers.map((carrier) => (
                        <option key={carrier.id} value={carrier.id}>
                          {carrier.name}{carrier.isActive === false ? " (موقوفة)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">الأولوية</label>
                    <input
                      data-testid={`member-priority-${index}`}
                      type="number"
                      min={0}
                      value={member.priority}
                      onChange={(event) => patchMember(index, { priority: event.target.value })}
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">الوزن/النسبة</label>
                    <input
                      data-testid={`member-weight-${index}`}
                      type="number"
                      min={1}
                      value={member.weight}
                      onChange={(event) => patchMember(index, { weight: event.target.value })}
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">الحصة (فاضي = بلا حد)</label>
                    <input
                      data-testid={`member-quota-${index}`}
                      type="number"
                      min={0}
                      value={member.quota}
                      onChange={(event) => patchMember(index, { quota: event.target.value })}
                      placeholder="بلا حد"
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">التكلفة (ج.م)</label>
                    <input
                      data-testid={`member-cost-${index}`}
                      type="number"
                      min={0}
                      step="0.01"
                      value={member.cost}
                      onChange={(event) => patchMember(index, { cost: event.target.value })}
                      placeholder="اختياري"
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">مدة التوصيل (يوم)</label>
                    <input
                      data-testid={`member-eta-${index}`}
                      type="number"
                      min={0}
                      value={member.etaDays}
                      onChange={(event) => patchMember(index, { etaDays: event.target.value })}
                      placeholder="اختياري"
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[10px] text-muted-foreground">ترتيب الدفعة</label>
                    <input
                      data-testid={`member-batch-${index}`}
                      type="number"
                      min={0}
                      value={member.batchOrder}
                      onChange={(event) => patchMember(index, { batchOrder: event.target.value })}
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-[11px] tabular-nums text-foreground outline-none focus:border-primary"
                    />
                  </div>
                  <div className="col-span-1 flex items-center gap-2 pb-1 sm:col-span-2 sm:justify-end">
                    <label className="inline-flex items-center gap-1 text-[10px] font-medium text-foreground">
                      <input
                        type="checkbox"
                        checked={member.isActive}
                        onChange={(event) => patchMember(index, { isActive: event.target.checked })}
                        className="h-3 w-3 rounded border-border accent-primary"
                      />
                      نشط
                    </label>
                    <button
                      type="button"
                      aria-label={`حذف العضو ${index + 1}`}
                      onClick={() =>
                        patchEditor({ members: editor.members.filter((_, i) => i !== index) })
                      }
                      className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    >
                      <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <h4 className="text-[11px] font-bold text-foreground">شركات بديلة عند الفشل أو انتهاء الحصص</h4>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5">
              {carriers.map((carrier) => {
                const checked = editor.fallbackCarrierIds.includes(carrier.id);
                return (
                  <label key={carrier.id} className="inline-flex items-center gap-1.5 text-[11px] text-foreground">
                    <input
                      type="checkbox"
                      data-testid={`fallback-carrier-${carrier.id}`}
                      checked={checked}
                      onChange={(event) => {
                        const next = event.target.checked
                          ? [...editor.fallbackCarrierIds, carrier.id]
                          : editor.fallbackCarrierIds.filter((id) => id !== carrier.id);
                        patchEditor({ fallbackCarrierIds: [...new Set(next)] });
                      }}
                      className="h-3.5 w-3.5 rounded border-border accent-primary"
                    />
                    {carrier.name}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="submit"
              data-testid="save-group"
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition hover:opacity-90 active:scale-[0.98] disabled:opacity-50"
            >
              {saving ? (
                <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : null}
              حفظ المجموعة
            </button>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="inline-flex h-9 items-center rounded-lg border border-border/80 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
            >
              إلغاء
            </button>
          </div>
        </form>
      ) : null}

      {loading && groups.length === 0 ? (
        <div className="p-6 text-center text-xs text-muted-foreground">جاري تحميل مجموعات التوزيع...</div>
      ) : loadError ? (
        <div className="p-4 text-xs text-destructive">{loadError}</div>
      ) : groups.length === 0 ? (
        <div className="p-6 text-center text-xs text-muted-foreground">
          لا توجد مجموعات توزيع بعد. أنشئ مجموعة لتفعيل التبادل أو الأوزان أو الدفعات.
        </div>
      ) : (
        <div className="divide-y divide-border/60">
          {groups.map((group) => (
            <div key={group.id} className="p-4" data-testid={`distribution-group-${group.name}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-foreground">{group.name}</h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        group.isActive
                          ? "bg-primary/10 text-primary"
                          : "border border-border/70 text-muted-foreground"
                      }`}
                    >
                      {group.isActive ? "نشطة" : "موقوفة"}
                    </span>
                    <span className="rounded-full border border-border/70 px-2 py-0.5 text-[10px] font-medium text-foreground">
                      {STRATEGY_LABELS[group.strategy] || group.strategy}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      أولوية {group.priority}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
                    <span>{RESET_LABELS[group.resetPeriod] || group.resetPeriod}</span>
                    <span>عند النفاد: {EXHAUSTED_LABELS[group.onExhausted] || group.onExhausted}</span>
                    <span>
                      النطاق:{" "}
                      {Array.isArray(group.scope?.governorates) && group.scope.governorates.length > 0
                        ? group.scope.governorates.join("، ")
                        : "كل المحافظات"}
                    </span>
                    {group.periodKey ? (
                      <span className="font-mono text-[10px]" dir="ltr">{group.periodKey}</span>
                    ) : null}
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleToggle(group)}
                    disabled={busyId === group.id}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
                  >
                    {group.isActive ? (
                      <PauseIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <PlayIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {group.isActive ? "إيقاف" : "تفعيل"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditor(editorFromGroup(group))}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    <PencilSquareIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(group)}
                    disabled={busyId === group.id}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/80 bg-background text-muted-foreground hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive disabled:opacity-50"
                    aria-label={`حذف مجموعة ${group.name}`}
                  >
                    <TrashIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-wrap gap-2" data-testid="group-counters">
                {group.members.map((member) => {
                  const name = member.carrierName || carrierNameById.get(member.shippingCompanyId) || member.shippingCompanyId;
                  const used = Number(member.usedCount || 0);
                  const quota = member.quota;
                  const percent = quota && quota > 0 ? Math.min(100, Math.round((used / quota) * 100)) : null;
                  return (
                    <div
                      key={`${group.id}-${member.shippingCompanyId}`}
                      data-testid={`group-counter-${member.shippingCompanyId}`}
                      className="min-w-[170px] flex-1 rounded-lg border border-border/70 bg-background px-2.5 py-2 sm:flex-none"
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px]">
                        <span className={`font-semibold ${member.isActive && member.carrierActive !== false ? "text-foreground" : "text-muted-foreground line-through"}`}>
                          {name}
                        </span>
                        <span className="font-mono tabular-nums text-foreground" dir="ltr">
                          {used}{quota !== null && quota !== undefined ? `/${quota}` : ""}
                        </span>
                      </div>
                      {percent !== null ? (
                        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary transition-all"
                            style={{ width: `${percent}%` }}
                          />
                        </div>
                      ) : (
                        <div className="mt-1.5 text-[10px] text-muted-foreground">
                          مستخدم {used} — بلا حد
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {group.fallbackCarrierIds.length > 0 ? (
                <div className="mt-2 text-[10px] text-muted-foreground">
                  البدائل: {group.fallbackCarrierIds.map((id) => carrierNameById.get(id) || id).join("، ")}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export default DistributionGroupsPanel;
