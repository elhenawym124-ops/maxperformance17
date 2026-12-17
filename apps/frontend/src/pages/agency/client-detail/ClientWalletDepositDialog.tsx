import React from "react";
import { ImagePlus, Loader2, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import uploadService from "../../../services/uploadService";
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
import { formatNumber } from "../dashboard/money";

/**
 * شحن محفظة العميل — حساب واحد.
 * بيسجّل دفعة على العميل (نفس مسار التحصيل)، فالمبلغ بيدخل رصيد المحفظة
 * وبيترحّل للخزينة حسب سياسة المالية — والشاشة بتقول اللي حصل فعليًا.
 */

const METHOD_OPTIONS = [
  { value: "CASH", label: "نقدي" },
  { value: "BANK", label: "تحويل بنكي" },
  { value: "WALLET", label: "محفظة إلكترونية" },
  { value: "OTHER", label: "أخرى" },
];

const todayISO = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

interface TreasuryAccountOption {
  id: string;
  name: string;
  type?: string;
  currency?: string;
  balance?: number | string;
  isDefault?: boolean;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  clientName?: string;
  currency?: string;
  onDone: () => void;
}

export const ClientWalletDepositDialog: React.FC<Props> = ({
  open,
  onOpenChange,
  clientId,
  clientName,
  currency = "ج.م",
  onDone,
}) => {
  const [amount, setAmount] = React.useState<string>("");
  const [method, setMethod] = React.useState("CASH");
  const [date, setDate] = React.useState(todayISO());
  const [reference, setReference] = React.useState("");
  const [note, setNote] = React.useState("");
  const [receiptUrl, setReceiptUrl] = React.useState("");
  const [uploadingReceipt, setUploadingReceipt] = React.useState(false);
  const [receiptError, setReceiptError] = React.useState<string | null>(null);
  const receiptInputRef = React.useRef<HTMLInputElement>(null);
  const [saving, setSaving] = React.useState(false);
  const [policy, setPolicy] = React.useState<{
    mode: string;
    adSpendModel: string;
    hasAdsTreasury: boolean;
  } | null>(null);
  const [treasuryAccounts, setTreasuryAccounts] = React.useState<TreasuryAccountOption[]>([]);
  const [treasuryId, setTreasuryId] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    let alive = true;
    apiClient
      .get("/agency/finance/policy", { _skipErrorToast: true } as never)
      .then((res) => {
        if (!alive || !res.data?.success) return;
        const data = res.data.data || {};
        setPolicy({
          mode: data.modeEffective || data.mode || "OFF",
          adSpendModel: data.policy?.adSpendModel || "CLIENT_DIRECT",
          hasAdsTreasury: Boolean(data.policy?.adsTreasuryAccountId),
        });
        const accounts: TreasuryAccountOption[] = Array.isArray(data.treasuryAccounts)
          ? data.treasuryAccounts
          : [];
        setTreasuryAccounts(accounts);
        const defaultId = data.policy?.defaultTreasuryAccountId;
        const preferred =
          accounts.find((account) => account.id === defaultId) ||
          accounts.find((account) => account.isDefault) ||
          accounts[0];
        setTreasuryId(preferred?.id || "");
      })
      .catch(() => {
        if (!alive) return;
        setPolicy(null);
        setTreasuryAccounts([]);
        setTreasuryId("");
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const showTreasurySelect =
    policy !== null && policy.mode !== "OFF" && treasuryAccounts.length > 0;

  const reset = () => {
    setAmount("");
    setReference("");
    setNote("");
    setMethod("CASH");
    setDate(todayISO());
    setReceiptUrl("");
    setReceiptError(null);
  };

  const handleReceiptChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setReceiptError("الملف لازم يكون صورة");
      event.target.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setReceiptError("حجم الصورة أكبر من 10 ميجا");
      event.target.value = "";
      return;
    }
    setUploadingReceipt(true);
    setReceiptError(null);
    try {
      const res = await uploadService.uploadProductImage(file);
      const url = res?.success ? res.data?.fullUrl || res.data?.url : "";
      if (url) {
        setReceiptUrl(url);
      } else {
        setReceiptError("فشل رفع الصورة");
      }
    } catch (err: any) {
      setReceiptError(err?.message || "فشل رفع الصورة");
    } finally {
      setUploadingReceipt(false);
      if (receiptInputRef.current) receiptInputRef.current.value = "";
    }
  };

  const submit = async () => {
    const value = Number(amount);
    if (!value || value <= 0) {
      toast.error("اكتب مبلغ أكبر من صفر");
      return;
    }
    setSaving(true);
    try {
      const res = await apiClient.post(`/agency/clients/${clientId}/payments`, {
        month: currentMonth(),
        amount: value,
        method,
        kind: "ADVANCE",
        date,
        reference: reference.trim(),
        note: note.trim(),
        receiptUrl,
        ...(showTreasurySelect && treasuryId ? { treasuryAccountId: treasuryId } : {}),
        clientRequestId: `dep_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      });

      const treasury = res.data?.treasury || {};
      if (treasury.status === "POSTED") {
        toast.success("تم الشحن ورُحّل للخزينة وسُجّل في المحفظة");
      } else if (treasury.status === "PENDING_CONFIRM") {
        toast.success("تم الشحن وسُجّل في المحفظة — الترحيل للخزينة بانتظار تأكيد");
      } else if (treasury.guard === "NO_ADS_TREASURY") {
        toast.warning("سُجّل في المحفظة — لكن محدّدش خزينة أمانات الإعلانات، فمفيش ترحيل");
      } else if (treasury.guard === "AD_MODEL_CLIENT_DIRECT") {
        toast.warning("سُجّل في المحفظة — النموذج «العميل بيدفع» فمفيش ترحيل خزينة");
      } else {
        toast.warning("تم الشحن وسُجّل في المحفظة — الترحيل إلى الخزينة متوقف");
      }

      onDone();
      reset();
      onOpenChange(false);
    } catch (err: any) {
      const message = err?.response?.data?.message || "فشل شحن المحفظة";
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="flex items-center gap-2 text-[15px] font-bold">
            <Wallet className="size-4 text-muted-foreground" aria-hidden />
            شحن محفظة العميل
          </DialogTitle>
          {clientName && <p className="mt-0.5 text-[12px] text-muted-foreground">{clientName}</p>}
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div>
            <Label htmlFor="deposit-amount" className="text-[12px] font-bold">
              المبلغ ({currency})
            </Label>
            <Input
              id="deposit-amount"
              type="number"
              inputMode="decimal"
              className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
              value={amount}
              placeholder="0"
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between gap-2">
                <Label className="text-[12px] font-bold">طريقة الدفع</Label>
                <input
                  ref={receiptInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleReceiptChange}
                />
                <button
                  type="button"
                  disabled={uploadingReceipt || saving}
                  onClick={() => receiptInputRef.current?.click()}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {uploadingReceipt ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  ) : (
                    <ImagePlus className="size-3.5" aria-hidden />
                  )}
                  {uploadingReceipt
                    ? "جاري الرفع…"
                    : receiptUrl
                      ? "تغيير الصورة"
                      : "إرفاق صورة"}
                </button>
              </div>
              <Select value={method} onValueChange={(value) => setMethod(value || "CASH")}>
                <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {METHOD_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="deposit-date" className="text-[12px] font-bold">
                التاريخ
              </Label>
              <Input
                id="deposit-date"
                type="date"
                className="mt-1 h-10 rounded-lg tabular-nums sm:h-9 sm:text-[13px]"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>
          </div>

          {showTreasurySelect && (
            <div>
              <Label htmlFor="deposit-treasury" className="text-[12px] font-bold">
                الخزينة
              </Label>
              <Select value={treasuryId} onValueChange={(value) => setTreasuryId(value || "")}>
                <SelectTrigger
                  id="deposit-treasury"
                  className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9"
                >
                  <SelectValue placeholder="اختر الخزينة" />
                </SelectTrigger>
                <SelectContent>
                  {treasuryAccounts.map((account) => (
                    <SelectItem key={account.id} value={account.id}>
                      {account.name} — {formatNumber(Number(account.balance))} {account.currency || currency}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div>
            <Label htmlFor="deposit-ref" className="text-[12px] font-bold">
              مرجع / رقم إيصال
            </Label>
            <Input
              id="deposit-ref"
              className="mt-1 h-10 rounded-lg sm:h-9 sm:text-[13px]"
              value={reference}
              placeholder="اختياري"
              onChange={(event) => setReference(event.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="deposit-note" className="text-[12px] font-bold">
              ملاحظة
            </Label>
            <Input
              id="deposit-note"
              className="mt-1 h-10 rounded-lg sm:h-9 sm:text-[13px]"
              value={note}
              placeholder="اختياري"
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          {(receiptUrl || receiptError) && (
            <div className="space-y-1.5">
              {receiptUrl && (
                <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-muted/30 p-2">
                  <a
                    href={receiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 flex-1 items-center gap-2"
                  >
                    <img
                      src={receiptUrl}
                      alt="صورة الإيصال"
                      className="size-10 shrink-0 rounded-md border border-border/70 object-cover"
                    />
                    <span className="truncate text-[12px] font-semibold text-primary hover:underline">
                      عرض صورة الإيصال
                    </span>
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                    aria-label="إزالة الصورة"
                    onClick={() => setReceiptUrl("")}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
              )}
              {receiptError && (
                <p className="text-[12px] font-semibold text-warning">{receiptError}</p>
              )}
            </div>
          )}

          {policy?.mode === "OFF" && (
            <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
              هذا المبلغ لا يُرحَّل إلى الخزينة — يُسجّل في محفظة العميل فقط.
            </p>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            className="h-11 w-full text-[13px] font-bold sm:h-9 sm:w-auto"
            onClick={() => void submit()}
            disabled={saving || Number(amount) <= 0}
          >
            {saving ? "جاري الشحن…" : "شحن المحفظة"}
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

export default ClientWalletDepositDialog;
