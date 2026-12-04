import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Loader2, Plus, FileCheck2, FileWarning, Send } from "lucide-react";
import { apiClient } from "../../services/apiClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { AGENT_CATEGORIES } from "@/lib/agentCategories";
import type { AgentCategory } from "@/pages/marketplace/agents/agentMarketplaceData";

interface Submission {
  id: string;
  status: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  reviewNotes: string;
  pricing: { category: string | null; tier: string; priceMonthly: number };
  revenueSharePct: number | null;
  validation: { valid: boolean; issues: { field: string; message: string }[] };
  updatedAt: string;
  contractSummary?: { slug: string; name: string; role: string } | null;
  contract?: PartnerContract;
}

interface PartnerContract {
  slug: string;
  name: string;
  role: string;
  version?: string;
  allowedTools: string[];
  allowedSkills: string[];
  modelPolicy: { default: string };
  guardrails?: Record<string, unknown>;
  marketplace: {
    category: string;
    tier: "free" | "pro";
    priceMonthly?: number;
    channels: string[];
    position?: string;
    summary?: string;
  };
  files: Record<string, string>;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "مسودة",
  PENDING_REVIEW: "قيد المراجعة",
  APPROVED: "منشور",
  REJECTED: "مرفوض",
};

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "border-border/50 bg-muted/50 text-muted-foreground",
  PENDING_REVIEW: "border-warning/30 bg-warning/10 text-warning",
  APPROVED: "border-primary/25 bg-primary/10 text-primary",
  REJECTED: "border-destructive/30 bg-destructive/10 text-destructive",
};

const readTextFile = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });

interface SubmissionMutationResponse {
  data?: {
    ok?: boolean;
    validation?: { valid: boolean; issues: { field: string; message: string }[] };
    submission?: { id: string };
  };
}

/** Partner agents workspace: submission list + contract builder. */
export default function PartnerAgentsTab({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const [contract, setContract] = useState<PartnerContract | null>(null);
  const [validation, setValidation] = useState<
    { valid: boolean; issues: { field: string; message: string }[] } | null
  >(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const soulInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<{ data?: { submissions?: Submission[] } }>(
        "/agent-partner/submissions",
      );
      setSubmissions(res?.data?.submissions || []);
    } catch {
      setSubmissions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    setEditingId(null);
    setValidation(null);
    setContract({
      slug: "",
      name: "",
      role: "SUPPORT",
      allowedTools: [],
      allowedSkills: [],
      modelPolicy: { default: "" },
      marketplace: {
        category: "support",
        tier: "free",
        channels: ["whatsapp"],
      },
      files: {},
    });
    setDialogOpen(true);
  };

  const openEdit = async (id: string) => {
    try {
      const res = await apiClient.get<{ data?: { submission?: Submission } }>(
        `/agent-partner/submissions/${id}`,
      );
      const sub: Submission = res?.data?.submission;
      if (!sub?.contract) {
        toast.error(t("partner.agents.noContract", "لا يوجد عقد محفوظ لهذا التقديم"));
        return;
      }
      setEditingId(id);
      setContract(sub.contract);
      setValidation(sub.validation || null);
      setDialogOpen(true);
    } catch {
      toast.error(t("partner.agents.loadFailed", "فشل تحميل التقديم"));
    }
  };

  const handleAgentJson = async (file: File) => {
    try {
      const raw = JSON.parse(await readTextFile(file)) as {
        slug?: string;
        name?: string;
        role?: string;
        version?: string;
        allowedTools?: string[];
        allowedSkills?: string[];
        modelPolicy?: PartnerContract["modelPolicy"];
        guardrails?: PartnerContract["guardrails"];
        marketplace?: Partial<PartnerContract["marketplace"]>;
      };
      setContract((prev) =>
        prev
          ? {
              ...prev,
              slug: raw.slug || prev.slug,
              name: raw.name || prev.name,
              role: raw.role || prev.role,
              version: raw.version || "1.0.0",
              allowedTools: Array.isArray(raw.allowedTools) ? raw.allowedTools : prev.allowedTools,
              allowedSkills: Array.isArray(raw.allowedSkills) ? raw.allowedSkills : prev.allowedSkills,
              modelPolicy: raw.modelPolicy || prev.modelPolicy,
              guardrails: raw.guardrails || prev.guardrails,
              marketplace: { ...prev.marketplace, ...(raw.marketplace || {}) },
            }
          : prev,
      );
      toast.success(t("partner.agents.jsonLoaded", "تم قراءة agent.json"));
    } catch {
      toast.error(t("partner.agents.jsonBad", "ملف JSON غير صالح"));
    }
  };

  const handleSoulFile = async (file: File) => {
    const text = await readTextFile(file);
    setContract((prev) => (prev ? { ...prev, files: { ...prev.files, "SOUL.md": text } } : prev));
  };

  const save = async () => {
    if (!contract) return;
    setSaving(true);
    try {
      const payload = { contract };
      const res = editingId
        ? await apiClient.put<SubmissionMutationResponse>(
            `/agent-partner/submissions/${editingId}`,
            payload,
          )
        : await apiClient.post<SubmissionMutationResponse>(
            "/agent-partner/submissions",
            payload,
          );
      const data = res?.data;
      if (data?.ok === false) {
        setValidation(data.validation);
        toast.error(t("partner.agents.validationFailed", "الفحص وجد مشاكل — راجع القائمة"));
      } else {
        setValidation(data?.validation || null);
        if (!editingId && data?.submission?.id) setEditingId(data.submission.id);
        toast.success(t("partner.agents.saved", "تم الحفظ"));
        await load();
        onChanged();
      }
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { error?: string } } }).response?.data?.error
          : null;
      toast.error(msg || t("partner.agents.saveFailed", "فشل الحفظ"));
    } finally {
      setSaving(false);
    }
  };

  const submitForReview = async (id: string) => {
    setSubmittingId(id);
    try {
      const res = await apiClient.post<SubmissionMutationResponse>(
        `/agent-partner/submissions/${id}/submit`,
      );
      if (res?.data?.ok === false) {
        toast.error(t("partner.agents.validationFailed", "الفحص وجد مشاكل — راجع القائمة"));
      } else {
        toast.success(t("partner.agents.submitted", "تم الإرسال للمراجعة"));
        await load();
        onChanged();
      }
    } catch {
      toast.error(t("partner.agents.submitFailed", "فشل الإرسال"));
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold text-foreground">
          {t("partner.agents.title", "إيجنتاتي")}
        </h2>
        <Button size="sm" onClick={openNew} className="gap-1.5 h-8 text-xs">
          <Plus className="size-3.5" />
          {t("partner.agents.new", "إيجنت جديد")}
        </Button>
      </div>

      {loading ? (
        <div className="h-24 rounded-xl bg-muted/60 animate-pulse" />
      ) : submissions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/60 p-8 text-center text-xs text-muted-foreground">
          {t("partner.agents.empty", "لا توجد تقديمات بعد — ابدأ بإيجنت جديد")}
        </div>
      ) : (
        <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
          {submissions.map((sub, idx) => (
            <div
              key={sub.id}
              className={`flex flex-wrap items-center gap-2 px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-foreground truncate">
                  {sub.contractSummary?.name || sub.contractSummary?.slug}
                </p>
                <p className="text-[11px] text-muted-foreground font-mono">
                  {sub.contractSummary?.slug} · {sub.contractSummary?.role}
                </p>
              </div>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${STATUS_STYLES[sub.status] || ""}`}
              >
                {STATUS_LABELS[sub.status] || sub.status}
              </span>
              {sub.status === "DRAFT" && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => openEdit(sub.id)}
                  >
                    {t("partner.agents.edit", "تعديل")}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 text-[11px]"
                    onClick={() => submitForReview(sub.id)}
                    disabled={submittingId === sub.id}
                  >
                    {submittingId === sub.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Send className="size-3" />
                    )}
                    {t("partner.agents.submit", "إرسال للمراجعة")}
                  </Button>
                </>
              )}
              {sub.status === "REJECTED" && sub.reviewNotes && (
                <p className="w-full text-[11px] text-destructive">{sub.reviewNotes}</p>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle className="text-sm">
              {editingId
                ? t("partner.agents.editTitle", "تعديل التقديم")
                : t("partner.agents.newTitle", "إيجنت جديد")}
            </DialogTitle>
          </DialogHeader>

          {contract && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.slug", "المعرّف (slug)")}
                  </label>
                  <Input
                    value={contract.slug}
                    onChange={(e) => setContract({ ...contract, slug: e.target.value })}
                    placeholder="my-store-agent"
                    className="h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.name", "الاسم")}
                  </label>
                  <Input
                    value={contract.name}
                    onChange={(e) => setContract({ ...contract, name: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.role", "الدور")}
                  </label>
                  <Input
                    value={contract.role}
                    onChange={(e) => setContract({ ...contract, role: e.target.value.toUpperCase() })}
                    placeholder="SUPPORT"
                    className="h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.model", "الموديل الافتراضي")}
                  </label>
                  <Input
                    value={contract.modelPolicy.default}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        modelPolicy: { ...contract.modelPolicy, default: e.target.value },
                      })
                    }
                    placeholder="deepseek-flash"
                    className="h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.category", "الفئة")}
                  </label>
                  <select
                    value={(contract.marketplace.category as AgentCategory) || "support"}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        marketplace: { ...contract.marketplace, category: e.target.value },
                      })
                    }
                    className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
                  >
                    {AGENT_CATEGORIES.filter((c) => c.id !== "all").map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end gap-3">
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="radio"
                      checked={contract.marketplace.tier === "free"}
                      onChange={() =>
                        setContract({
                          ...contract,
                          marketplace: { ...contract.marketplace, tier: "free", priceMonthly: 0 },
                        })
                      }
                    />
                    {t("partner.agents.free", "مجاني")}
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      type="radio"
                      checked={contract.marketplace.tier === "pro"}
                      onChange={() =>
                        setContract({ ...contract, marketplace: { ...contract.marketplace, tier: "pro" } })
                      }
                    />
                    {t("partner.agents.pro", "مدفوع")}
                  </label>
                  {contract.marketplace.tier === "pro" && (
                    <Input
                      type="number"
                      value={contract.marketplace.priceMonthly || ""}
                      onChange={(e) =>
                        setContract({
                          ...contract,
                          marketplace: {
                            ...contract.marketplace,
                            priceMonthly: Number(e.target.value) || 0,
                          },
                        })
                      }
                      placeholder="390"
                      className="h-9 w-24 font-mono text-xs"
                      dir="ltr"
                    />
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  ref={jsonInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleAgentJson(f);
                    e.target.value = "";
                  }}
                />
                <input
                  ref={soulInputRef}
                  type="file"
                  accept=".md,.txt"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleSoulFile(f);
                    e.target.value = "";
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => jsonInputRef.current?.click()}
                >
                  {t("partner.agents.uploadJson", "رفع agent.json")}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs"
                  onClick={() => soulInputRef.current?.click()}
                >
                  {t("partner.agents.uploadSoul", "رفع SOUL.md")}
                </Button>
                <span className="text-[11px] text-muted-foreground self-center">
                  {t("partner.agents.toolsCount", "{{count}} أداة · {{skills}} مهارة", {
                    count: contract.allowedTools.length,
                    skills: contract.allowedSkills.length,
                  })}
                </span>
              </div>

              {contract.files["SOUL.md"] && (
                <Textarea
                  value={contract.files["SOUL.md"]}
                  onChange={(e) =>
                    setContract({
                      ...contract,
                      files: { ...contract.files, "SOUL.md": e.target.value },
                    })
                  }
                  className="min-h-[120px] font-mono text-[11px]"
                  dir="auto"
                />
              )}

              {validation && validation.issues.length > 0 && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 space-y-1.5">
                  {validation.issues.map((issue, i) => (
                    <p key={i} className="flex items-start gap-1.5 text-[11px] text-destructive">
                      <FileWarning className="size-3.5 shrink-0 mt-0.5" />
                      <span className="font-mono">{issue.field}</span>
                      <span>— {issue.message}</span>
                    </p>
                  ))}
                </div>
              )}
              {validation?.valid && (
                <p className="flex items-center gap-1.5 text-[11px] text-primary">
                  <FileCheck2 className="size-3.5" />
                  {t("partner.agents.valid", "العقد سليم")}
                </p>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setDialogOpen(false)}>
                  {t("partner.agents.close", "إغلاق")}
                </Button>
                <Button size="sm" className="h-8 text-xs gap-1.5" onClick={save} disabled={saving}>
                  {saving && <Loader2 className="size-3.5 animate-spin" />}
                  {t("partner.agents.save", "حفظ وفحص")}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
