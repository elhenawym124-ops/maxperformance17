import React from "react";
import { Button } from "../../../components/ui/button";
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
import { EXPENSE_CATEGORIES } from "./finance/types";
import { monthLabel } from "./finance/calc";

export interface ExpenseForm {
  month: string;
  date: string;
  category: string;
  title: string;
  amount: number;
  notes: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: ExpenseForm;
  onFormChange: (form: ExpenseForm) => void;
  onSave: () => void;
  saving: boolean;
}

export const ClientExpenseDialog: React.FC<Props> = ({
  open,
  onOpenChange,
  form,
  onFormChange,
  onSave,
  saving,
}) => {
  const set = (patch: Partial<ExpenseForm>) => onFormChange({ ...form, ...patch });
  const valid = form.title.trim().length > 0 && Number(form.amount) > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="text-[15px] font-bold">تسجيل مصروف على العميل</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div>
            <Label htmlFor="expense-title" className="text-[12px] font-bold">
              بند المصروف
            </Label>
            <Input
              id="expense-title"
              className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
              value={form.title}
              placeholder="مثال: مونتاج ٤ ريلز — فريلانسر"
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="expense-amount" className="text-[12px] font-bold">
                المبلغ ({AGENCY_CURRENCY})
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
          </div>

          <div>
            <Label htmlFor="expense-date" className="text-[12px] font-bold">
              تاريخ المصروف
            </Label>
            <Input
              id="expense-date"
              type="date"
              className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          </div>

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
            هيتخصم من إيراد شهر <span className="font-semibold tabular-nums">{monthLabel(form.month)}</span> في
            تقرير الأرباح. الإنفاق الإعلاني مش بيتخصم تلقائيًا — سجّله بتصنيف «إعلانات» لو الوكالة دفعته.
          </p>
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={onSave}
            disabled={saving || !valid}
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
          >
            {saving ? "جاري الحفظ…" : "تسجيل المصروف"}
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
