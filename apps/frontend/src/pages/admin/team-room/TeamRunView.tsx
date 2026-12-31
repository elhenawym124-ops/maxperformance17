import React, { useCallback, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileDown,
  Loader2,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import AgentChatMessageBody from "@/pages/admin/agent-profiles/AgentChatMessageBody";
import { describeApproval } from "@/components/unified-agent-chat/describeApproval";
import { approvalDetails, approvalToolLabel } from "@/components/unified-agent-chat/approvalDetails";
import { exportAgentReply } from "@/components/unified-agent-chat/exportAgentReply";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/utils";
import { formatTeamRoleAr } from "./roleLabels";
import { TeamPlanView } from "./TeamPlanView";
import {
  TeamBlackboardPanel,
  TeamCheckpointBanner,
  TeamTelemetryStrip,
  TeamWaveDecisionsList,
} from "./TeamRunV4Panels";
import { useTeamRoomI18n } from "./teamRoomI18n";
import type {
  TeamAgent,
  TeamApprovalDraft,
  TeamLiveActivity,
  TeamPlanStep,
  TeamRun,
} from "./types";

interface TeamRunViewProps {
  run: TeamRun;
  allAgents?: TeamAgent[];
  isLiveRun?: boolean;
  liveActivities?: Record<string, TeamLiveActivity>;
  liveSynthesis?: string;
  busy?: boolean;
  hideMerchantLinks?: boolean;
  onExecuteApprovedPlan?: (runId: string, editedSteps: TeamPlanStep[]) => void;
  onCancelPlan?: (runId: string) => void;
  onResumeCheckpoint?: (runId: string) => void;
  onCancelCheckpoint?: (runId: string) => void;
  onRetryAgent?: (runId: string, agentId: string) => void;
  onDecideDraft: (
    runId: string,
    draft: TeamApprovalDraft,
    approved: boolean,
    silent?: boolean,
  ) => Promise<void>;
  onBulkDecideComplete?: () => void;
}

const getDraftId = (draft: TeamApprovalDraft): string => String(draft.id || draft.draftId || "");

const STATUS_BADGE: Record<TeamRun["status"], { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  planning: { label: "جاري التخطيط", variant: "secondary" },
  awaiting_plan: { label: "بانتظار اعتماد الخطة", variant: "outline" },
  awaiting_approval: { label: "بانتظار اعتماد منتصف الجولة", variant: "outline" },
  running: { label: "الفريق يعمل الآن", variant: "default" },
  completed: { label: "مكتمل", variant: "secondary" },
  stopped: { label: "تم الإيقاف", variant: "outline" },
  failed: { label: "تعذر التنفيذ", variant: "destructive" },
};

function buildFullExportMarkdown(run: TeamRun): string {
  const parts: string[] = [
    `# خطة غرفة الفريق`,
    `**الهدف:** ${run.goal}`,
    "",
  ];
  if (run.synthesis) {
    parts.push("## الملخص التنفيذي الموحّد", run.synthesis, "");
  }
  if (run.conflicts?.length) {
    parts.push("## تنبيهات وتعارضات", ...run.conflicts.map((c) => `- ${c}`), "");
  }
  if (run.nextSteps?.length) {
    parts.push("## الخطوات التالية", ...run.nextSteps.map((s) => `- ${s}`), "");
  }
  if (run.contributions?.length) {
    parts.push("## مساهمات الوكلاء");
    for (const c of run.contributions) {
      parts.push(`### ${c.agentName}${c.role ? ` (${formatTeamRoleAr(c.role)})` : ""}`, c.summary, "");
    }
  }
  return parts.join("\n").trim();
}

export const TeamRunView: React.FC<TeamRunViewProps> = ({
  run,
  allAgents = [],
  isLiveRun = false,
  liveActivities = {},
  liveSynthesis = "",
  busy = false,
  hideMerchantLinks = false,
  onExecuteApprovedPlan,
  onCancelPlan,
  onResumeCheckpoint,
  onCancelCheckpoint,
  onRetryAgent,
  onDecideDraft,
  onBulkDecideComplete,
}) => {
  const navigate = useNavigate();
  const { t } = useTeamRoomI18n();
  const [expandedAgents, setExpandedAgents] = useState<Record<string, boolean>>({});
  const [selectedDraftIds, setSelectedDraftIds] = useState<string[] | null>(null);
  const [decidingIds, setDecidingIds] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState(false);
  const [exporting, setExporting] = useState(false);

  const pendingDrafts = useMemo(
    () => (run.drafts || []).filter((d) => !d.status || d.status === "pending"),
    [run.drafts],
  );

  const conflictGroupNumbers = useMemo(() => {
    const map = new Map<string, number>();
    for (const d of run.drafts || []) {
      if (d.conflictGroupId && !map.has(d.conflictGroupId)) {
        map.set(d.conflictGroupId, map.size + 1);
      }
    }
    return map;
  }, [run.drafts]);

  const hasApprovedConflictSibling = useCallback(
    (draft: TeamApprovalDraft): boolean => {
      if (!draft.conflictGroupId) return false;
      const targetId = getDraftId(draft);
      return (run.drafts || []).some(
        (other) =>
          getDraftId(other) !== targetId &&
          other.conflictGroupId === draft.conflictGroupId &&
          other.status === "approved",
      );
    },
    [run.drafts],
  );

  // Enforce mutual exclusion per conflictGroupId by default and on every toggle
  const activeSelectedIds = useMemo(() => {
    const pendingById = new Map(pendingDrafts.map((d) => [getDraftId(d), d]));
    if (selectedDraftIds === null) {
      const seenGroups = new Set<string>();
      const out: string[] = [];
      for (const d of pendingDrafts) {
        if (hasApprovedConflictSibling(d)) continue;
        if (d.conflictGroupId) {
          if (seenGroups.has(d.conflictGroupId)) continue;
          seenGroups.add(d.conflictGroupId);
        }
        out.push(getDraftId(d));
      }
      return out;
    }
    return selectedDraftIds.filter((id) => {
      const d = pendingById.get(id);
      return Boolean(d && !hasApprovedConflictSibling(d));
    });
  }, [pendingDrafts, selectedDraftIds, hasApprovedConflictSibling]);

  const approvableSelectedIds = useMemo(
    () =>
      activeSelectedIds.filter((id) => {
        const d = pendingDrafts.find((item) => getDraftId(item) === id);
        return Boolean(d && !hasApprovedConflictSibling(d));
      }),
    [activeSelectedIds, pendingDrafts, hasApprovedConflictSibling],
  );

  const toggleDraftSelect = (draft: TeamApprovalDraft) => {
    const id = getDraftId(draft);
    const current = new Set(activeSelectedIds);
    if (current.has(id)) {
      current.delete(id);
    } else {
      if (hasApprovedConflictSibling(draft)) return;
      if (draft.conflictGroupId) {
        for (const sibling of pendingDrafts) {
          if (sibling.conflictGroupId === draft.conflictGroupId) {
            current.delete(getDraftId(sibling));
          }
        }
      }
      current.add(id);
    }
    setSelectedDraftIds([...current]);
  };

  const handleSingleDecision = async (draft: TeamApprovalDraft, approved: boolean) => {
    if (approved && hasApprovedConflictSibling(draft)) {
      toast.warning("تم اعتماد إجراء بديل في نفس مجموعة التعارض بالفعل — ارفض هذا الإجراء أو راجع البديل المعتمد");
      return;
    }
    const id = getDraftId(draft);
    setDecidingIds((prev) => ({ ...prev, [id]: true }));
    try {
      await onDecideDraft(run.id, draft, approved);
    } finally {
      setDecidingIds((prev) => ({ ...prev, [id]: false }));
    }
  };

  const handleBulkDecision = async (approved: boolean) => {
    const seenGroups = new Set<string>();
    const targets = pendingDrafts.filter((d) => {
      if (!activeSelectedIds.includes(getDraftId(d))) return false;
      if (approved && hasApprovedConflictSibling(d)) return false;
      if (approved && d.conflictGroupId) {
        if (seenGroups.has(d.conflictGroupId)) return false;
        seenGroups.add(d.conflictGroupId);
      }
      return true;
    });
    if (!targets.length) return;
    setBulkBusy(true);
    let ok = 0;
    try {
      for (const draft of targets) {
        try {
          await onDecideDraft(run.id, draft, approved, true);
          ok += 1;
        } catch {
          // individual error already toasted
        }
      }
      if (ok > 0) {
        toast.success(
          approved
            ? `تم اعتماد ${ok} من أصل ${targets.length} إجراء`
            : `تم رفض ${ok} من أصل ${targets.length} إجراء`,
        );
        onBulkDecideComplete?.();
      }
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCopyPlan = async () => {
    try {
      await navigator.clipboard.writeText(buildFullExportMarkdown(run));
      toast.success("تم نسخ الخطة الكاملة");
    } catch {
      toast.error("تعذر النسخ إلى الحافظة");
    }
  };

  const handleExportPdf = async () => {
    setExporting(true);
    try {
      await exportAgentReply(
        {
          agentName: "غرفة الفريق — الخطة التنفيذية",
          text: buildFullExportMarkdown(run),
          at: run.createdAt,
        },
        "pdf",
      );
      toast.success("تم تصدير تقرير الفريق بصيغة PDF");
    } catch (err: any) {
      toast.error(err?.message || "تعذر تصدير التقرير");
    } finally {
      setExporting(false);
    }
  };

  const isExpanded = (agentId: string, failed?: boolean) => {
    if (agentId in expandedAgents) return expandedAgents[agentId];
    // Keep failed or unsynthesized contributions open by default; collapse cleanly once executive summary is ready
    return Boolean(failed) || !run.synthesis;
  };

  const activeLiveList = Object.values(liveActivities).filter((act) => Boolean(act.activeTool || act.streamText));
  const checkpointBusy = busy || bulkBusy || Object.values(decidingIds).some(Boolean);

  const badge = STATUS_BADGE[run.status] || STATUS_BADGE.running;
  const badgeLabel =
    run.status === "awaiting_approval" ? t("statusAwaitingApproval") : badge.label;

  return (
    <article className="space-y-4 rounded-2xl border border-border/80 bg-card/70 p-4 md:p-5 shadow-xs">
      {/* Goal Header */}
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 pb-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={badge.variant} className="text-[11px]">
              {run.status === "running" || run.status === "planning" ? (
                <Loader2 className="size-3 animate-spin me-1" />
              ) : null}
              {badgeLabel}
            </Badge>
            <span className="text-[11px] text-muted-foreground">
              {new Date(run.createdAt).toLocaleString("ar-EG", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          </div>
          <p className="text-sm font-semibold leading-relaxed text-foreground whitespace-pre-wrap">
            {run.goal}
          </p>
        </div>

        {(run.synthesis || run.contributions.length > 0) && (
          <div className="flex items-center gap-1.5 shrink-0">
            <Button type="button" variant="outline" size="sm" onClick={handleCopyPlan} className="h-8 gap-1.5 text-xs">
              <Copy className="size-3.5" />
              <span>نسخ</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exporting}
              onClick={handleExportPdf}
              className="h-8 gap-1.5 text-xs"
            >
              {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <FileDown className="size-3.5" />}
              <span>PDF</span>
            </Button>
          </div>
        )}
      </header>

      {/* Telemetry & Budget Bar (v4) */}
      <TeamTelemetryStrip telemetry={run.telemetry} traceId={run.traceId} />

      {/* Error Banner */}
      {run.error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertTriangle className="size-4 shrink-0 mt-0.5" />
          <span>{run.error}</span>
        </div>
      )}

      {/* Mid-Run HITL Approval Checkpoint Banner (v4) */}
      {run.status === "awaiting_approval" && (
        <TeamCheckpointBanner
          runId={run.id}
          pendingDraftCount={pendingDrafts.length}
          remainingTasksCount={run.plan.filter((s) => Boolean(s.agentId) && s.status === "pending").length}
          busy={checkpointBusy}
          onResume={onResumeCheckpoint}
          onCancelCheckpoint={onCancelCheckpoint}
        />
      )}

      {/* Adaptive Wave Decisions & Peer Verification Callouts (v4) */}
      <TeamWaveDecisionsList decisions={run.waveDecisions} />

      {/* Plan & Waves */}
      <TeamPlanView
        runId={run.id}
        plan={run.plan}
        rationale={run.rationale}
        goal={run.goal}
        allAgents={allAgents}
        editable={run.status === "awaiting_plan"}
        running={busy}
        onExecutePlan={
          onExecuteApprovedPlan ? (steps) => onExecuteApprovedPlan(run.id, steps) : undefined
        }
        onCancelPlan={onCancelPlan ? () => onCancelPlan(run.id) : undefined}
      />

      {/* Live Streaming Activity Cards */}
      {isLiveRun && activeLiveList.length > 0 && (
        <section aria-label="النشاط الحي للوكلاء" className="space-y-2">
          {activeLiveList.map((act) => (
            <div
              key={act.agentId}
              className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Loader2 className="size-3.5 animate-spin text-primary" />
                <span className="font-semibold text-foreground">{act.agentName}</span>
                {act.activeTool && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-background px-2 py-0.5 text-[11px] text-primary border border-primary/20">
                    <Wrench className="size-3" />
                    {getAgentToolLabel(act.activeTool)}
                  </span>
                )}
              </div>
              {act.streamText && (
                <div className="text-xs leading-relaxed text-foreground/90 max-h-48 overflow-y-auto">
                  <AgentChatMessageBody text={act.streamText} />
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Live Streaming Executive Synthesis (takes precedence over stale run.synthesis during single-agent retry) */}
      {isLiveRun && Boolean(liveSynthesis) ? (
        <section
          aria-label="جاري صياغة الملخص التنفيذي"
          className="rounded-xl border border-primary/35 bg-primary/5 p-4 space-y-2.5"
        >
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin text-primary shrink-0" />
            <h3 className="text-sm font-bold text-foreground">جاري صياغة الملخص التنفيذي…</h3>
          </div>
          <div className="text-sm leading-relaxed text-foreground">
            <AgentChatMessageBody text={liveSynthesis} />
          </div>
        </section>
      ) : (
        /* Executive Synthesis Card */
        run.synthesis && (
          <section
            aria-label="الملخص التنفيذي الموحّد"
            className="rounded-xl border border-primary/30 bg-gradient-to-b from-primary/5 to-card p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary shrink-0" />
              <h3 className="text-sm font-bold text-foreground">الملخص التنفيذي وخطة القرار</h3>
            </div>

            <div className="text-sm leading-relaxed text-foreground">
              <AgentChatMessageBody text={run.synthesis} />
            </div>

            {run.conflicts && run.conflicts.length > 0 && (
              <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 space-y-1.5">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-warning">
                  <AlertTriangle className="size-3.5 text-warning shrink-0" />
                  <span>تعارضات أو ملاحظات تحتاج انتباهك:</span>
                </p>
                <ul className="list-disc ps-5 space-y-1 text-xs text-foreground/90">
                  {run.conflicts.map((conflict, idx) => (
                    <li key={idx}>{conflict}</li>
                  ))}
                </ul>
              </div>
            )}

            {run.nextSteps && run.nextSteps.length > 0 && (
              <div className="rounded-lg border border-border/70 bg-background/80 p-3 space-y-1.5">
                <p className="text-xs font-semibold text-foreground">الخطوات التنفيذية المقترحة:</p>
                <ol className="list-decimal ps-5 space-y-1 text-xs text-muted-foreground">
                  {run.nextSteps.map((step, idx) => (
                    <li key={idx} className="text-foreground/90">
                      {step}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        )
      )}

      {/* Approval Bundle Card */}
      {run.drafts && run.drafts.length > 0 && (
        <section
          aria-label="حزمة اعتمادات الخطة"
          className="rounded-xl border border-primary/40 bg-primary/5 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="size-4 text-primary shrink-0" />
              <h3 className="text-sm font-semibold text-foreground">
                حزمة اعتمادات الخطة ({run.drafts.length})
              </h3>
              {pendingDrafts.length > 0 && (
                <Badge variant="default" className="text-[11px]">
                  {pendingDrafts.length} بانتظار قرارك
                </Badge>
              )}
            </div>
            {!hideMerchantLinks && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => navigate("/admin/agent-approvals")}
                className="h-7 gap-1 text-xs"
              >
                <span>مركز الموافقات</span>
                <ExternalLink className="size-3" />
              </Button>
            )}
          </div>

          <ul className="space-y-2">
            {run.drafts.map((draft) => {
              const draftId = getDraftId(draft);
              const toolKey = draft.tool || draft.action_type || "إجراء";
              const args = (draft.action_args || draft.args || {}) as Record<string, unknown>;
              const titleText = describeApproval(toolKey, args);
              const details = approvalDetails(toolKey, args, []).slice(0, 6);
              const isPending = !draft.status || draft.status === "pending";
              const checked = activeSelectedIds.includes(draftId);
              const isRowBusy = Boolean(decidingIds[draftId]) || bulkBusy;
              const siblingApproved = isPending && hasApprovedConflictSibling(draft);
              const groupNum = draft.conflictGroupId ? conflictGroupNumbers.get(draft.conflictGroupId) : undefined;

              return (
                <li
                  key={draftId}
                  className={cn(
                    "rounded-lg border bg-card p-3 space-y-2",
                    draft.conflictGroupId && isPending
                      ? "border-warning/60"
                      : "border-border/80",
                  )}
                >
                  <div className="flex items-start gap-2.5">
                    {isPending ? (
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isRowBusy || siblingApproved}
                        title={siblingApproved ? "تم اعتماد بديل متعارض بالفعل" : undefined}
                        onChange={() => toggleDraftSelect(draft)}
                        aria-label={`تحديد ${titleText}`}
                        className="mt-1 size-4 accent-primary cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    ) : draft.status === "approved" ? (
                      <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                    ) : draft.status === "rejected" ? (
                      <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    ) : (
                      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground whitespace-pre-line">
                          {titleText}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {approvalToolLabel(toolKey, args)}
                        </Badge>
                        {draft.conflictGroupId && isPending && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[10px]"
                          >
                            {t("conflictBadge")}
                          </Badge>
                        )}
                        {groupNum && conflictGroupNumbers.size > 1 && isPending && (
                          <Badge
                            variant="outline"
                            className="border-amber-500/50 bg-amber-500/5 text-amber-700 dark:text-amber-300 text-[10px]"
                          >
                            {t("conflictGroupPrefix")} #{groupNum}
                          </Badge>
                        )}
                        {draft.agentName && (
                          <span className="text-[11px] text-muted-foreground">
                            · {draft.agentName}
                          </span>
                        )}
                      </div>

                      {draft.conflictWarning && isPending && (
                        <p className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                          <span>{draft.conflictWarning}</span>
                        </p>
                      )}

                      {siblingApproved && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300">
                          تم اعتماد بديل آخر ضمن نفس مجموعة التعارض — لا يمكن اعتماد هذا الإجراء بالتوازي.
                        </p>
                      )}

                      {details.length > 0 && (
                        <dl className="grid gap-x-4 gap-y-1 pt-1 text-[11px] sm:grid-cols-2">
                          {details.map((row, idx) => (
                            <div key={idx} className="flex gap-1.5 min-w-0">
                              <dt className="shrink-0 text-muted-foreground">{row.label}:</dt>
                              <dd className="truncate font-medium text-foreground">{row.value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      {draft.decisionNote && (
                        <p className="text-[11px] text-muted-foreground pt-0.5">{draft.decisionNote}</p>
                      )}
                    </div>

                    {isPending ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          disabled={isRowBusy || siblingApproved}
                          title={siblingApproved ? "تم اعتماد بديل متعارض بالفعل" : undefined}
                          onClick={() => void handleSingleDecision(draft, true)}
                          className="h-7 px-2.5 text-xs gap-1"
                        >
                          {isRowBusy ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
                          <span>اعتماد</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isRowBusy}
                          onClick={() => void handleSingleDecision(draft, false)}
                          className="h-7 px-2.5 text-xs gap-1"
                        >
                          <X className="size-3" />
                          <span>رفض</span>
                        </Button>
                      </div>
                    ) : (
                      <Badge
                        variant={
                          draft.status === "approved"
                            ? "secondary"
                            : draft.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                        className="text-[11px] shrink-0"
                      >
                        {draft.status === "approved"
                          ? "تم الاعتماد"
                          : draft.status === "rejected"
                            ? "مرفوض"
                            : "فشل التنفيذ"}
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {pendingDrafts.length > 1 && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={bulkBusy || activeSelectedIds.length === 0}
                onClick={() => void handleBulkDecision(false)}
                className="gap-1.5"
              >
                <X className="size-3.5" />
                <span>رفض المحدد ({activeSelectedIds.length})</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={bulkBusy || approvableSelectedIds.length === 0}
                onClick={() => void handleBulkDecision(true)}
                className="gap-1.5"
              >
                {bulkBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                <span>اعتماد الحزمة المحددة ({approvableSelectedIds.length})</span>
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Shared Typed Blackboard Inspector (v4) */}
      <TeamBlackboardPanel blackboard={run.blackboard} />

      {/* Detailed Agent Contributions */}
      {run.contributions && run.contributions.length > 0 && (
        <section aria-label="مساهمات الوكلاء التفصيلية" className="space-y-2.5">
          <h3 className="text-xs font-semibold text-muted-foreground">
            مساهمات الوكلاء التفصيلية ({run.contributions.length})
          </h3>
          <div className="space-y-2">
            {run.contributions.map((item, cIdx) => {
              const rowKey = item.isVerification ? `${item.agentId}_verify_${cIdx}` : `${item.agentId}_${cIdx}`;
              const open = isExpanded(rowKey, item.failed);
              return (
                <div
                  key={rowKey}
                  className={cn(
                    "rounded-xl border bg-background overflow-hidden",
                    item.failed ? "border-destructive/40" : item.isVerification ? "border-primary/40" : "border-border/70",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedAgents((prev) => ({ ...prev, [rowKey]: !open }))
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
                    >
                      {open ? (
                        <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                      )}
                      <span className="text-xs font-semibold text-foreground truncate">
                        {item.agentName}
                      </span>
                      {item.isVerification && (
                        <Badge variant="secondary" className="text-[10px]">
                          {t("verificationBadge")}
                        </Badge>
                      )}
                      {item.role && (
                        <Badge variant="outline" className="text-[10px]">
                          {formatTeamRoleAr(item.role)}
                        </Badge>
                      )}
                      {item.failed && (
                        <Badge variant="destructive" className="text-[10px]">
                          لم يكتمل
                        </Badge>
                      )}
                      {item.toolsUsed && item.toolsUsed.length > 0 && (
                        <span className="hidden sm:inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Wrench className="size-3" />
                          {item.toolsUsed.length} أداة
                        </span>
                      )}
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {onRetryAgent && !busy && (
                        <Button
                          type="button"
                          variant={item.failed ? "default" : "ghost"}
                          size="sm"
                          onClick={() => onRetryAgent(run.id, item.agentId)}
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <RotateCw className="size-3" />
                          <span>{item.failed ? "إعادة التشغيل" : "تحديث"}</span>
                        </Button>
                      )}
                      {!hideMerchantLinks && item.agentId !== "manager-ceo" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            navigate(`/admin/agent-profiles?agent=${encodeURIComponent(item.agentId)}&tab=chat`)
                          }
                          className="h-7 px-2 text-[11px] gap-1"
                        >
                          <ExternalLink className="size-3" />
                          <span>شات الوكيل</span>
                        </Button>
                      )}
                    </div>
                  </div>

                  {open && (
                    <div className="border-t border-border/60 px-4 py-3 space-y-2.5">
                      {item.subtask && (
                        <p className="text-[11px] text-muted-foreground bg-muted/40 rounded-md px-2.5 py-1.5">
                          <span className="font-semibold text-foreground">المهمة الفرعية: </span>
                          {item.subtask}
                        </p>
                      )}
                      {item.toolsUsed && item.toolsUsed.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {item.toolsUsed.map((tool) => (
                            <Badge key={tool} variant="secondary" className="text-[10px] font-normal">
                              {getAgentToolLabel(tool)}
                            </Badge>
                          ))}
                        </div>
                      )}
                      <div className="text-sm leading-relaxed text-foreground">
                        <AgentChatMessageBody text={item.summary} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </article>
  );
};
