import React from "react";
import { Wallet } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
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

/**
 * شحن محفظة العميل: بيسجّل دفعة على العميل (نفس مسار التحصيل)،
 * فالمبلغ بيدخل دفتر المحفظة (FEES / AD_CUSTODY) وبيترحّل للخزينة
 * حسب سياسة المالية — والشاشة بتقول اللي حصل فعليًا.
 */

type DepositAccount = "FEES" | "AD_CUSTODY";

const ACCOUNT_OPTIONS: Array<{ value: DepositAccount; label: string; hint: string }> = [
  { value: "FEES", label: "رصيد أتعاب", hint: "بيدخل حساب الأتعاب (يُخصم من مستحقات الفواتير)" },
  { value: "AD_CUSTODY", label: "أمانة إعلانات", hint: "فلوس للإنفاق الإعلاني — بترحّل لخزينة الأمانات" },
];

const METHOD_OPTIONS = [
  { value: "CASH", label: "كاش" },
  { value: "BANK", label: "تحويل بنكي" },
  { value: "WALLET", label: "محفظة / إنستاباي" },
  { value: "OTHER", label: "أخرى" },
];

const todayISO = () => new Date().toISOString().slice(0, 10);
const currentMonth = () => new Date().toISOString().slice(0, 7);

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
  const [account, setAccount] = React.useState<DepositAccount>("FEES");
  const [amount, setAmount] = React.useState<string>("");
  const [method, setMethod] = React.useState("CASH");
  const [date, setDate] = React.useState(todayISO());
  const [reference, setReference] = React.useState("");
  const [note, setNote] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [policy, setPolicy] = React.useState<{
    mode: string;
    adSpendModel: string;
    hasAdsTreasury: boolean;
  } | null>(null);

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
      })
      .catch(() => {
        if (alive) setPolicy(null);
      });
    return () => {
      alive = false;
    };
  }, [open]);

  const reset = () => {
    setAmount("");
    setReference("");
    setNote("");
    setMethod("CASH");
    setDate(todayISO());
    setAccount("FEES");
  };

  const custodyBlocked = account === "AD_CUSTODY" && policy && policy.adSpendModel !== "AGENCY_PAID";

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
        kind: account === "AD_CUSTODY" ? "AD_FUNDING" : "ADVANCE",
        date,
        reference: reference.trim(),
        note: note.trim(),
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
        toast.warning("تم الشحن وسُجّل في المحفظة — الترحيل للخزينة متوقف (سياسة OFF)");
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
            <Label className="text-[12px] font-bold">الحساب</Label>
            <Select value={account} onValueChange={(value) => setAccount((value as DepositAccount) || "FEES")}>
              <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ACCOUNT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {ACCOUNT_OPTIONS.find((option) => option.value === account)?.hint}
            </p>
          </div>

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
              <Label className="text-[12px] font-bold">طريقة الدفع</Label>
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

          {custodyBlocked && (
            <p className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[12px] font-semibold text-warning">
              تمويل الأمانة محتاج «الوكالة بتدفع» في سياسة المالية — غيّرها الأول.
            </p>
          )}

          {policy?.mode === "OFF" && !custodyBlocked && (
            <p className="rounded-lg border border-border/70 bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
              سياسة المالية OFF — المبلغ هيتسجل في المحفظة بس، ومش هيترحّل للخزينة.
            </p>
          )}
        </div>

        <DialogFooter className="shrink-0 border-t border-border/70 p-4 sm:p-5">
          <Button
            type="button"
            className="h-10 w-full text-[13px] font-bold sm:h-9"
            onClick={() => void submit()}
            disabled={saving || Number(amount) <= 0}
          >
            {saving ? "جاري الشحن…" : "شحن المحفظة"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ClientWalletDepositDialog;
