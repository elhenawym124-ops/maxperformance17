
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, Send, Wallet } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { PartnerEarnings } from "./PartnerPortalPage";

const METHOD_LABELS: Record<string, string> = {
  INSTAPAY: "InstaPay",
  VODAFONE_CASH: "فودافون كاش",
  BANK_TRANSFER: "تحويل بنكي",
  PAYPAL: "PayPal",
};

const PAYOUT_STATUS_LABELS: Record<string, string> = {
  PENDING: "قيد المراجعة",
  APPROVED: "تم الاعتماد",
  PROCESSING: "جاري التحويل",
  PAID: "تم الصرف",
  REJECTED: "مرفوض",
};

/** Partner earnings & payout requests: computed from live marketplace subscriptions × share rate. */
export default function PartnerEarningsTab({
  earnings,
  onChanged,
}: {
  earnings: PartnerEarnings | null;
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState("");
  const [payoutMethod, setPayoutMethod] = useState("INSTAPAY");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (!earnings) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 p-8 text-center text-xs text-muted-foreground">
        {t("partner.earnings.empty", "لا توجد أرباح بعد — تُحسب عند توظيف تجار لإيجنتاتك")}
      </div>
    );
  }

  const available = earnings.availableBalance ?? earnings.lifetimeEarnings ?? 0;
  const minAmount = earnings.minPayoutAmount ?? 500;
  const payouts = earnings.payoutRequests || [];

  const handleRequestPayout = async () => {
    const num = Number(amount);
    if (!Number.isFinite(num) || num < minAmount) {
      toast.error(`الحد الأدنى لطلب السحب هو ${minAmount} ج.م`);
      return;
    }
    if (num > available) {
      toast.error(`المبلغ المطلوب يتجاوز الرصيد المتاح (${available} ج.م)`);
      return;
    }
    if (!accountNumber.trim()) {
      toast.error("أدخل رقم الحساب / المحفظة / عنوان InstaPay");
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post("/agent-partner/payouts", {
        amount: num,
        payoutMethod,
        payoutDetails: {
          accountName: accountName.trim(),
          accountNumber: accountNumber.trim(),
        },
      });
      toast.success("تم إرسال طلب سحب الأرباح بنجاح");
      setAmount("");
      setAccountName("");
      setAccountNumber("");
      onChanged?.();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      toast.error(msg || "تعذر إرسال طلب السحب");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: t("partner.earnings.available", "الرصيد المتاح للسحب"),
            value: `${available.toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.pendingPayout", "قيد التحويل"),
            value: `${(earnings.pendingPayout || 0).toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.totalPaid", "المصروف سابقاً"),
            value: `${(earnings.totalPaid || 0).toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.monthly", "الربح الشهري"),
            value: `${earnings.monthlyEarnings.toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.lifetime", "إجمالي الأرباح"),
            value: `${earnings.lifetimeEarnings.toLocaleString("ar-EG")} ج.م`,
          },
          {
            label: t("partner.earnings.share", "نسبة الشريك"),
            value: `${earnings.revenueSharePct}%`,
          },
        ].map((card) => (
          <div key={card.label} className="rounded-xl border border-border/60 bg-card p-3.5">
            <p className="text-[11px] text-muted-foreground">{card.label}</p>
            <p className="text-base font-bold text-foreground font-mono tabular-nums mt-1">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-border/60 bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-foreground">طلب سحب أرباح الشريك</h3>
            <p className="text-[11px] text-muted-foreground">
              الحد الأدنى للسحب {minAmount.toLocaleString("ar-EG")} ج.م — المتاح حالياً {available.toLocaleString("ar-EG")} ج.م
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <Input
            type="number"
            min={minAmount}
            placeholder={`المبلغ (الحد الأدنى ${minAmount})`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-9 text-xs font-mono"
            dir="ltr"
          />
          <Select value={payoutMethod} onValueChange={setPayoutMethod}>
            <SelectTrigger className="h-9 text-xs bg-background">
              <SelectValue placeholder="طريقة الصرف" />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(METHOD_LABELS).map(([k, label]) => (
                <SelectItem key={k} value={k}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            placeholder="الاسم المستفيد"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            className="h-9 text-xs"
          />
          <Input
            placeholder="رقم المحفظة / IBAN / InstaPay"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            className="h-9 text-xs font-mono"
            dir="ltr"
          />
        </div>
        <div className="flex justify-end">
          <Button
            size="sm"
            onClick={handleRequestPayout}
            disabled={submitting || available < minAmount}
            className="h-8 text-xs gap-1.5"
          >
            {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
            <span>إرسال طلب السحب</span>
          </Button>
        </div>
      </section>

      {payouts.length > 0 && (
        <section className="rounded-xl border border-border/60 bg-card overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border/50 text-xs font-bold text-foreground">
            سجل طلبات السحب
          </div>
          {payouts.map((p, idx) => (
            <div
              key={p.id}
              className={`flex flex-wrap items-center gap-3 px-4 py-2.5 text-xs ${idx > 0 ? "border-t border-border/40" : ""}`}
            >
              <span className="font-mono font-bold text-foreground">
                {Number(p.amount).toLocaleString("ar-EG")} {p.currency}
              </span>
              <span className="text-muted-foreground">{METHOD_LABELS[p.payoutMethod] || p.payoutMethod}</span>
              <span className="rounded border border-border/60 px-2 py-0.5 text-[11px] font-semibold">
                {PAYOUT_STATUS_LABELS[p.status] || p.status}
              </span>
              {p.transactionRef && (
                <span className="text-[11px] font-mono text-muted-foreground">
                  Ref: {p.transactionRef}
                </span>
              )}
              <span className="ms-auto text-[11px] text-muted-foreground font-mono">
                {new Date(p.createdAt).toLocaleDateString("ar-EG")}
              </span>
            </div>
          ))}
        </section>
      )}

      {earnings.rows.length > 0 && (
        <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
          {earnings.rows.map((row, idx) => (
            <div
              key={`${row.companyId}-${row.templateSlug}`}
              className={`flex items-center gap-3 px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
            >
              <Wallet className="size-4 text-primary shrink-0 stroke-[1.5]" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground truncate">{row.agentName}</p>
                <p className="text-[11px] text-muted-foreground font-mono">{row.templateSlug}</p>
              </div>
              <span className="text-xs text-muted-foreground font-mono tabular-nums">
                {row.monthlyPrice.toLocaleString("ar-EG")} ج.م
              </span>
              <span className="text-xs font-semibold text-primary font-mono tabular-nums">
                +{row.shareAmount.toLocaleString("ar-EG")} ج.م
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
