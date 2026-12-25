import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle, Copy, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { MyCompany } from "@/hooks/useMyCompanies";
import { apiClient } from "@/services/apiClient";

interface CopyPreview {
  name: string;
  /** Taken from the other company's wallet; zero for a free agent. */
  monthlyPrice: number;
  /** Lines of the instructions that speak for the company it comes from; reworded here, before they reach the other one. */
  review: string[];
  leftBehind: { skills: number; rules: number };
  /** Why it cannot be copied there, when it cannot. */
  blocked: string | null;
}

interface CopyAgentDialogProps {
  agentId: string;
  /** The user's other companies. */
  companies: MyCompany[];
  onClose: () => void;
}

const LABEL = "mb-1 block text-[11px] font-semibold text-muted-foreground";

const problemOf = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** Copies the open agent into another company, where it waits stopped until it is read through. */
export default function CopyAgentDialog({ agentId, companies, onClose }: CopyAgentDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [companyId, setCompanyId] = useState(companies.length === 1 ? companies[0]!.id : "");
  const [preview, setPreview] = useState<CopyPreview | null>(null);
  const [name, setName] = useState("");
  /** New wording by the line it replaces; an empty one takes the line out. */
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [copying, setCopying] = useState(false);
  const askedFor = useRef("");
  const url = `/agent/agents/${encodeURIComponent(agentId)}/copy/${encodeURIComponent(companyId)}`;
  const companyName = companies.find((company) => company.id === companyId)?.name ?? "";

  const load = useCallback(async () => {
    if (!companyId) return;
    askedFor.current = url;
    setPreview(null);
    try {
      const { data } = await apiClient.get<{ data: CopyPreview }>(url, { _skipErrorToast: true });
      if (askedFor.current !== url) return;
      setPreview(data.data);
      setName((typed) => typed || data.data.name);
    } catch (error) {
      if (askedFor.current === url) setProblem(problemOf(error, t("agentProfiles.copy.failed", "تعذر نسخ الوكيل، حاول مرة أخرى")));
    }
  }, [companyId, t, url]);

  useEffect(() => {
    setProblem(null);
    void load();
  }, [load]);

  const copy = async () => {
    if (!preview || copying) return;
    setCopying(true);
    setProblem(null);
    try {
      const { data } = await apiClient.post<{ data: { id: string; name: string } }>(
        url,
        {
          name: name.trim(),
          monthlyPrice: preview.monthlyPrice,
          edits: Object.entries(edits).map(([line, text]) => ({ line, text })),
        },
        { _skipErrorToast: true },
      );
      const { id, name: copied } = data.data;
      toast.success(t("agentProfiles.copy.done", { name: copied, company: companyName, defaultValue: "«{{name}}» في {{company}}، متوقف حتى تراجعه" }), {
        duration: 12_000,
        action: {
          label: t("agentProfiles.copy.open", "فتح"),
          onClick: () => navigate(`/admin/agent-profiles?agent=${encodeURIComponent(id)}&tab=settings&switchCompany=${encodeURIComponent(companyId)}`),
        },
      });
      onClose();
    } catch (error) {
      setProblem(problemOf(error, t("agentProfiles.copy.failed", "تعذر نسخ الوكيل، حاول مرة أخرى")));
      // The price moved since it was shown: show the new one before anything is paid.
      if ((error as { response?: { data?: { code?: string } } })?.response?.data?.code === "PRICE_CHANGED") void load();
    } finally {
      setCopying(false);
    }
  };

  const message = problem || preview?.blocked;
  const leftBehind = preview ? preview.leftBehind.skills + preview.leftBehind.rules : 0;

  return (
    <Dialog open onOpenChange={(open) => !open && !copying && onClose()}>
      <DialogContent className="border border-border/80 bg-card p-4 sm:max-w-md sm:p-5" dir="rtl">
        <DialogHeader className="border-b border-border/60 pb-2">
          <DialogTitle className="flex items-center gap-2 text-sm font-bold text-foreground sm:text-base">
            <Copy className="size-4 text-primary" />
            <span>{t("agentProfiles.copy.title", "نسخ لشركة أخرى")}</span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2 text-xs">
          <div>
            <span id="copy-agent-company" className={LABEL}>{t("agentProfiles.copy.company", "الشركة")}</span>
            <Select value={companyId} onValueChange={(value) => setCompanyId(value ?? "")} disabled={copying}>
              <SelectTrigger aria-labelledby="copy-agent-company" className="h-9 border-border/70 text-xs">
                <SelectValue placeholder={t("agentProfiles.copy.pick", "اختر الشركة")}>{companyName}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {companies.map((company) => (
                  <SelectItem key={company.id} value={company.id}>{company.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {companyId && !preview && !problem && (
            <div role="status" aria-label={String(t("agentProfiles.copy.loading", "جارٍ التحميل"))} className="flex justify-center py-4">
              <Loader2 className="size-4 animate-spin text-muted-foreground" />
            </div>
          )}

          {preview && !preview.blocked && (
            <>
              <div>
                <label htmlFor="copy-agent-name" className={LABEL}>{t("agentProfiles.create.name", "الاسم *")}</label>
                <Input id="copy-agent-name" value={name} onChange={(event) => setName(event.target.value)} disabled={copying} className="h-9 border-border/70 text-xs" />
              </div>

              {preview.review.length > 0 && (
                <div>
                  <p className={LABEL}>
                    {t("agentProfiles.copy.review", "بيانات الشركة الحالية: عدّلها أو امسحها")}{" "}
                    <span className="tabular-nums">({preview.review.length})</span>
                  </p>
                  <ul className="max-h-60 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border/70">
                    {preview.review.map((line) => {
                      const wording = edits[line] ?? line;
                      return (
                        <li key={line}>
                          <Textarea
                            dir={wording ? "auto" : "rtl"}
                            aria-label={line}
                            rows={Math.min(5, Math.ceil(Math.max(wording.length, 1) / 48))}
                            value={wording}
                            placeholder={String(t("agentProfiles.copy.removed", "لن يُنسخ هذا السطر"))}
                            onChange={(event) => setEdits((previous) => ({ ...previous, [line]: event.target.value }))}
                            disabled={copying}
                            className={cn(
                              "min-h-9 resize-none rounded-none border-0 px-3 py-2 text-xs leading-relaxed shadow-none",
                              wording === line && "bg-warning/10",
                            )}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {leftBehind > 0 && (
                <p className="text-muted-foreground">
                  {t("agentProfiles.copy.leftBehind", {
                    skills: preview.leftBehind.skills,
                    rules: preview.leftBehind.rules,
                    defaultValue: "لا يُنسخ: مهارات خاصة بالشركة ({{skills}})، وقواعد حماية ({{rules}})",
                  })}
                </p>
              )}

              {preview.monthlyPrice > 0 && (
                <p className="flex items-center justify-between gap-3 rounded-lg border border-border/70 px-3 py-2 font-semibold text-foreground">
                  <span>{t("agentProfiles.copy.price", { company: companyName, defaultValue: "اشتراك شهري من محفظة {{company}}" })}</span>
                  <span className="shrink-0 tabular-nums">{preview.monthlyPrice} {t("agentProfiles.copy.currency", "ج.م")}</span>
                </p>
              )}
            </>
          )}

          {message && (
            <p role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/20 bg-destructive/10 p-2 text-destructive">
              <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
              <span>{message}</span>
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 border-t border-border/60 pt-3">
          <Button variant="outline" onClick={onClose} disabled={copying} className="h-9 px-3 text-xs active:scale-[0.97]">
            {t("agentProfiles.create.cancel", "إلغاء")}
          </Button>
          <Button onClick={() => void copy()} disabled={copying || !preview || Boolean(preview.blocked) || !name.trim()} className="h-9 px-4 text-xs font-semibold active:scale-[0.97]">
            {copying && <Loader2 className="size-3.5 animate-spin" />}
            {preview && preview.monthlyPrice > 0
              ? t("agentProfiles.copy.submitPaid", "نسخ وبدء الاشتراك")
              : t("agentProfiles.copy.submit", "نسخ")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
