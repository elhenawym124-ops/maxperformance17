import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Gauge,
  GitBranch,
  PauseCircle,
  Play,
  Scale,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { approvalToolLabel } from "@/components/unified-agent-chat/approvalDetails";
import { cn } from "@/lib/utils";
import { useTeamRoomI18n } from "./teamRoomI18n";
import type { TeamBlackboard, TeamTelemetry, TeamWaveDecision } from "./types";

export const TeamTelemetryStrip: React.FC<{
  telemetry?: TeamTelemetry;
  traceId?: string | null;
}> = ({ telemetry, traceId }) => {
  const { t } = useTeamRoomI18n();
  const effectiveTrace = telemetry?.traceId || traceId || null;
  const totalTokens = Number(telemetry?.totalTokens || 0);
  const budgetTokens = Number(telemetry?.budgetTokens || 0);
  const costUsd = Number(telemetry?.estimatedCostUsd || 0);
  const effort = telemetry?.effort;

  if (!effectiveTrace && totalTokens <= 0 && !effort) return null;

  const pct = budgetTokens > 0 ? Math.min(100, Math.round((totalTokens / budgetTokens) * 100)) : 0;
  const effortLabel =
    effort === "fast"
      ? t("effortFast")
      : effort === "deep"
        ? t("effortDeep")
        : t("effortStandard");

  const copyTrace = async () => {
    if (!effectiveTrace) return;
    try {
      await navigator.clipboard.writeText(effectiveTrace);
      toast.success(t("traceCopied"));
    } catch {
      // ignore
    }
  };

  return (
    <div
      aria-label="قياس الجهد والميزانية"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 pb-2.5 text-[11px] text-muted-foreground"
    >
      {effort && (
        <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/40 px-2 py-0.5 text-foreground">
          <Gauge className="size-3 text-primary" />
          <span>{effortLabel}</span>
        </span>
      )}

      {budgetTokens > 0 && (
        <span
          className={cn(
            "inline-flex items-center gap-1.5 font-mono tabular-nums",
            telemetry?.budgetExceeded ? "text-destructive font-semibold" : "text-foreground/90",
          )}
          dir="ltr"
        >
          <Activity className="size-3 text-primary" />
          <span>
            {totalTokens.toLocaleString("en-US")} / {budgetTokens.toLocaleString("en-US")} ({pct}%)
          </span>
        </span>
      )}

      {costUsd > 0 && (
        <span className="font-mono tabular-nums text-muted-foreground" dir="ltr">
          ${costUsd.toFixed(4)}
        </span>
      )}

      {telemetry?.budgetExceeded && (
        <Badge variant="destructive" className="text-[10px]">
          {t("budgetExceeded")}
        </Badge>
      )}

      {effectiveTrace && (
        <button
          type="button"
          onClick={() => void copyTrace()}
          title={effectiveTrace}
          className="ms-auto inline-flex items-center gap-1 rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
          dir="ltr"
        >
          <Copy className="size-2.5" />
          <span>{effectiveTrace.slice(0, 18)}</span>
        </button>
      )}
    </div>
  );
};

export const TeamCheckpointBanner: React.FC<{
  runId: string;
  pendingDraftCount: number;
  remainingTasksCount: number;
  busy?: boolean;
  onResume?: (runId: string) => void;
  onCancelCheckpoint?: (runId: string) => void;
}> = ({ runId, pendingDraftCount, remainingTasksCount, busy, onResume, onCancelCheckpoint }) => {
  const { t } = useTeamRoomI18n();
  return (
    <section
      aria-label={t("checkpointTitle")}
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/45 bg-warning/10 px-4 py-3"
    >
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <PauseCircle className="size-4 text-warning shrink-0" />
          <span>{t("checkpointTitle")}</span>
        </p>
        <p className="text-[11px] text-muted-foreground">
          {t("checkpointHint")} ({pendingDraftCount} {t("pendingApprovalsUnit")} · {remainingTasksCount} {t("remainingTasksUnit")})
        </p>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {onCancelCheckpoint && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onCancelCheckpoint(runId)}
            className="gap-1.5 shrink-0"
          >
            <X className="size-3.5" />
            <span>{t("cancelCheckpointBtn")}</span>
          </Button>
        )}
        {onResume && (
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onResume(runId)}
            className="gap-1.5 shrink-0"
          >
            <Play className="size-3.5" />
            <span>{t("resumeCheckpointBtn")}</span>
          </Button>
        )}
      </div>
    </section>
  );
};

export const TeamWaveDecisionsList: React.FC<{ decisions?: TeamWaveDecision[] }> = ({ decisions }) => {
  const { t } = useTeamRoomI18n();
  if (!decisions || decisions.length === 0) return null;

  const actionLabel = (action: TeamWaveDecision["action"]) => {
    if (action === "continue") return t("waveActionContinue");
    if (action === "halt_early") return t("waveActionHalt");
    if (action === "adjust") return t("waveActionAdjust");
    if (action === "skip_tasks") return t("waveActionSkipTasks");
    if (action === "adjust_tasks") return t("waveActionAdjustTasks");
    if (action === "spawn_agent") return t("waveActionSpawn");
    if (action === "peer_verify") return t("waveActionVerify");
    if (action === "checkpoint_pause") return t("waveActionPause");
    return action;
  };

  return (
    <section aria-label={t("waveDecisionsTitle")} className="space-y-1.5">
      {decisions.map((d, idx) => (
        <div
          key={`${d.action}_${idx}`}
          className={cn(
            "flex flex-wrap items-start gap-2 rounded-lg border px-3 py-2 text-xs",
            d.action === "halt_early"
              ? "border-warning/40 bg-warning/10"
              : d.action === "peer_verify"
                ? "border-primary/35 bg-primary/5"
                : "border-border/70 bg-muted/30",
          )}
        >
          {d.action === "peer_verify" ? (
            <Scale className="size-3.5 text-primary shrink-0 mt-0.5" />
          ) : d.action === "halt_early" ? (
            <AlertTriangle className="size-3.5 text-warning shrink-0 mt-0.5" />
          ) : (
            <GitBranch className="size-3.5 text-primary shrink-0 mt-0.5" />
          )}
          <Badge variant={d.action === "halt_early" ? "outline" : "secondary"} className="text-[10px] shrink-0">
            {actionLabel(d.action)}
          </Badge>
          {d.reason && <span className="text-foreground/90 leading-relaxed flex-1 min-w-0">{d.reason}</span>}
        </div>
      ))}
    </section>
  );
};

export const TeamBlackboardPanel: React.FC<{ blackboard?: TeamBlackboard }> = ({ blackboard }) => {
  const { t } = useTeamRoomI18n();
  const [open, setOpen] = useState(false);

  const entries = blackboard?.entries || [];
  const entities = blackboard?.entities || [];
  const decisions = blackboard?.approvedDecisions || [];
  const blockers = blackboard?.signals?.blockers || [];
  if (entries.length === 0 && entities.length === 0 && decisions.length === 0 && blockers.length === 0) return null;

  const statusLabel = (status: string) => {
    const s = String(status || "").toLowerCase();
    if (s === "approved") return t("draftStatusApproved");
    if (s === "rejected") return t("draftStatusRejected");
    if (s === "failed") return t("draftStatusFailed");
    if (s === "pending") return t("draftStatusPending");
    return status;
  };

  return (
    <section aria-label={t("blackboardTitle")} className="rounded-xl border border-border/70 bg-background overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-muted/40 cursor-pointer"
      >
        <span className="flex items-center gap-2 font-semibold text-foreground">
          <Database className="size-3.5 text-primary shrink-0" />
          <span>{t("blackboardTitle")}</span>
          <Badge variant="outline" className="text-[10px] font-mono tabular-nums">
            v{blackboard?.version || 1} · {entries.length}
          </Badge>
          {blackboard?.signals?.zeroStockDetected && (
            <Badge variant="destructive" className="text-[10px]">
              {t("blackboardZeroStock")}
            </Badge>
          )}
        </span>
        {open ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="border-t border-border/60 p-3.5 space-y-3 text-xs">
          {blockers.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>{t("blackboardBlockers")}</span>
              </p>
              <ul className="list-disc ps-5 space-y-0.5 text-[11px] text-foreground/90">
                {blockers.map((blocker, bIdx) => (
                  <li key={`${blocker}_${bIdx}`}>{blocker}</li>
                ))}
              </ul>
            </div>
          )}

          {entities.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">{t("blackboardEntities")}</p>
              <div className="flex flex-wrap gap-1.5">
                {entities.map((ent) => (
                  <Badge key={ent} variant="secondary" className="font-mono text-[10px]">
                    {ent}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {decisions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">{t("blackboardDecisions")}</p>
              <div className="flex flex-wrap gap-1.5">
                {decisions.map((dec) => (
                  <Badge key={dec.draftId} variant="outline" className="text-[10px]">
                    {dec.actionType ? approvalToolLabel(dec.actionType, {}) : dec.draftId}: {statusLabel(dec.status)}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            {entries.map((entry, idx) => (
              <div key={`${entry.agentId}_${idx}`} className="rounded-lg border border-border/60 bg-card p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{entry.agentName}</span>
                  {entry.wave && (
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">W{entry.wave}</span>
                  )}
                </div>
                {entry.metrics && Object.keys(entry.metrics).length > 0 && (
                  <dl className="grid grid-cols-2 gap-1 text-[11px]">
                    {Object.entries(entry.metrics).slice(0, 6).map(([k, v]) => (
                      <div key={k} className="truncate">
                        <dt className="inline text-muted-foreground">{k}: </dt>
                        <dd className="inline font-mono tabular-nums text-foreground">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {entry.keyFacts && entry.keyFacts.length > 0 && (
                  <div className="pt-1 border-t border-border/40 space-y-0.5">
                    <p className="text-[10px] font-medium text-muted-foreground">{t("blackboardKeyFacts")}</p>
                    <ul className="list-disc ps-4 space-y-0.5 text-[11px] text-foreground/90">
                      {entry.keyFacts.slice(0, 5).map((fact, fIdx) => (
                        <li key={fIdx}>{fact}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
