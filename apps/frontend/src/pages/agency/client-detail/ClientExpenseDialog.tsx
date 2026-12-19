import React from "react";
import { Button } from "../../../components/ui/button";
import { Checkbox } from "../../../components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { AGENCY_CURRENCY } from "./useAgencyClientDetail";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_KINDS,
  ExpenseFundType,
  ExpenseKind,
} from "./finance/types";
import { monthLabel } from "./finance/calc";
import { formatNumber } from "../dashboard/money";

export interface ExpenseForm {
  month: string;
  date: string;
  category: string;
  title: string;
  amount: number;
  notes: string;
  kind: ExpenseKind;
  paidFromTreasury: boolean;
  fundType: ExpenseFundType;
}

interface Props {
  currency?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: ExpenseForm;
  onFormChange: (form: ExpenseForm) => void;
  onSave: () => void;
  saving: boolean;
  availableRefund?: number;
}

const KIND_TITLE: Record<ExpenseKind, string> = {
  EXPENSE: "تسجيل مصروف على العميل",
  AD_TOPUP: "شحن حساب إعلاني من أمانة العميل",
  AD_REFUND: "رد أمانة إعلانات للعميل",
};

const KIND_DEFAULT_TITLE: Record<ExpenseKind, string> = {
  EXPENSE: "",
  AD_TOPUP: "شحن حساب إعلاني",
  AD_REFUND: "رد أمانة إعلانات",
};

const FUND_OPTIONS: Array<{ value: ExpenseFundType; label: string }> = [
  { value: "FEES", label: "من أتعاب الوكالة" },
  { value: "AD_CUSTODY", label: "من أمانة إعلانات العميل" },
];

export const ClientExpenseDialog: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  open,
  onOpenChange,
  form,
  onFormChange,
  onSave,
  saving,
  availableRefund = 0,
}) => {
  const set = (patch: Partial<ExpenseForm>) => onFormChange({ ...form, ...patch });
  const kind: ExpenseKind = form.kind || "EXPENSE";
  const isPnl = kind === "EXPENSE";
  const refundAvailable = Math.max(0, Number(availableRefund) || 0);
  const refundExceeds = kind === "AD_REFUND" && Number(form.amount) > refundAvailable;
  const valid = form.title.trim().length > 0 && Number(form.amount) > 0 && !refundExceeds;

  const changeKind = (next: ExpenseKind) => {
    const previousDefault = KIND_DEFAULT_TITLE[kind];
    set({
      kind: next,
      category: next === "EXPENSE" ? form.category : "ADS",
      fundType: next === "AD_TOPUP" ? "AD_CUSTODY" : next === "AD_REFUND" ? "AD_CUSTODY" : form.fundType,
      paidFromTreasury: next !== "EXPENSE" ? true : form.paidFromTreasury,
      title: !form.title.trim() || form.title === previousDefault ? KIND_DEFAULT_TITLE[next] : form.title,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="text-[15px] font-bold">{KIND_TITLE[kind]}</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div>
            <Label className="text-[12px] font-bold">نوع الحركة</Label>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {EXPENSE_KINDS.map((option) => (
                <button
                  key={option.key}
                  type="button"
                  onClick={() => changeKind(option.key)}
                  className={`rounded-lg border px-2 py-2 text-[12px] font-bold transition-colors active:scale-[0.97] ${
                    kind === option.key
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label htmlFor="expense-title" className="text-[12px] font-bold">
              البند
            </Label>
            <Input
              id="expense-title"
              className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
              value={form.title}
              placeholder={isPnl ? "مثال: مونتاج ٤ ريلز — فريلانسر" : KIND_DEFAULT_TITLE[kind]}
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>

          <div className={`grid grid-cols-1 gap-3 ${isPnl ? "sm:grid-cols-2" : ""}`}>
            <div>
              <Label htmlFor="expense-amount" className="text-[12px] font-bold">
                المبلغ ({currency})
              </Label>
              <Input
                id="expense-amount"
                type="number"
                inputMode="decimal"
                className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                value={form.amount || ""}
                placeholder="0"
                onChange={(e) => set({ amount: Number(e.target.value) })}
              />
            </div>
            {isPnl && (
              <div>
                <Label className="text-[12px] font-bold">التصنيف</Label>
                <Select value={form.category} onValueChange={(v) => set({ category: v || "OTHER" })}>
                  <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <SelectItem key={c.key} value={c.key}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {kind === "AD_REFUND" && (
            <p className={`text-[12px] font-semibold tabular-nums ${refundExceeds ? "text-warning" : "text-muted-foreground"}`}>
              {refundAvailable > 0
                ? `المتاح للرد من المحفظة: ${formatNumber(refundAvailable)} ${currency}`
                : "مفيش رصيد متاح للرد في محفظة العميل"}
            </p>
          )}

          <div>
            <Label htmlFor="expense-date" className="text-[12px] font-bold">
              تاريخ الحركة
            </Label>
            <Input
              id="expense-date"
              type="date"
              className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </div>

          {isPnl && (
            <>
              <label
                htmlFor="expense-treasury"
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/70 bg-card px-3 py-2.5"
              >
                <Checkbox
                  id="expense-treasury"
                  checked={form.paidFromTreasury}
                  onCheckedChange={(checked) => set({ paidFromTreasury: checked === true })}
                  className="size-4"
                />
                <span className="text-[12px] font-bold text-foreground">مدفوع من الخزينة</span>
              </label>

              {form.paidFromTreasury && (
                <div>
                  <Label className="text-[12px] font-bold">مصدر الصرف</Label>
                  <Select
                    value={form.fundType}
                    onValueChange={(v) => set({ fundType: (v || "FEES") as ExpenseFundType })}
                  >
                    <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FUND_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {form.fundType === "AD_CUSTODY"
                      ? "هيتخصم من رصيد محفظة العميل."
                      : "تكلفة على الوكالة — مش بتخصم من محفظة العميل."}
                  </p>
                </div>
              )}
            </>
          )}

          <div>
            <Label htmlFor="expense-notes" className="text-[12px] font-bold">
              ملاحظة
            </Label>
            <Input
              id="expense-notes"
              className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
              value={form.notes}
              placeholder="اختياري"
              onChange={(e) => set({ notes: e.target.value })}
            />
          </div>

          <p className="text-[12px] text-muted-foreground">
            يتحسب على شهر <span className="font-semibold tabular-nums">{monthLabel(form.month)}</span>
          </p>
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={onSave}
            disabled={saving || !valid}
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
          >
            {saving ? "جاري الحفظ…" : "حفظ"}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-11 w-full text-[13px] font-semibold sm:h-9 sm:w-auto"
          >
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
