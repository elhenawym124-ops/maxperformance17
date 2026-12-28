import { useCallback, useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { createCoupon, deleteCoupon, fetchCoupons, fetchDiscountReport, toggleCoupon } from "./api";
import type { Coupon, DiscountReport } from "./types";
import { EducationStatStrip } from "../education-management/EducationStatStrip";

const money = (value: number) =>
  (Math.round((Number(value) || 0) * 100) / 100).toLocaleString("en-EG", { maximumFractionDigits: 2 });

const formatDate = (value?: string | null) => {
  if (!value) return "…";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "…";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

export interface CouponsTabProps {
  isEn: boolean;
  reloadKey?: number;
  onChanged?: () => void;
  hideActions?: boolean;
  openCreateSignal?: number;
  onCountChange?: (count: number) => void;
  onLoadingChange?: (loading: boolean) => void;
}

export const CouponsTab: React.FC<CouponsTabProps> = ({
  isEn,
  reloadKey,
  onChanged,
  hideActions = false,
  openCreateSignal,
  onCountChange,
  onLoadingChange,
}) => {
  const currency = isEn ? "EGP" : "ج.م";
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [report, setReport] = useState<DiscountReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    code: "",
    type: "PERCENT",
    value: 10,
    maxUses: "",
    perStudentLimit: 1,
    validUntil: "",
  });

  const load = useCallback(() => {
    let alive = true;
    setLoading(true);
    setError("");
    fetchCoupons()
      .then((rows) => alive && setCoupons(rows))
      .catch((err) => alive && setError(err.message || (isEn ? "Failed to load coupons" : "فشل جلب أكواد الخصم")))
      .finally(() => alive && setLoading(false));
    fetchDiscountReport(6)
      .then((data) => alive && setReport(data))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [isEn]);

  useEffect(() => {
    const cleanup = load();
    return cleanup;
  }, [load, reloadKey]);

  useEffect(() => {
    if (openCreateSignal && openCreateSignal > 0) setOpen(true);
  }, [openCreateSignal]);

  useEffect(() => {
    onCountChange?.(coupons.length);
  }, [coupons.length, onCountChange]);

  useEffect(() => {
    onLoadingChange?.(loading);
  }, [loading, onLoadingChange]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.code.trim()) {
      toast.error(isEn ? "Code is required" : "كود الخصم مطلوب");
      return;
    }
    setSaving(true);
    try {
      await createCoupon({
        code: form.code.trim(),
        type: form.type,
        value: Number(form.value),
        maxUses: form.maxUses === "" ? null : Number(form.maxUses),
        perStudentLimit: Number(form.perStudentLimit) || 1,
        validUntil: form.validUntil || null,
      });
      toast.success(isEn ? "Coupon created" : "تم إنشاء كود الخصم");
      setOpen(false);
      setForm({ code: "", type: "PERCENT", value: 10, maxUses: "", perStudentLimit: 1, validUntil: "" });
      load();
      onChanged?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      toast.error(msg || (isEn ? "Failed to create coupon" : "فشل إنشاء كود الخصم"));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (coupon: Coupon) => {
    try {
      await toggleCoupon(coupon.id, !coupon.isActive);
      load();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      toast.error(msg || (isEn ? "Failed to update coupon" : "فشل تعديل حالة الكود"));
    }
  };

  const handleDelete = async (coupon: Coupon) => {
    if (!window.confirm(isEn ? `Delete ${coupon.code}?` : `حذف ${coupon.code}؟`)) return;
    try {
      await deleteCoupon(coupon.id);
      toast.success(isEn ? "Coupon deleted" : "تم حذف الكود");
      load();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      toast.error(msg || (isEn ? "Failed to delete coupon" : "فشل حذف الكود"));
    }
  };

  return (
    <div className="space-y-3">
      {!hideActions ? (
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={load}
            aria-label={isEn ? "Refresh" : "تحديث"}
            title={isEn ? "Refresh" : "تحديث"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] sm:h-9"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{isEn ? "Add code" : "إضافة كود"}</span>
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">{error}</div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        {report ? (
          <EducationStatStrip
            items={[
              {
                key: "discounts",
                label: isEn ? "Discounts" : "الخصومات",
                value: money(report.summary.couponDiscounts),
                unit: currency,
              },
              {
                key: "uses",
                label: isEn ? "Uses" : "الاستخدام",
                value: report.summary.couponUses,
              },
              {
                key: "waivers",
                label: isEn ? "Waivers" : "الإعفاءات",
                value: money(report.summary.waiversValue),
                unit: currency,
                tone: "warning",
              },
              {
                key: "impact",
                label: isEn ? "Impact" : "الأثر",
                value: money(report.summary.totalImpact),
                unit: currency,
                tone: "danger",
              },
            ]}
          />
        ) : null}

        <div className={report ? "border-t border-border/70" : ""}>
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>{isEn ? "Loading..." : "جارٍ التحميل..."}</span>
            </div>
          ) : coupons.length === 0 ? (
            <div className="space-y-3 px-4 py-10 text-center">
              <p className="text-xs text-muted-foreground">
                {isEn ? "No discount codes" : "لا توجد أكواد خصم"}
              </p>
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 sm:h-9"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{isEn ? "Add code" : "إضافة كود"}</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-border/70">
              {coupons.map((coupon) => {
                const exhausted =
                  coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usedCount >= coupon.maxUses;
                return (
                  <div
                    key={coupon.id}
                    className="flex flex-col justify-between gap-2 px-3 py-3 sm:flex-row sm:items-center sm:px-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold tracking-wide text-foreground">{coupon.code}</span>
                        <span className="rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground">
                          {coupon.type === "PERCENT" ? (
                            <span className="font-mono tabular-nums">{coupon.value}%</span>
                          ) : (
                            <>
                              <span className="font-mono tabular-nums">{money(coupon.value)}</span> {currency}
                            </>
                          )}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] ${
                            !coupon.isActive
                              ? "border-border/70 bg-muted text-muted-foreground"
                              : exhausted
                                ? "border-destructive/20 bg-destructive/10 text-destructive"
                                : "border-success/20 bg-success/10 text-success"
                          }`}
                        >
                          {!coupon.isActive
                            ? isEn
                              ? "Disabled"
                              : "موقوف"
                            : exhausted
                              ? isEn
                                ? "Exhausted"
                                : "مستهلك"
                              : isEn
                                ? "Active"
                                : "فعّال"}
                        </span>
                      </div>
                      <p className="mt-1 text-[10px] text-muted-foreground">
                        <span className="font-mono tabular-nums">
                          {coupon.usedCount}/{coupon.maxUses ?? "∞"}
                        </span>{" "}
                        {isEn ? "uses" : "استخدام"}
                        {coupon.perStudentLimit ? (
                          <>
                            {" · "}
                            <span className="font-mono tabular-nums">{coupon.perStudentLimit}</span>/
                            {isEn ? "student" : "طالب"}
                          </>
                        ) : null}
                        {coupon.validUntil ? (
                          <>
                            {" · "}
                            {isEn ? "until" : "حتى"}{" "}
                            <span className="font-mono tabular-nums">{formatDate(coupon.validUntil)}</span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggle(coupon)}
                        className="inline-flex h-9 items-center rounded-lg border border-border/70 px-3 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        {coupon.isActive ? (isEn ? "Disable" : "إيقاف") : isEn ? "Enable" : "تفعيل"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(coupon)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border/70 text-destructive transition-colors hover:bg-destructive/10"
                        aria-label={isEn ? "Delete" : "حذف"}
                        title={isEn ? "Delete" : "حذف"}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {report ? (
          <div className="border-t border-border/70">
            <div className="flex items-center justify-between border-b border-border/70 bg-muted/20 px-3 py-2.5 sm:px-4">
              <h4 className="text-xs font-semibold text-foreground">
                {isEn ? "Recent discounts (6 months)" : "آخر الخصومات (6 شهور)"}
              </h4>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">{report.items.length}</span>
            </div>
            {report.items.length === 0 ? (
              <p className="px-4 py-6 text-center text-[11px] text-muted-foreground">
                {isEn ? "No discounts recorded yet" : "لا توجد خصومات مسجلة بعد"}
              </p>
            ) : (
              <div className="divide-y divide-border/70">
                {report.items.slice(0, 8).map((item) => (
                  <div
                    key={`${item.kind}-${item.id}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-[11px] sm:px-4"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span
                        className={`rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground ${
                          item.kind === "COUPON" ? "font-mono" : ""
                        }`}
                      >
                        {item.kind === "COUPON" ? item.code || "COUPON" : isEn ? "WAIVER" : "إعفاء"}
                      </span>
                      <span className="truncate font-semibold text-foreground">{item.studentName || "…"}</span>
                      {item.groupName ? <span className="text-muted-foreground">{item.groupName}</span> : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums">
                      <span className="text-destructive">−{money(item.discount)}</span>
                      <span className="text-muted-foreground">{formatDate(item.date)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs sm:p-4">
          <form
            onSubmit={handleCreate}
            className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-foreground">{isEn ? "Add code" : "إضافة كود"}</h3>
              <button type="button" onClick={() => setOpen(false)} aria-label={isEn ? "Close" : "إغلاق"}>
                <X className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              </button>
            </div>
            <label className="block text-[11px] text-muted-foreground">
              {isEn ? "Code" : "الكود"}
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value })}
                placeholder="EID25"
                className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 font-mono text-xs uppercase text-foreground"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Type" : "النوع"}
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 text-xs text-foreground"
                >
                  <option value="PERCENT">{isEn ? "Percent" : "نسبة %"}</option>
                  <option value="AMOUNT">{isEn ? "Fixed amount" : "مبلغ ثابت"}</option>
                </select>
              </label>
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Value" : "القيمة"}
                <input
                  type="number"
                  min={1}
                  value={form.value}
                  onChange={(e) => setForm({ ...form, value: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground"
                />
              </label>
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Max uses" : "أقصى استخدام"}
                <input
                  type="number"
                  min={1}
                  value={form.maxUses}
                  onChange={(e) => setForm({ ...form, maxUses: e.target.value })}
                  placeholder="∞"
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground"
                />
              </label>
              <label className="block text-[11px] text-muted-foreground">
                {isEn ? "Per student" : "لكل طالب"}
                <input
                  type="number"
                  min={1}
                  value={form.perStudentLimit}
                  onChange={(e) => setForm({ ...form, perStudentLimit: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground"
                />
              </label>
            </div>
            <label className="block text-[11px] text-muted-foreground">
              {isEn ? "Valid until" : "صالح حتى"}
              <input
                type="date"
                value={form.validUntil}
                onChange={(e) => setForm({ ...form, validUntil: e.target.value })}
                className="mt-1 w-full rounded-lg border border-border/70 bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              <span>{isEn ? "Add code" : "إضافة كود"}</span>
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export default CouponsTab;
