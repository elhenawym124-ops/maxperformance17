import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, ShieldCheck, XCircle } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AGENT_CATEGORY_LABELS } from "@/lib/agentCategories";

interface PartnerRow {
  companyId: string;
  contactName: string;
  companyName: string;
  status: string;
  revenueSharePct: number;
  portfolio?: string;
  requestedAt?: string;
}

interface SubmissionRow {
  id: string;
  companyId: string;
  status: string;
  reviewNotes: string;
  pricing: { category: string | null; tier: string; priceMonthly: number };
  validation: { valid: boolean; issues: { field: string; message: string }[] };
  contractSummary?: { slug: string; name: string; role: string } | null;
}

interface ReviewContract {
  slug: string;
  name: string;
  role: string;
  modelPolicy?: { default?: string };
  allowedTools?: string[];
  allowedSkills?: string[];
  marketplace?: { channels?: string[]; summary?: string };
  files?: Record<string, string>;
}

interface PartnerPayoutRow {
  id: string;
  companyId: string;
  companyName?: string;
  contactName?: string;
  amount: number;
  currency: string;
  payoutMethod: string;
  payoutDetails?: Record<string, string>;
  status: string;
  transactionRef?: string;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  PENDING: "border-warning/30 bg-warning/10 text-warning",
  ACTIVE: "border-primary/25 bg-primary/10 text-primary",
  REJECTED: "border-destructive/30 bg-destructive/10 text-destructive",
  SUSPENDED: "border-destructive/30 bg-destructive/10 text-destructive",
  DRAFT: "border-border/50 bg-muted/50 text-muted-foreground",
  PENDING_REVIEW: "border-warning/30 bg-warning/10 text-warning",
  APPROVED: "border-primary/25 bg-primary/10 text-primary",
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: "بانتظار الاعتماد",
  ACTIVE: "نشط",
  REJECTED: "مرفوض",
  SUSPENDED: "موقوف",
  DRAFT: "مسودة",
  PENDING_REVIEW: "قيد المراجعة",
  APPROVED: "منشور",
};

/** Super-admin review surface for agent partners and their submissions. */
export default function SuperAdminAgentPartners() {
  const { t } = useTranslation();
  const [partners, setPartners] = useState<PartnerRow[]>([]);
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([]);
  const [payoutRequests, setPayoutRequests] = useState<PartnerPayoutRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [reviewTarget, setReviewTarget] = useState<SubmissionRow | null>(null);
  const [reviewContract, setReviewContract] = useState<ReviewContract | null>(null);
  const [price, setPrice] = useState("");
  const [share, setShare] = useState("20");
  const [notes, setNotes] = useState("");

  const openReview = async (s: SubmissionRow) => {
    setReviewTarget(s);
    setReviewContract(null);
    setPrice(String(s.pricing.priceMonthly || ""));
    setNotes("");
    try {
      const res = await apiClient.get<{ submission?: { contract?: ReviewContract } }>(
        `/super-admin/agent-partners/submissions/${s.id}`,
      );
      setReviewContract(res?.data?.submission?.contract || null);
    } catch {
      setReviewContract(null);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{
        partners?: PartnerRow[];
        submissions?: SubmissionRow[];
        payoutRequests?: PartnerPayoutRow[];
      }>("/super-admin/agent-partners");
      setPartners(res?.data?.partners || []);
      setSubmissions(res?.data?.submissions || []);
      setPayoutRequests(res?.data?.payoutRequests || []);
    } catch {
      toast.error(t("saPartners.loadFailed", "فشل تحميل بيانات الشركاء"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const decidePartner = async (companyId: string, approve: boolean) => {
    setDeciding(companyId);
    try {
      await apiClient.post(`/super-admin/agent-partners/${companyId}/decide`, {
        approve,
        rate: Number(share) || undefined,
      });
      toast.success(approve ? t("saPartners.approved", "تم اعتماد الشريك") : t("saPartners.rejected", "تم رفض الطلب"));
      await load();
    } catch {
      toast.error(t("saPartners.decideFailed", "فشل تنفيذ القرار"));
    } finally {
      setDeciding(null);
    }
  };

  const decideSubmission = async (id: string, approve: boolean) => {
    setDeciding(id);
    try {
      await apiClient.post(`/super-admin/agent-partners/submissions/${id}/decide`, {
        approve,
        pricing: reviewTarget
          ? {
              category: reviewTarget.pricing.category,
              tier: reviewTarget.pricing.tier,
              priceMonthly: Number(price) || reviewTarget.pricing.priceMonthly || 0,
            }
          : undefined,
        revenueSharePct: Number(share) || undefined,
        notes,
      });
      toast.success(approve ? t("saPartners.published", "تم النشر في السوق") : t("saPartners.rejected", "تم الرفض"));
      setReviewTarget(null);
      setNotes("");
      await load();
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      toast.error(msg || t("saPartners.decideFailed", "فشل تنفيذ القرار"));
    } finally {
      setDeciding(null);
    }
  };

  const decidePayout = async (id: string, status: "APPROVED" | "PAID" | "REJECTED") => {
    let transactionRef = "";
    if (status === "PAID") {
      transactionRef = window.prompt("أدخل مرجع التحويل المالي (اختياري):") || "";
    }
    setDeciding(id);
    try {
      await apiClient.post(`/super-admin/agent-partners/payouts/${id}/decide`, {
        status,
        transactionRef,
      });
      toast.success("تم تحديث حالة طلب السحب");
      await load();
    } catch {
      toast.error("تعذر تحديث حالة طلب السحب");
    } finally {
      setDeciding(null);
    }
  };

  const pendingReview = submissions.filter((s) => s.status === "PENDING_REVIEW");
  const others = submissions.filter((s) => s.status !== "PENDING_REVIEW");

  return (
    <div dir="rtl" className="max-w-5xl mx-auto space-y-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-foreground">
          {t("saPartners.title", "شركاء الإيجنت")}
        </h1>
        <div className="flex items-center gap-2">
          <label className="text-xs text-muted-foreground">
            {t("saPartners.shareLabel", "نسبة الشريك %")}
          </label>
          <Input
            value={share}
            onChange={(e) => setShare(e.target.value)}
            className="h-8 w-16 font-mono text-xs"
            dir="ltr"
          />
        </div>
      </header>

      {loading ? (
        <div className="h-32 rounded-xl bg-muted/60 animate-pulse" />
      ) : (
        <>
          {partners.length > 0 && (
            <section className="rounded-xl border border-border/60 bg-card overflow-hidden">
              {partners.map((p, idx) => (
                <div
                  key={p.companyId}
                  className={`flex flex-wrap items-center gap-2 px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {p.companyName || p.contactName}
                    </p>
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {p.companyId} · {p.revenueSharePct}%
                    </p>
                  </div>
                  <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${STATUS_STYLES[p.status] || ""}`}>
                    {STATUS_LABELS[p.status] || p.status}
                  </span>
                  {p.status === "PENDING" && (
                    <>
                      <Button
                        size="sm"
                        className="h-7 text-[11px] gap-1"
                        onClick={() => decidePartner(p.companyId, true)}
                        disabled={deciding === p.companyId}
                      >
                        {deciding === p.companyId ? <Loader2 className="size-3 animate-spin" /> : <ShieldCheck className="size-3" />}
                        {t("saPartners.approve", "اعتماد")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px] gap-1"
                        onClick={() => decidePartner(p.companyId, false)}
                        disabled={deciding === p.companyId}
                      >
                        <XCircle className="size-3" />
                        {t("saPartners.reject", "رفض")}
                      </Button>
                    </>
                  )}
                  {p.portfolio && (
                    <p className="w-full text-[11px] text-muted-foreground truncate">{p.portfolio}</p>
                  )}
                </div>
              ))}
            </section>
          )}

          <section>
            <h2 className="text-sm font-bold text-foreground mb-2">
              {t("saPartners.pendingSubmissions", "تقديمات بانتظار المراجعة")}
              {pendingReview.length > 0 && (
                <span className="font-mono text-xs text-muted-foreground"> ({pendingReview.length})</span>
              )}
            </h2>
            {pendingReview.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {t("saPartners.noPending", "لا توجد تقديمات معلقة")}
              </p>
            ) : (
              <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                {pendingReview.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground truncate">
                        {s.contractSummary?.name}{" "}
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {s.contractSummary?.slug} · {s.contractSummary?.role}
                        </span>
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {AGENT_CATEGORY_LABELS[s.pricing.category || ""] || s.pricing.category} ·{" "}
                        {s.pricing.tier === "pro"
                          ? `${s.pricing.priceMonthly} ج.م/شهر`
                          : "مجاني"}
                        {s.validation?.valid === false && (
                          <span className="text-destructive"> · فحص: {s.validation.issues.length} ملاحظة</span>
                        )}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      className="h-7 text-[11px]"
                      onClick={() => openReview(s)}
                    >
                      {t("saPartners.review", "مراجعة")}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {others.length > 0 && (
            <section>
              <h2 className="text-sm font-bold text-foreground mb-2">
                {t("saPartners.history", "سجل التقديمات")}
              </h2>
              <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                {others.map((s) => (
                  <div key={s.id} className="flex items-center gap-2 px-4 py-2.5">
                    <p className="text-xs text-foreground truncate flex-1 font-mono">
                      {s.contractSummary?.slug}
                    </p>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${STATUS_STYLES[s.status] || ""}`}>
                      {STATUS_LABELS[s.status] || s.status}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {payoutRequests.length > 0 && (
            <section>
              <h2 className="text-sm font-bold text-foreground mb-2">
                طلبات سحب أرباح الشركاء ({payoutRequests.length})
              </h2>
              <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                {payoutRequests.map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex flex-wrap items-center gap-2 px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-foreground">
                        {p.companyName || p.contactName || p.companyId} ·{" "}
                        <span className="font-mono">{Number(p.amount).toLocaleString("ar-EG")} {p.currency}</span>
                      </p>
                      <p className="text-[11px] text-muted-foreground font-mono">
                        {p.payoutMethod} · {p.payoutDetails?.["accountNumber"] || ""}
                        {p.transactionRef ? ` · Ref: ${p.transactionRef}` : ""}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded border border-border/60">
                      {p.status}
                    </span>
                    {p.status !== "PAID" && p.status !== "REJECTED" && (
                      <div className="flex gap-1.5">
                        <Button
                          size="sm"
                          className="h-7 text-[11px]"
                          disabled={deciding === p.id}
                          onClick={() => decidePayout(p.id, "PAID")}
                        >
                          تأكيد الصرف
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[11px]"
                          disabled={deciding === p.id}
                          onClick={() => decidePayout(p.id, "REJECTED")}
                        >
                          رفض
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <Dialog open={Boolean(reviewTarget)} onOpenChange={(open) => !open && setReviewTarget(null)}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {t("saPartners.reviewTitle", "مراجعة التقديم")} —{" "}
              <span className="font-mono">{reviewTarget?.contractSummary?.slug}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            {reviewTarget?.validation?.issues?.length ? (
              <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 space-y-1">
                {reviewTarget.validation.issues.map((issue, i) => (
                  <p key={i} className="text-[11px] text-destructive">
                    <span className="font-mono">{issue.field}</span> — {issue.message}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-primary">{t("saPartners.validContract", "الفحص الآلي سليم")}</p>
            )}

            {reviewContract && (
              <div className="space-y-2 rounded-lg border border-border/60 p-3">
                <div className="flex flex-wrap gap-1.5 text-[11px] text-muted-foreground">
                  <span className="font-mono">{reviewContract.modelPolicy?.default || "—"}</span>
                  {(reviewContract.marketplace?.channels || []).map((c) => (
                    <span key={c} className="rounded border border-border/50 px-1.5 font-mono">{c}</span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1">
                  {(reviewContract.allowedTools || []).map((tool) => (
                    <span key={tool} className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground">
                      {tool}
                    </span>
                  ))}
                </div>
                {reviewContract.files?.["SOUL.md"] && (
                  <pre
                    className="max-h-48 overflow-auto whitespace-pre-wrap rounded-md bg-muted/50 p-2 text-[10px] leading-relaxed text-foreground"
                    dir="auto"
                  >
                    {reviewContract.files["SOUL.md"]}
                  </pre>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  {t("saPartners.monthlyPrice", "السعر الشهري (ج.م)")}
                </label>
                <Input value={price} onChange={(e) => setPrice(e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  {t("saPartners.shareLabel", "نسبة الشريك %")}
                </label>
                <Input value={share} onChange={(e) => setShare(e.target.value)} className="h-9 font-mono text-xs" dir="ltr" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground mb-1.5">
                {t("saPartners.notes", "ملاحظات")}
              </label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} className="h-9 text-xs" />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => reviewTarget && decideSubmission(reviewTarget.id, false)}
                disabled={deciding === reviewTarget?.id}
              >
                {t("saPartners.reject", "رفض")}
              </Button>
              <Button
                size="sm"
                className="h-8 text-xs"
                onClick={() => reviewTarget && decideSubmission(reviewTarget.id, true)}
                disabled={deciding === reviewTarget?.id}
              >
                {deciding === reviewTarget?.id && <Loader2 className="size-3.5 animate-spin" />}
                {t("saPartners.publish", "اعتماد ونشر")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
