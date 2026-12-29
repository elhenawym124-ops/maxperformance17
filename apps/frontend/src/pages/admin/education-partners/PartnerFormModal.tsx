import { useEffect, useState, type FormEvent } from "react";
import { Building2, Loader2, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { createPartner, listCoupons, updatePartner } from "./partnersApi";
import { currencyUnit, money, toDateInput } from "./format";
import type {
  CommissionType,
  ContractStatus,
  DiscountCouponOption,
  Partner,
  PartnerKind,
  PartnerPayload,
  SchoolType,
} from "./types";

export interface PartnerFormModalProps {
  open: boolean;
  partner?: Partner | null;
  isEn: boolean;
  onClose: () => void;
  onSaved: (partner: Partner) => void;
}

const INPUT = "mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary";
const LABEL = "block text-[11px] font-medium text-muted-foreground";

interface FormState {
  kind: PartnerKind;
  name: string;
  phone: string;
  email: string;
  contactName: string;
  schoolType: SchoolType | "";
  area: string;
  code: string;
  couponId: string;
  commissionType: CommissionType;
  commissionValue: string;
  contractStatus: ContractStatus;
  contractStart: string;
  contractEnd: string;
  notes: string;
}

const initialState = (partner?: Partner | null): FormState => ({
  kind: partner?.kind ?? "MARKETER",
  name: partner?.name ?? "",
  phone: partner?.phone ?? "",
  email: partner?.email ?? "",
  contactName: partner?.contactName ?? "",
  schoolType: partner?.schoolType ?? "",
  area: partner?.area ?? "",
  code: partner?.code ?? "",
  couponId: partner?.couponId ?? "",
  commissionType: partner?.commissionType ?? "PERCENTAGE",
  commissionValue: partner?.commissionValue != null ? String(partner.commissionValue) : "",
  contractStatus: partner?.contractStatus ?? "ACTIVE",
  contractStart: toDateInput(partner?.contractStart),
  contractEnd: toDateInput(partner?.contractEnd),
  notes: partner?.notes ?? "",
});

export function PartnerFormModal({ open, partner, isEn, onClose, onSaved }: PartnerFormModalProps) {
  const isEdit = Boolean(partner);
  const [form, setForm] = useState<FormState>(() => initialState(partner));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [coupons, setCoupons] = useState<DiscountCouponOption[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(initialState(partner));
    setError("");
  }, [open, partner]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoadingCoupons(true);
    listCoupons()
      .then((rows) => {
        if (alive) setCoupons(rows);
      })
      .catch(() => {
        if (alive) setCoupons([]);
      })
      .finally(() => {
        if (alive) setLoadingCoupons(false);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  if (!open) return null;

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    if (!trimmedName) {
      setError(isEn ? "Partner name is required" : "اسم الشريك مطلوب");
      return;
    }

    const payload: PartnerPayload = {
      kind: form.kind,
      name: trimmedName,
      phone: form.phone.trim(),
      email: form.email.trim(),
      contactName: form.kind === "SCHOOL" ? form.contactName.trim() : "",
      schoolType: form.kind === "SCHOOL" ? form.schoolType : "",
      area: form.kind === "SCHOOL" ? form.area.trim() : "",
      commissionType: form.commissionType,
      contractStatus: form.contractStatus,
      contractStart: form.contractStart,
      contractEnd: form.contractEnd,
      couponId: form.couponId || null,
      notes: form.notes.trim(),
    };
    if (form.commissionValue.trim() !== "") payload.commissionValue = Number(form.commissionValue);
    const trimmedCode = form.code.trim().toUpperCase();
    if (trimmedCode) payload.code = trimmedCode;

    setSaving(true);
    setError("");
    try {
      const saved = partner ? await updatePartner(partner.id, payload) : await createPartner(payload);
      toast.success(partner ? (isEn ? "Partner updated" : "تم تحديث الشريك") : isEn ? "Partner added" : "تم إضافة الشريك");
      onSaved(saved);
      onClose();
    } catch (err: unknown) {
      const msg = (err instanceof Error ? err.message : "") || (isEn ? "Failed to save partner" : "تعذر حفظ بيانات الشريك");
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const kinds = [
    { value: "MARKETER", label: isEn ? "Marketer" : "مسوق", Icon: UserRound },
    { value: "SCHOOL", label: isEn ? "School" : "مدرسة", Icon: Building2 },
  ] as const;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs sm:p-4" dir={isEn ? "ltr" : "rtl"}>
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-form-title"
        className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-xl border border-border/70 bg-card p-4"
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
          <h2 id="partner-form-title" className="text-sm font-semibold text-foreground">
            {isEdit ? (isEn ? "Edit partner" : "تعديل شريك") : isEn ? "Add partner" : "إضافة شريك"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            title={isEn ? "Close" : "إغلاق"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <fieldset className="space-y-1.5">
          <legend className="text-[11px] font-medium text-muted-foreground">{isEn ? "Type" : "النوع"}</legend>
          <div className="grid grid-cols-2 gap-2">
            {kinds.map(({ value, label, Icon }) => {
              const selected = form.kind === value;
              return (
                <label
                  key={value}
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border/70 bg-background text-muted-foreground hover:bg-muted/40 hover:text-foreground"
                  }`}
                >
                  <input type="radio" name="partner-kind" value={value} checked={selected} onChange={() => update("kind", value)} className="sr-only" />
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className={`${LABEL} sm:col-span-2`}>
            {isEn ? "Name" : "الاسم"}
            <input type="text" required value={form.name} onChange={(e) => update("name", e.target.value)} className={INPUT} />
          </label>
          <label className={LABEL}>
            {isEn ? "Phone" : "الموبايل"}
            <input type="tel" dir="ltr" value={form.phone} onChange={(e) => update("phone", e.target.value)} className={`${INPUT} font-mono tabular-nums`} />
          </label>
          <label className={LABEL}>
            {isEn ? "Email" : "البريد"}
            <input type="email" dir="ltr" value={form.email} onChange={(e) => update("email", e.target.value)} className={INPUT} />
          </label>
        </div>

        {form.kind === "SCHOOL" ? (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className={LABEL}>
              {isEn ? "Contact name" : "مسؤول التواصل"}
              <input type="text" value={form.contactName} onChange={(e) => update("contactName", e.target.value)} className={INPUT} />
            </label>
            <label className={LABEL}>
              {isEn ? "School type" : "نوع المدرسة"}
              <select value={form.schoolType} onChange={(e) => update("schoolType", e.target.value as SchoolType | "")} className={INPUT}>
                <option value="">{isEn ? "Select" : "اختر"}</option>
                <option value="GOVERNMENT">{isEn ? "Government" : "حكومي"}</option>
                <option value="PRIVATE">{isEn ? "Private" : "خاص"}</option>
                <option value="INTERNATIONAL">{isEn ? "International" : "دولي"}</option>
              </select>
            </label>
            <label className={LABEL}>
              {isEn ? "Area" : "المنطقة"}
              <input type="text" value={form.area} onChange={(e) => update("area", e.target.value)} className={INPUT} />
            </label>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-2.5">
          <label className={LABEL}>
            {isEn ? "Commission type" : "نوع العمولة"}
            <select value={form.commissionType} onChange={(e) => update("commissionType", e.target.value as CommissionType)} className={INPUT}>
              <option value="PERCENTAGE">{isEn ? "Percentage %" : "نسبة %"}</option>
              <option value="FIXED">{isEn ? "Fixed per payment" : "مبلغ ثابت لكل دفعة"}</option>
            </select>
          </label>
          <label className={LABEL}>
            {isEn ? "Commission value" : "قيمة العمولة"}
            <input
              type="number"
              min="0"
              step="any"
              value={form.commissionValue}
              onChange={(e) => update("commissionValue", e.target.value)}
              placeholder={isEn ? "Default" : "الافتراضي"}
              className={`${INPUT} font-mono tabular-nums`}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className={LABEL}>
            {isEn ? "Contract status" : "حالة العقد"}
            <select value={form.contractStatus} onChange={(e) => update("contractStatus", e.target.value as ContractStatus)} className={INPUT}>
              <option value="DRAFT">{isEn ? "Draft" : "مسودة"}</option>
              <option value="ACTIVE">{isEn ? "Active" : "ساري"}</option>
              <option value="ENDED">{isEn ? "Ended" : "منتهي"}</option>
            </select>
          </label>
          <label className={LABEL}>
            {isEn ? "From" : "من"}
            <input type="date" value={form.contractStart} onChange={(e) => update("contractStart", e.target.value)} className={`${INPUT} font-mono tabular-nums`} />
          </label>
          <label className={LABEL}>
            {isEn ? "To" : "إلى"}
            <input type="date" value={form.contractEnd} onChange={(e) => update("contractEnd", e.target.value)} className={`${INPUT} font-mono tabular-nums`} />
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className={LABEL}>
            {isEn ? "Code" : "الكود"}
            <input
              type="text"
              dir="ltr"
              value={form.code}
              onChange={(e) => update("code", e.target.value)}
              placeholder={isEn ? "Auto-generated if empty" : "يُولّد تلقائياً إذا تُرك فارغاً"}
              className={`${INPUT} font-mono uppercase tabular-nums`}
            />
          </label>
          <label className={LABEL}>
            {isEn ? "Discount code" : "كود الخصم"}
            <select
              value={form.couponId}
              disabled={loadingCoupons && coupons.length === 0}
              onChange={(e) => update("couponId", e.target.value)}
              className={INPUT}
            >
              <option value="">{isEn ? "None" : "بدون"}</option>
              {coupons.map((c) => {
                const valueLabel =
                  c.type === "PERCENT" ? `${c.value}%` : `${money(c.value)} ${currencyUnit(isEn)}`;
                const inactiveLabel = c.isActive ? "" : isEn ? " (Inactive)" : " (موقوف)";
                return (
                  <option key={c.id} value={c.id}>
                    {`${c.code} · ${valueLabel}${inactiveLabel}`}
                  </option>
                );
              })}
            </select>
          </label>
        </div>

        <label className={LABEL}>
          {isEn ? "Notes" : "ملاحظات"}
          <textarea rows={2} value={form.notes} onChange={(e) => update("notes", e.target.value)} className={INPUT} />
        </label>

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 items-center rounded-lg border border-border/70 px-3.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] sm:h-9"
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60 sm:h-9"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{isEn ? "Save" : "حفظ"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
