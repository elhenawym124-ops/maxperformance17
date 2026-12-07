import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, Send, ShieldCheck } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import type { PartnerInfo } from "./PartnerPortalPage";

interface PartnerJoinRequestProps {
  partner: PartnerInfo | null;
  revenueSharePct?: number;
  minPayoutAmount?: number;
  onSubmitted: () => void;
}

/** Join-request form for authenticated merchants that are not partners yet. */
export default function PartnerJoinRequest({
  partner,
  revenueSharePct = 20,
  minPayoutAmount = 500,
  onSubmitted,
}: PartnerJoinRequestProps) {
  const { t } = useTranslation();
  const [contactName, setContactName] = useState(partner?.contactName || "");
  const [companyName, setCompanyName] = useState(partner?.companyName || "");
  const [portfolio, setPortfolio] = useState("");
  const [saving, setSaving] = useState(false);
  const [termsPct, setTermsPct] = useState(revenueSharePct);
  const [termsMinPayout, setTermsMinPayout] = useState(minPayoutAmount);

  useEffect(() => {
    setTermsPct(revenueSharePct);
    setTermsMinPayout(minPayoutAmount);
  }, [revenueSharePct, minPayoutAmount]);

  useEffect(() => {
    apiClient
      .get<{ terms?: { revenueSharePct?: number; minPayoutAmount?: number } }>("/agent-partner/program-terms")
      .then((res) => {
        if (typeof res?.data?.terms?.revenueSharePct === "number") {
          setTermsPct(res.data.terms.revenueSharePct);
        }
        if (typeof res?.data?.terms?.minPayoutAmount === "number") {
          setTermsMinPayout(res.data.terms.minPayoutAmount);
        }
      })
      .catch(() => null);
  }, []);

  const submit = async () => {
    if (!contactName.trim() || !companyName.trim()) {
      toast.error(t("partner.join.required", "الاسم واسم الشركة مطلوبان"));
      return;
    }
    setSaving(true);
    try {
      await apiClient.post("/agent-partner/join", { contactName, companyName, portfolio });
      toast.success(t("partner.join.sent", "تم إرسال طلب الانضمام"));
      onSubmitted();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      toast.error(msg || String(t("partner.join.failed", "فشل إرسال الطلب")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="rounded-xl border border-primary/25 bg-primary/5 p-4 flex items-start gap-3">
        <ShieldCheck className="size-5 text-primary shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs">
          <p className="font-bold text-foreground">
            {t("partner.join.termsTitle", "نظام العوائد والسحب لشركاء الإيجنت")}
          </p>
          <p className="text-muted-foreground leading-relaxed">
            يحصل الشريك المعتمد على{" "}
            <span className="font-bold text-primary font-mono">{termsPct}%</span> من قيمة
            اشتراكات التجار في الإيجنتات المنشورة في السوق، ويمكنك تقديم طلب سحب أرباح
            مباشر بمجرد وصول رصيدك المتاح إلى{" "}
            <span className="font-bold text-foreground font-mono">{termsMinPayout} ج.م</span>{" "}
            عبر InstaPay أو فودافون كاش أو التحويل البنكي.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-border/60 bg-card p-5">
      <h2 className="text-sm font-bold text-foreground">
        {t("partner.join.title", "انضم كشريك بناة الإيجنت")}
      </h2>
      <div className="mt-4 space-y-3">
        <div>
          <label htmlFor="pj-name" className="block text-xs font-semibold text-foreground mb-1.5">
            {t("partner.join.contactName", "اسمك")}
          </label>
          <Input id="pj-name" value={contactName} onChange={(e) => setContactName(e.target.value)} className="h-9" />
        </div>
        <div>
          <label htmlFor="pj-company" className="block text-xs font-semibold text-foreground mb-1.5">
            {t("partner.join.companyName", "الشركة / الجهة")}
          </label>
          <Input id="pj-company" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className="h-9" />
        </div>
        <div>
          <label htmlFor="pj-portfolio" className="block text-xs font-semibold text-foreground mb-1.5">
            {t("partner.join.portfolio", "نبذة ومعرض أعمال")}
          </label>
          <Textarea
            id="pj-portfolio"
            value={portfolio}
            onChange={(e) => setPortfolio(e.target.value)}
            placeholder={t("partner.join.portfolioPlaceholder", "خبرتك، أعمال مشابهة، ورابط معرض الأعمال")}
            className="min-h-[90px] text-sm"
          />
        </div>
        <Button onClick={submit} disabled={saving} className="gap-1.5 h-9 text-xs">
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          {t("partner.join.action", "إرسال الطلب")}
        </Button>
      </div>
      </div>
    </div>
  );
}
