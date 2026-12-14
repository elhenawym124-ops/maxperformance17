import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  Loader2,
  Plus,
  Send,
  Trash2,
  FlaskConical,
  AlertTriangle,
} from "lucide-react";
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

export interface PartnerContract {
  slug: string;
  name: string;
  role: string;
  version?: string;
  allowedTools: string[];
  allowedSkills: string[];
  modelPolicy: { default: string };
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

interface ValidationState {
  valid: boolean;
  issues: { field: string; message: string }[];
}

export interface Submission {
  id: string;
  status: "DRAFT" | "PENDING_REVIEW" | "APPROVED" | "REJECTED";
  reviewNotes: string;
  pricing: { category: string | null; tier: string; priceMonthly: number };
  revenueSharePct: number | null;
  validation?: ValidationState;
  updatedAt: string;
  templateCreated?: boolean;
  testAgentId?: string | null;
  testError?: string | null;
  contractSummary?: {
    slug: string;
    name: string;
    role: string;
    toolsCount?: number;
    skillsCount?: number;
  } | null;
  contract?: PartnerContract;
}

interface SubmissionListResponse {
  submissions?: Submission[];
}

interface SubmissionResponse {
  submission?: Submission;
}

interface MutationResponse {
  ok?: boolean;
  validation?: ValidationState;
  submission?: { id: string } | null;
}

const STATUS_LABEL_KEYS: Record<string, string> = {
  DRAFT: "partner.status.draft",
  PENDING_REVIEW: "partner.status.pendingReview",
  APPROVED: "partner.status.approved",
  REJECTED: "partner.status.rejected",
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

const emptyContract = (): PartnerContract => ({
  slug: "",
  name: "",
  role: "SUPPORT",
  allowedTools: [],
  allowedSkills: [],
  modelPolicy: { default: "" },
  marketplace: { category: "support", tier: "free", channels: ["whatsapp"] },
  files: {},
});

/** Partner agents workspace: submission list + contract builder + private test run. */
export default function PartnerAgentsTab({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [contract, setContract] = useState<PartnerContract | null>(null);
  const [validation, setValidation] = useState<ValidationState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const soulInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get<SubmissionListResponse>("/agent-partner/submissions");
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

  const errMsg = (err: unknown, fallback: string): string => {
    const data = (err as { response?: { data?: { error?: string } } })?.response?.data;
    return data?.error || fallback;
  };

  const openNew = () => {
    setEditingId(null);
    setValidation(null);
    setContract(emptyContract());
    setDialogOpen(true);
  };

  const openEdit = async (id: string) => {
    try {
      const res = await apiClient.get<SubmissionResponse>(`/agent-partner/submissions/${id}`);
      const sub = res?.data?.submission;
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
      const raw = JSON.parse(await readTextFile(file)) as Partial<PartnerContract> & {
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
              marketplace: { ...prev.marketplace, ...(raw.marketplace || {}) },
            }
          : prev,
      );
    } catch {
      toast.error(t("partner.agents.jsonBad", "ملف JSON غير صالح"));
    }
  };

  const handleFile = async (file: File, key: keyof PartnerContract["files"]) => {
    const text = await readTextFile(file);
    setContract((prev) => (prev ? { ...prev, files: { ...prev.files, [key]: text } } : prev));
  };

  const save = async () => {
    if (!contract) return;
    setSaving(true);
    try {
      const payload = { contract };
      const res = editingId
        ? await apiClient.put<MutationResponse>(`/agent-partner/submissions/${editingId}`, payload)
        : await apiClient.post<MutationResponse>("/agent-partner/submissions", payload);
      const data = res?.data;
      setValidation(data?.validation || null);
      if (!data?.ok) {
        toast.error(t("partner.agents.validationFailed", "الفحص وجد مشاكل — راجع القائمة"));
      } else {
        if (data.submission?.id) setEditingId(data.submission.id);
        toast.success(t("partner.agents.saved", "تم الحفظ"));
        setDialogOpen(false);
        await load();
        onChanged();
      }
    } catch (err: unknown) {
      toast.error(errMsg(err, String(t("partner.agents.saveFailed", "فشل الحفظ"))));
    } finally {
      setSaving(false);
    }
  };

  const submitForReview = async (id: string) => {
    setBusyId(id);
    try {
      const res = await apiClient.post<MutationResponse>(`/agent-partner/submissions/${id}/submit`);
      if (!res?.data?.ok) {
        toast.error(t("partner.agents.validationFailed", "الفحص وجد مشاكل — راجع القائمة"));
      } else {
        toast.success(t("partner.agents.submitted", "تم الإرسال للمراجعة"));
        await load();
      }
    } catch (err: unknown) {
      toast.error(errMsg(err, String(t("partner.agents.submitFailed", "فشل الإرسال"))));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (id: string) => {
    setBusyId(id);
    try {
      await apiClient.delete(`/agent-partner/submissions/${id}`);
      toast.success(t("partner.agents.deleted", "تم حذف التقديم"));
      await load();
    } catch (err: unknown) {
      toast.error(errMsg(err, String(t("partner.agents.deleteFailed", "فشل الحذف"))));
    } finally {
      setBusyId(null);
    }
  };

  const handleFileText = (text: string) => {
    setContract((prev) => (prev ? { ...prev, files: { ...prev.files, "SOUL.md": text } } : prev));
  };

  const openTest = (testAgentId: string) => {
    window.open(`/admin/agent-profiles?agent=${encodeURIComponent(testAgentId)}&tab=chat`, "_blank");
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold text-foreground">{t("partner.agents.title", "إيجنتاتي")}</h2>
        <Button size="sm" onClick={openNew} className="gap-1.5 h-9 sm:h-8 text-xs">
          <Plus className="size-3.5" />
          {t("partner.agents.new", "إيجنت جديد")}
        </Button>
      </div>

      {loading ? (
        <div className="h-24 rounded-xl bg-muted/60 animate-pulse" />
      ) : submissions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/60 p-8 text-center text-xs text-muted-foreground">
          {t("partner.agents.empty", "لا توجد تقديمات بعد")}
        </div>
      ) : (
        <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
          {submissions.map((sub, idx) => {
            const editable = sub.status === "DRAFT" || sub.status === "REJECTED";
            return (
              <div
                key={sub.id}
                className={`px-4 py-3 ${idx > 0 ? "border-t border-border/40" : ""}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {sub.contractSummary?.name || sub.contractSummary?.slug}
                    </p>
                    <p className="text-[11px] text-muted-foreground font-mono truncate">
                      {sub.contractSummary?.slug} · {sub.contractSummary?.role}
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${STATUS_STYLES[sub.status] || ""}`}
                  >
                    {t(STATUS_LABEL_KEYS[sub.status] || "partner.status.draft", sub.status)}
                  </span>
                  {sub.testAgentId && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 sm:h-7 text-[11px]"
                      onClick={() => openTest(sub.testAgentId as string)}
                    >
                      <FlaskConical className="size-3" />
                      {t("partner.agents.test", "تجربة")}
                    </Button>
                  )}
                  {editable && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 sm:h-7 text-[11px]"
                        onClick={() => openEdit(sub.id)}
                      >
                        {t("partner.agents.edit", "تعديل")}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-9 sm:h-7 text-[11px]"
                        onClick={() => remove(sub.id)}
                        disabled={busyId === sub.id}
                        aria-label={String(t("partner.agents.delete", "حذف التقديم"))}
                      >
                        <Trash2 className="size-3" />
                      </Button>
                    </>
                  )}
                  {sub.status === "DRAFT" && (
                    <Button
                      size="sm"
                      className="h-9 sm:h-7 text-[11px]"
                      onClick={() => submitForReview(sub.id)}
                      disabled={busyId === sub.id}
                    >
                      {busyId === sub.id ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Send className="size-3" />
                      )}
                      {t("partner.agents.submit", "إرسال للمراجعة")}
                    </Button>
                  )}
                </div>
                {sub.status === "REJECTED" && sub.reviewNotes && (
                  <p className="mt-1.5 text-[11px] text-destructive">{sub.reviewNotes}</p>
                )}
                {sub.testError && (
                  <p className="mt-1.5 flex items-center gap-1 text-[11px] text-warning">
                    <AlertTriangle className="size-3" />
                    {sub.testError}
                  </p>
                )}
              </div>
            );
          })}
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
                  <label htmlFor="pa-slug" className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.slug", "المعرّف (slug)")}
                  </label>
                  <Input
                    id="pa-slug"
                    value={contract.slug}
                    disabled={Boolean(editingId)}
                    onChange={(e) => setContract({ ...contract, slug: e.target.value })}
                    placeholder="my-store-agent"
                    className="h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label htmlFor="pa-name" className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.name", "الاسم")}
                  </label>
                  <Input
                    id="pa-name"
                    value={contract.name}
                    onChange={(e) => setContract({ ...contract, name: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="pa-role" className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.role", "الدور")}
                  </label>
                  <Input
                    id="pa-role"
                    value={contract.role}
                    onChange={(e) => setContract({ ...contract, role: e.target.value.toUpperCase() })}
                    placeholder="SUPPORT"
                    className="h-9 font-mono text-xs"
                    dir="ltr"
                  />
                </div>
                <div>
                  <label htmlFor="pa-model" className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.model", "الموديل الافتراضي")}
                  </label>
                  <Input
                    id="pa-model"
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
                  <label htmlFor="pa-category" className="block text-xs font-semibold text-foreground mb-1.5">
                    {t("partner.agents.category", "الفئة")}
                  </label>
                  <select
                    id="pa-category"
                    value={contract.marketplace.category}
                    onChange={(e) =>
                      setContract({
                        ...contract,
                        marketplace: { ...contract.marketplace, category: e.target.value },
                      })
                    }
                    className="h-9 w-full rounded-md border border-border bg-background px-2 text-xs"
                  >
                    {AGENT_CATEGORIES.map((c) => (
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
                    if (f) handleFile(f, "SOUL.md");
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
                <span className="text-[11px] text-muted-foreground self-center font-mono tabular-nums">
                  {t("partner.agents.toolsCount", "{{count}} أداة · {{skills}} مهارة", {
                    count: contract.allowedTools.length,
                    skills: contract.allowedSkills.length,
                  })}
                </span>
              </div>

              <Textarea
                aria-label="SOUL.md"
                value={contract.files["SOUL.md"] || ""}
                onChange={(e) => handleFileText(e.target.value)}
                placeholder={t("partner.agents.soulPlaceholder", "الصق محتوى SOUL.md هنا أو ارفع الملف")}
                className="min-h-[160px] font-mono text-[11px]"
                dir="auto"
              />

              {validation && validation.issues.length > 0 && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 space-y-1.5">
                  {validation.issues.map((issue) => (
                    <p key={`${issue.field}-${issue.message}`} className="flex items-start gap-1.5 text-[11px] text-destructive">
                      <span className="font-mono shrink-0">{issue.field}</span>
                      <span>— {issue.message}</span>
                    </p>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" className="h-9 sm:h-8 text-xs" onClick={() => setDialogOpen(false)}>
                  {t("partner.agents.close", "إغلاق")}
                </Button>
                <Button size="sm" className="h-9 sm:h-8 text-xs gap-1.5" onClick={save} disabled={saving}>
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
