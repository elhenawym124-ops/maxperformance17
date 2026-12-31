import React, { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  RefreshCw,
  ShieldCheck,
  User,
  XCircle,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { tryApiFetch } from "./types";

interface AgentHistoryTabProps {
  agentId: string;
  /** Jump to the agent chat tab so the manager can check the approval card. */
  onOpenChat?: () => void;
}

interface ChangelogChange {
  field: string;
  before?: string;
  after?: string;
  truncated?: boolean;
  added?: string[];
  removed?: string[];
}

interface ChangelogDetailField {
  key: string;
  label: string;
  value: string;
}

/** What an approval/execution actually changed (built server-side). */
interface ChangelogDetails {
  tool?: string | null;
  draftId?: string | null;
  agentId?: string | null;
  agentRole?: string | null;
  fields?: ChangelogDetailField[];
  ruleTitle?: string | null;
  ruleInstructions?: string | null;
  playbookId?: string | null;
  error?: string | null;
  decidedBy?: string | null;
  reason?: string | null;
}

interface ChangelogEntry {
  id: string;
  action: string;
  description: string;
  severity?: string;
  success?: boolean;
  createdAt?: string;
  actor?: { id?: string | null; name?: string | null; email?: string | null };
  source?: string | null;
  changes?: ChangelogChange[];
  details?: ChangelogDetails | null;
}

const FIELD_LABELS: Record<string, string> = {
  "SOUL.md": "الهوية",
  "AGENTS.md": "قواعد التنسيق",
  "TOOLS.md": "تعليمات الأدوات",
  "PERSONA.md": "تعليمات المتجر",
  name: "الاسم",
  description: "الوصف",
  icon: "الأيقونة",
  model: "الموديل",
  allowedSkills: "المهارات",
  allowedTools: "الأدوات",
  allowedChannels: "قنوات الرد",
  "config.soul_tone": "نبرة الرد",
  "config.reasoning_effort": "مستوى التفكير",
  "config.customer_reasoning_effort": "تفكير قنوات العملاء",
  "config.manager_reasoning_effort": "تفكير شات المدير",
  "config.parallel_tool_calls": "تشغيل الأدوات بالتوازي",
  "config.tool_loading_mode": "وضع تحميل الأدوات",
  "config.visual_match_vision": "المقارنة البصرية للصور",
  "config.auto_flag_unbacked_promise": "حماية الوعود البشرية",
  "config.token_budget": "ميزانية السياق",
};

const SOURCE_LABELS: Record<string, string> = {
  "agent-profile": "صفحة الوكيل",
  ui: "الواجهة",
  agent: "الوكيل نفسه",
  system: "النظام",
  reconcile: "مزامنة القالب",
};

type OutcomeTone = "pending" | "ok" | "rejected" | "failed" | "info";

interface Outcome {
  key: string;
  label: string;
  tone: OutcomeTone;
}

const OUTCOME_CLASSES: Record<OutcomeTone, string> = {
  pending: "border-warning/30 bg-warning/10 text-warning",
  ok: "border-success/30 bg-success/10 text-success",
  rejected: "border-border/70 bg-muted/40 text-muted-foreground",
  failed: "border-destructive/30 bg-destructive/10 text-destructive",
  info: "border-border/70 bg-muted/40 text-muted-foreground",
};

/** Approval lifecycle stage — this is what makes a stuck change visible. */
function describeOutcome(entry: ChangelogEntry): Outcome | null {
  const action = String(entry.action || "").toUpperCase();
  if (!action) return null;
  if (action.endsWith("_REQUESTED")) {
    return { key: "requested", label: "بانتظار الاعتماد", tone: "pending" };
  }
  if (action === "AGENT_APPROVAL_GRANTED") {
    return { key: "granted", label: "تم الاعتماد", tone: "ok" };
  }
  if (action === "AGENT_APPROVAL_REJECTED") {
    return { key: "rejected", label: "تم الرفض", tone: "rejected" };
  }
  if (action === "AGENT_APPROVAL_EXECUTED") {
    return { key: "executed", label: "تم التنفيذ", tone: "ok" };
  }
  if (action === "AGENT_APPROVAL_EXECUTION_FAILED") {
    return { key: "failed", label: "فشل التنفيذ", tone: "failed" };
  }
  if (
    action.endsWith("_COMPLETED") ||
    action === "AGENT_IDENTITY_UPDATED" ||
    action === "AGENT_IDENTITY_REVERTED" ||
    action === "AGENT_INSTRUCTIONS_UPDATED" ||
    action === "AGENT_INSTRUCTIONS_REVERTED" ||
    action === "AGENT_CAPABILITIES_UPDATED"
  ) {
    return { key: "done", label: "تم", tone: "ok" };
  }
  if (entry.success === false) {
    return { key: "failed", label: "فشل", tone: "failed" };
  }
  return null;
}

function EntryIcon({ action }: { action: string }) {
  const a = String(action || "").toUpperCase();
  const cls = "size-3.5";
  if (a.includes("LEARNED_RULE") || a.includes("INSTRUCTIONS")) return <BookOpen className={cls} />;
  if (a.includes("SKILL")) return <Zap className={cls} />;
  if (a.includes("IDENTITY")) return <User className={cls} />;
  if (a.includes("APPROVAL")) return <ShieldCheck className={cls} />;
  return <History className={cls} />;
}

const formatWhen = (iso?: string) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
};

function ChangesBlock({ changes }: { changes: ChangelogChange[] }) {
  return (
    <div className="mt-2 space-y-1.5">
      {changes.map((change, index) => {
        const label = FIELD_LABELS[change.field] || change.field;
        const hasLists =
          (change.added && change.added.length > 0) ||
          (change.removed && change.removed.length > 0);

        return (
          <div
            key={`${change.field}-${index}`}
            className="rounded-lg border border-border/60 bg-muted/20 p-2 text-[11px]"
          >
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-foreground">{label}</span>
              {change.truncated && (
                <Badge variant="outline" className="h-4 px-1 text-[9px]">
                  مختصر
                </Badge>
              )}
            </div>

            {hasLists ? (
              <div className="mt-1 flex flex-wrap gap-1">
                {(change.added || []).map((item) => (
                  <span
                    key={`add-${item}`}
                    className="rounded bg-success/10 px-1.5 py-0.5 font-mono text-success"
                  >
                    + {item}
                  </span>
                ))}
                {(change.removed || []).map((item) => (
                  <span
                    key={`rem-${item}`}
                    className="rounded bg-destructive/10 px-1.5 py-0.5 font-mono text-destructive"
                  >
                    − {item}
                  </span>
                ))}
              </div>
            ) : (
              <div className="mt-1 space-y-1">
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground">
                  {change.before || "—"}
                </p>
                <p className="line-clamp-3 whitespace-pre-wrap break-words text-foreground/90">
                  {change.after || "—"}
                </p>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function DetailsBlock({
  details,
  onOpenChat,
}: {
  details: ChangelogDetails;
  onOpenChat?: () => void;
}) {
  const fields = (details.fields || []).filter((field) => field.value);
  const toolLabel = details.tool ? getAgentToolLabel(details.tool) || details.tool : "";

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-border/60 bg-muted/15 p-2.5 text-[11px]">
      <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
        {toolLabel && (
          <span className="rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary">
            {toolLabel}
          </span>
        )}
        {details.agentRole && <span>الدور: {details.agentRole}</span>}
        {details.decidedBy && (
          <>
            <span aria-hidden>·</span>
            <span>اعتمده: {details.decidedBy}</span>
          </>
        )}
        {details.draftId && (
          <span className="font-mono text-[10px] text-muted-foreground/80">
            المسودة: {String(details.draftId).slice(0, 18)}…
          </span>
        )}
      </div>

      {fields.length > 0 && (
        <dl className="grid gap-x-3 gap-y-1 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.key} className="flex min-w-0 items-baseline gap-1.5">
              <dt className="shrink-0 text-muted-foreground">{field.label}:</dt>
              <dd className="min-w-0 break-words text-foreground/90">{field.value}</dd>
            </div>
          ))}
        </dl>
      )}

      {details.ruleTitle && (
        <p className="font-semibold text-foreground">
          القاعدة: «{details.ruleTitle}»
        </p>
      )}

      {details.ruleInstructions && (
        <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border/60 bg-card p-2 text-[11px] leading-relaxed text-foreground/90">
          {details.ruleInstructions}
        </pre>
      )}

      {details.playbookId && (
        <p className="text-muted-foreground">
          الكتيب: <span className="font-mono text-[10px]">{details.playbookId}</span>
        </p>
      )}

      {details.reason && <p className="text-muted-foreground">سبب القرار: {details.reason}</p>}

      {details.error && (
        <div className="flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 p-2 text-destructive">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
          <span className="break-words">سبب الفشل: {details.error}</span>
        </div>
      )}

      {onOpenChat && (
        <button
          type="button"
          onClick={onOpenChat}
          className="text-[11px] font-medium text-primary underline-offset-2 hover:underline"
        >
          افتح محادثة الوكيل للتحقق
        </button>
      )}
    </div>
  );
}

export default function AgentHistoryTab({ agentId, onOpenChat }: AgentHistoryTabProps) {
  const { t } = useTranslation();
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await tryApiFetch<{ success: boolean; entries: ChangelogEntry[] }>(
      `agent/agents/${agentId}/changelog?take=50`,
    );
    setEntries(Array.isArray(data?.entries) ? data.entries : []);
    setLoading(false);
  }, [agentId]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="max-w-4xl space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            t("agentProfiles.history.count", "{{count}} تغيير مسجّل", {
              count: entries.length,
            })
          )}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 bg-card text-xs"
          onClick={load}
          disabled={loading}
        >
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          {t("common.refresh", "تحديث")}
        </Button>
      </div>

      {!loading && entries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/50 p-8 text-center">
          <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
            <History className="size-5" />
          </span>
          <p className="mt-2.5 text-sm font-semibold text-foreground">
            {t("agentProfiles.history.emptyTitle", "لا توجد تغييرات مسجّلة بعد")}
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            {t(
              "agentProfiles.history.emptyHint",
              "أي تعديل يطلبه الوكيل من المحادثة يظهر هنا كطلب بانتظار الاعتماد، وبعد الاعتماد يتسجّل التنفيذ أو سبب فشله.",
            )}
          </p>
          {onOpenChat && (
            <button
              type="button"
              onClick={onOpenChat}
              className="mt-3 text-xs font-medium text-primary underline-offset-2 hover:underline"
            >
              {t("agentProfiles.history.openChat", "افتح محادثة الوكيل")}
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="divide-y divide-border/60">
            {entries.map((entry) => {
              const expanded = expandedId === entry.id;
              const changes = Array.isArray(entry.changes) ? entry.changes : [];
              const details = entry.details || null;
              const outcome = describeOutcome(entry);
              const canExpand = changes.length > 0 || Boolean(details);
              const actorName =
                entry.actor?.name ||
                entry.actor?.email ||
                t("agentProfiles.history.systemActor", "النظام");

              return (
                <div key={entry.id} className="p-3 sm:p-4">
                  <button
                    type="button"
                    className="flex w-full items-start gap-2.5 text-start"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    disabled={!canExpand}
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <EntryIcon action={entry.action} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {entry.description}
                        </span>
                        {outcome && (
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium",
                              OUTCOME_CLASSES[outcome.tone],
                            )}
                          >
                            {outcome.tone === "pending" && <Clock className="size-3" />}
                            {outcome.tone === "ok" && <CheckCircle2 className="size-3" />}
                            {outcome.tone === "failed" && <XCircle className="size-3" />}
                            {outcome.label}
                          </span>
                        )}
                        {changes.length > 0 && (
                          <Badge variant="outline" className="h-4 px-1.5 text-[10px]">
                            {changes.length}
                          </Badge>
                        )}
                      </span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span>{actorName}</span>
                        <span aria-hidden>·</span>
                        <span className="tabular-nums">{formatWhen(entry.createdAt)}</span>
                        {entry.source && (
                          <>
                            <span aria-hidden>·</span>
                            <span>{SOURCE_LABELS[entry.source] || entry.source}</span>
                          </>
                        )}
                      </span>
                      {details?.ruleTitle && (
                        <span className="mt-1 block truncate text-[11px] text-foreground/80">
                          القاعدة: «{details.ruleTitle}»
                        </span>
                      )}
                    </span>
                  </button>

                  {details?.error && (
                    <div className="mt-2 flex items-start gap-1.5 rounded-md border border-destructive/30 bg-destructive/10 px-2 py-1.5 text-[11px] text-destructive">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                      <span className="break-words">سبب الفشل: {details.error}</span>
                    </div>
                  )}

                  {expanded && (
                    <>
                      {details && <DetailsBlock details={details} onOpenChat={onOpenChat} />}
                      {changes.length > 0 && <ChangesBlock changes={changes} />}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
