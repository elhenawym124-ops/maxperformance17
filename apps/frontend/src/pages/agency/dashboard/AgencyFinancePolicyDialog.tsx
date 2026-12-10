import React, { useEffect, useMemo, useState } from "react";
import { Landmark, ShieldCheck } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { AgencyFinanceMode, AgencyFinancePolicy, AgencyFinancePolicyResponse } from "./types";
import { formatNumber } from "./money";

const MODES: { value: AgencyFinanceMode; label: string; hint: string }[] = [
  { value: "OFF", label: "مقفول", hint: "مفيش أي ترحيل" },
  { value: "SUGGEST", label: "اقتراح", hint: "سجل بدون حركة فلوس" },
  { value: "AUTO_CONFIRM", label: "تلقائي", hint: "بعد 7 أيام تجربة" },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  policyState: AgencyFinancePolicyResponse | null;
  saving: boolean;
  onSave: (patch: Partial<AgencyFinancePolicy>) => void;
}

export const AgencyFinancePolicyDialog: React.FC<Props> = ({
  open,
  onOpenChange,
  policyState,
  saving,
  onSave,
}) => {
  const policy = policyState?.policy;
  const [mode, setMode] = useState<AgencyFinanceMode>(policy?.mode || "OFF");
  const [accountId, setAccountId] = useState<string>(policy?.defaultTreasuryAccountId || "auto");
  const [adsAccountId, setAdsAccountId] = useState<string>(policy?.adsTreasuryAccountId || "auto");
  const [adSpendModel, setAdSpendModel] = useState<"CLIENT_DIRECT" | "AGENCY_PAID">(
    policy?.adSpendModel || "CLIENT_DIRECT",
  );
  const [custodyThreshold, setCustodyThreshold] = useState<string>(
    policy?.adCustodyAlertThreshold ? String(policy.adCustodyAlertThreshold) : "",
  );

  useEffect(() => {
    if (!open || !policy) return;
    setMode(policy.mode);
    setAccountId(policy.defaultTreasuryAccountId || "auto");
    setAdsAccountId(policy.adsTreasuryAccountId || "auto");
    setAdSpendModel(policy.adSpendModel);
    setCustodyThreshold(policy.adCustodyAlertThreshold ? String(policy.adCustodyAlertThreshold) : "");
  }, [open, policy]);

  const accounts = policyState?.treasuryAccounts || [];
  const dirty = useMemo(() => {
    if (!policy) return false;
    return (
      mode !== policy.mode ||
      adSpendModel !== policy.adSpendModel ||
      (accountId === "auto" ? null : accountId) !== (policy.defaultTreasuryAccountId || null) ||
      (adsAccountId === "auto" ? null : adsAccountId) !== (policy.adsTreasuryAccountId || null) ||
      Number(custodyThreshold || 0) !== Number(policy.adCustodyAlertThreshold || 0)
    );
  }, [policy, mode, adSpendModel, accountId, adsAccountId, custodyThreshold]);

  const handleSave = () => {
    onSave({
      mode,
      adSpendModel,
      defaultTreasuryAccountId: accountId === "auto" ? null : accountId,
      adsTreasuryAccountId: adsAccountId === "auto" ? null : adsAccountId,
      adCustodyAlertThreshold: Math.max(0, Number(custodyThreshold) || 0),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col p-0 sm:max-w-md" dir="rtl">
        <DialogHeader className="shrink-0 border-b border-border/70 p-4 pe-12 sm:p-5 sm:pe-12">
          <DialogTitle className="flex items-center gap-2 text-[15px] font-bold">
            <Landmark className="size-4 text-primary" />
            الربط مع الخزينة
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          <div>
            <Label className="text-[12px] font-bold">وضع الترحيل</Label>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMode(m.value)}
                  className={`rounded-lg border px-2 py-2 text-[12px] font-bold transition-colors active:scale-[0.97] ${
                    mode === m.value
                      ? "border-primary/40 bg-primary/10 text-primary"
                      : "border-border/70 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <span className="block">{m.label}</span>
                  <span className="mt-0.5 block text-[11px] font-medium opacity-70">{m.hint}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-[12px] font-bold">الخزينة الافتراضية</Label>
            <Select value={accountId} onValueChange={(v) => setAccountId(v || "auto")}>
              <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">تلقائي (الخزينة الرئيسية)</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} — {formatNumber(Number(a.balance))} {a.currency}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {accounts.length === 0 && (
              <p className="mt-1 text-[12px] font-semibold text-warning">
                مفيش حساب خزينة نشط — فعّل أداة الخزينة الأول
              </p>
            )}
          </div>

          <div>
            <Label className="text-[12px] font-bold">دفع الإنفاق الإعلاني</Label>
            <Select
              value={adSpendModel}
              onValueChange={(v) => setAdSpendModel((v || "CLIENT_DIRECT") as "CLIENT_DIRECT" | "AGENCY_PAID")}
            >
              <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="CLIENT_DIRECT">العميل بيدفع مباشرة</SelectItem>
                <SelectItem value="AGENCY_PAID">الوكالة بتدفع وبتتقاضى</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label className="text-[12px] font-bold">خزينة أمانات الإعلانات</Label>
            <Select value={adsAccountId} onValueChange={(v) => setAdsAccountId(v || "auto")}>
              <SelectTrigger className="mt-1 h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">مفيش خزينة أمانات — القيود تفضل معلّقة</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name} — {formatNumber(Number(a.balance))} {a.currency}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {adSpendModel === "AGENCY_PAID" && adsAccountId === "auto" && (
              <p className="mt-1 text-[12px] font-semibold text-warning">
                دفعات تمويل الإعلانات هتتسجل كقيد معلّق ومش هتنزل على خزينة الأتعاب
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="custody-threshold" className="text-[12px] font-bold">
              تنبيه نفاد أمانة الإعلانات
            </Label>
            <Input
              id="custody-threshold"
              type="number"
              inputMode="decimal"
              min={0}
              className="mt-1 h-10 rounded-lg text-base tabular-nums sm:h-9 sm:text-[13px]"
              value={custodyThreshold}
              placeholder="0 = من غير تنبيه"
              onChange={(e) => setCustodyThreshold(e.target.value)}
            />
          </div>

          {mode === "AUTO_CONFIRM" && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/10 p-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-warning" />
              <p className="text-[12px] font-semibold text-warning">
                {policyState?.daysRemaining
                  ? `أول ${policyState.daysRemaining} يوم هتشتغل كاقتراح قبل الترحيل التلقائي`
                  : "الترحيل التلقائي بيبدأ بعد 7 أيام من التفعيل"}
              </p>
            </div>
          )}

          {policyState && policyState.glPostingActive === false && (
            <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-muted/40 p-2.5">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <p className="text-[12px] font-semibold text-muted-foreground">
                {policyState.accountingAppActive === false
                  ? "تطبيق المحاسبة غير مفعّل — الدفعات بتترحّل للخزينة بس، بدون قيد في دفتر اليومية"
                  : "الترحيل التلقائي للمحاسبة مقفول — فعّله من إعدادات المحاسبة عشان القيد يتسجل"}
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="flex shrink-0 flex-col-reverse gap-2 border-t border-border/70 p-3.5 sm:flex-row sm:justify-start sm:p-4">
          <Button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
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
