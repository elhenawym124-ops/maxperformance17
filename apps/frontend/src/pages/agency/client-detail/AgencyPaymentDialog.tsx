import React from "react";
import { Paperclip } from "lucide-react";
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
import uploadService from "../../../services/uploadService";
import { AGENCY_CURRENCY } from "./useAgencyClientDetail";
import { formatDayMonth, formatNumber } from "../dashboard/money";

export interface PaymentForm {
  month: string;
  amount: number;
  method: string;
  kind: string;
  date: string;
  reference: string;
  note: string;
  receiptUrl?: string;
  clientRequestId?: string;
}

interface Props {
  currency?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: PaymentForm;
  onFormChange: (form: PaymentForm) => void;
  onSave: () => void;
  saving: boolean;
  remaining: number;
  totalAmount: number;
}

const KIND_OPTIONS = [
  { value: "INVOICE", label: "تحصيل فاتورة" },
  { value: "ADVANCE", label: "دفعة مقدمة" },
  { value: "EXTRA", label: "بند إضافي" },
  { value: "AD_FUNDING", label: "تمويل إعلانات (أمانة)" },
];

const METHOD_OPTIONS = [
  { value: "CASH", label: "نقدي" },
  { value: "BANK", label: "تحويل بنكي" },
  { value: "WALLET", label: "محفظة إلكترونية" },
  { value: "OTHER", label: "أخرى" },
];

export const AgencyPaymentDialog: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  open,
  onOpenChange,
  form,
  onFormChange,
  onSave,
  saving,
  remaining,
  totalAmount,
}) => {
  const set = (patch: Partial<PaymentForm>) => onFormChange({ ...form, ...patch });
  const isAdFunding = form.kind === "AD_FUNDING";
  const over = !isAdFunding && Number(form.amount) > remaining && Number(form.amount) > 0;
  const receiptInput = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  // مفتاح idempotency لكل فتحة نافذة: الدبل كليك أو إعادة الإرسال بترجع نفس الدفعة
  React.useEffect(() => {
    if (!open) return;
    if (form.clientRequestId) return;
    const key =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `pay_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    onFormChange({ ...form, clientRequestId: key });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleReceipt = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const res = await uploadService.uploadProductImage(file);
      const url = res?.data?.fullUrl || res?.data?.url;
      if (url) set({ receiptUrl: url });
      else setUploadError("فشل رفع الإيصال");
    } catch (err: any) {
      setUploadError(err?.message || "فشل رفع الإيصال");
    } finally {
      setUploading(false);
      if (receiptInput.current) receiptInput.current.value = "";
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="text-[15px] font-bold">تسجيل دفعة</DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">إجمالي الشهر</span>
            <span className="tabular-nums font-semibold">{formatNumber(totalAmount)} {currency}</span>
          </div>
          <div className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-[12px]">
            <span className="text-muted-foreground">المتبقي</span>
            <span className="tabular-nums font-semibold">{formatNumber(remaining)} {currency}</span>
          </div>

          <div>
            <Label htmlFor="pay-amount" className="text-[12px] font-bold">
              المبلغ ({currency})
            </Label>
            <Input
              id="pay-amount"
              type="number"
              inputMode="decimal"
              className={`mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px] ${over ? "border-warning" : ""}`}
              value={form.amount || ""}
              placeholder="0"
              onChange={(e) => set({ amount: Number(e.target.value) })}
            />
            {over && (
              <p className="mt-1 text-[12px] font-semibold text-warning">
                المبلغ أكبر من المتبقي — هيبقى دفعة مقدمة للشهر التالي
              </p>
            )}
            {remaining > 0 && !isAdFunding && (
              <button
                type="button"
                className="mt-1 text-[12px] font-semibold text-primary hover:underline"
                onClick={() => set({ amount: remaining })}
              >
                تحصيل المتبقي كامل ({formatNumber(remaining)})
              </button>
            )}
            {isAdFunding && (
              <p className="mt-1 text-[12px] font-semibold text-muted-foreground">
                مش سداد فاتورة — بتترحّل على خزينة أمانات الإعلانات
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label className="text-[12px] font-bold">النوع</Label>
              <Select value={form.kind} onValueChange={(v) => set({ kind: v || "INVOICE" })}>
                <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {KIND_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-[12px] font-bold">طريقة الدفع</Label>
              <Select value={form.method} onValueChange={(v) => set({ method: v || "CASH" })}>
                <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHOD_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="pay-date" className="text-[12px] font-bold">تاريخ الدفعة</Label>
              <Input
                id="pay-date"
                type="date"
                className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
                value={form.date}
                onChange={(e) => set({ date: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="pay-ref" className="text-[12px] font-bold">مرجع / رقم إيصال</Label>
              <Input
                id="pay-ref"
                className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
                value={form.reference}
                placeholder="اختياري"
                onChange={(e) => set({ reference: e.target.value })}
              />
            </div>
          </div>

          <div>
            <Label htmlFor="pay-note" className="text-[12px] font-bold">ملاحظة</Label>
            <Input
              id="pay-note"
              className="mt-1 h-10 rounded-lg text-base sm:h-9 sm:text-[13px]"
              value={form.note}
              placeholder="اختياري"
              onChange={(e) => set({ note: e.target.value })}
            />
          </div>

          <div>
            <Label className="text-[12px] font-bold">إيصال التحويل</Label>
            <input
              ref={receiptInput}
              type="file"
              accept="image/*,.pdf"
              className="hidden"
              onChange={handleReceipt}
            />
            <div className="mt-1 flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-[12px] font-semibold"
                disabled={uploading}
                onClick={() => receiptInput.current?.click()}
              >
                <Paperclip className="me-1 size-3.5" />
                {uploading ? "جاري الرفع…" : "إرفاق إيصال"}
              </Button>
              {form.receiptUrl && (
                <a
                  href={form.receiptUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate text-[12px] font-semibold text-primary hover:underline"
                >
                  عرض الإيصال
                </a>
              )}
            </div>
            {uploadError && <p className="mt-1 text-[12px] font-semibold text-warning">{uploadError}</p>}
          </div>

          <p className="text-[12px] text-muted-foreground">
            الدفعة بتتسجل على شهر <span className="tabular-nums font-semibold">{form.month}</span>
            {" · "}
            {formatDayMonth(form.date)}
          </p>
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={onSave}
            disabled={saving || Number(form.amount) <= 0}
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
          >
            {saving ? "جاري الحفظ…" : "تسجيل الدفعة"}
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
