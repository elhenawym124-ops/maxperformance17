import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowPathIcon, PlusIcon, Square3Stack3DIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import GroupCard from "../distribution-ui/GroupCard";
import GroupEditorSheet from "../distribution-ui/GroupEditorSheet";
import {
  blankEditor,
  buildGroupPayload,
  editorFromGroup,
  type CarrierOption,
  type DistributionGroup,
  type GroupEditorState,
} from "../distribution-ui/groupModel";

interface DistributionGroupsPanelProps {
  onSummaryChange?: (summary: { total: number; active: number }) => void;
}

const DistributionGroupsPanel: React.FC<DistributionGroupsPanelProps> = ({
  onSummaryChange,
}) => {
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

  useEffect(() => {
    onSummaryChange?.({
      total: groups.length,
      active: groups.filter((group) => group.isActive).length,
    });
  }, [groups, onSummaryChange]);

  const activeCarriers = useMemo(
    () => carriers.filter((carrier) => carrier.isActive !== false),
    [carriers],
  );
  const carrierNameById = useMemo(
    () => new Map(carriers.map((carrier) => [carrier.id, carrier.name])),
    [carriers],
  );

  const handleSave = async () => {
    if (!editor || saving) return;
    if (!editor.name.trim()) {
      toast.error("اسم المجموعة مطلوب");
      return;
    }
    if (editor.members.length === 0 || editor.members.some((member) => !member.shippingCompanyId)) {
      toast.error("اختر شركة شحن لكل عضو في المجموعة");
      return;
    }

    setSaving(true);
    try {
      const payload = buildGroupPayload(editor);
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

  const headerCountVisible = !loading || groups.length > 0;

  return (
    <section data-testid="distribution-groups-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-foreground">مجموعات التوزيع</h2>
          {headerCountVisible ? (
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-muted px-1.5 font-mono text-[10px] font-semibold tabular-nums text-muted-foreground">
              {groups.length}
            </span>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadGroups()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:opacity-50 sm:h-9"
          >
            <ArrowPathIcon className={`size-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            تحديث
          </button>
          {groups.length > 0 ? (
            <button
              type="button"
              data-testid="new-distribution-group"
              onClick={() => setEditor(blankEditor(activeCarriers))}
              disabled={activeCarriers.length === 0}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 sm:h-9"
            >
              <PlusIcon className="size-4" aria-hidden="true" />
              مجموعة جديدة
            </button>
          ) : null}
        </div>
      </div>

      {loading && groups.length === 0 ? (
        <div className="border-t border-border/60 px-4 py-4 sm:px-5" aria-label="جاري تحميل المجموعات">
          <div className="space-y-3">
            {[0, 1].map((item) => (
              <div key={item} className="animate-pulse space-y-2.5">
                <div className="h-3.5 w-40 rounded bg-muted/70" />
                <div className="h-2.5 w-64 max-w-full rounded bg-muted/50" />
                <div className="h-1.5 w-full rounded-full bg-muted/60" />
              </div>
            ))}
          </div>
        </div>
      ) : loadError && groups.length === 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 px-4 py-5 sm:px-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">تعذر تحميل مجموعات التوزيع</h3>
            <p className="mt-1 text-xs text-destructive">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadGroups()}
            className="inline-flex h-10 items-center rounded-lg border border-border/80 bg-background px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.98] sm:h-9"
          >
            إعادة المحاولة
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center justify-center border-t border-border/60 px-4 py-10 text-center">
          <span
            className="relative flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <Square3Stack3DIcon className="size-6" />
            <span className="absolute -bottom-1 -end-1 flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground ring-4 ring-card">
              <PlusIcon className="size-3.5" />
            </span>
          </span>
          <h3 className="mt-3 text-base font-bold text-foreground">لا توجد مجموعة توزيع بعد</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            الطلبات تتبع ترتيب الشركات الحالي.
          </p>
          <button
            type="button"
            data-testid="new-distribution-group"
            onClick={() => setEditor(blankEditor(activeCarriers))}
            disabled={activeCarriers.length === 0}
            className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40"
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            إنشاء أول مجموعة
          </button>
        </div>
      ) : (
        <>
          {loadError ? (
            <div className="mx-4 mb-3 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive sm:mx-5">
              {loadError}
            </div>
          ) : null}
          <div className="divide-y divide-border/60 border-t border-border/60">
            {groups.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                carrierNameById={carrierNameById}
                busy={busyId === group.id}
                onToggle={(item) => void handleToggle(item)}
                onEdit={(item) => setEditor(editorFromGroup(item))}
                onDelete={(item) => void handleDelete(item)}
              />
            ))}
          </div>
        </>
      )}

      <GroupEditorSheet
        editor={editor}
        carriers={carriers}
        saving={saving}
        onClose={() => {
          if (!saving) setEditor(null);
        }}
        onChange={setEditor}
        onSave={() => void handleSave()}
      />
    </section>
  );
};

export default DistributionGroupsPanel;
