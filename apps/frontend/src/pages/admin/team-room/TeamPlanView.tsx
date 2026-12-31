import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  GitBranch,
  Loader2,
  Play,
  Plus,
  Square,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/utils";
import { formatTeamRoleAr } from "./roleLabels";
import { useTeamRoomI18n } from "./teamRoomI18n";
import type { TeamAgent, TeamPlanStep } from "./types";

interface TeamPlanViewProps {
  runId?: string;
  plan: TeamPlanStep[];
  rationale?: string;
  goal?: string;
  allAgents?: TeamAgent[];
  editable?: boolean;
  running?: boolean;
  onExecutePlan?: (editedSteps: TeamPlanStep[]) => void;
  onCancelPlan?: () => void;
}

function formatDuration(ms?: number): string | null {
  if (!ms || ms < 500) return null;
  const sec = ms / 1000;
  return sec < 60 ? `${sec.toFixed(1)} ث` : `${Math.floor(sec / 60)} د ${Math.round(sec % 60)} ث`;
}

/** Check if adding `agentId -> depId` would create a cycle among enabled steps. */
function wouldCreateCycle(steps: TeamPlanStep[], agentId: string, candidateDepId: string): boolean {
  if (agentId === candidateDepId) return true;
  const enabledIds = new Set(steps.filter((s) => s.agentId && s.enabled !== false).map((s) => s.agentId!));
  const depMap = new Map<string, string[]>();
  for (const s of steps) {
    if (s.agentId && s.enabled !== false) {
      depMap.set(
        s.agentId,
        (s.dependsOn || []).filter((d) => enabledIds.has(d)),
      );
    }
  }
  const visited = new Set<string>();
  const stack = [candidateDepId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === agentId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of depMap.get(cur) || []) stack.push(next);
  }
  return false;
}

/** Recompute wave numbers from dependsOn dynamically for live DAG preview while editing. */
function computeDynamicWaves(steps: TeamPlanStep[]): TeamPlanStep[] {
  const validIds = new Set(steps.filter((s) => s.agentId && s.enabled !== false).map((s) => s.agentId!));
  const waveOf = new Map<string, number>();
  const visiting = new Set<string>();

  const resolveWave = (id: string): number => {
    if (waveOf.has(id)) return waveOf.get(id)!;
    if (visiting.has(id)) return 1;
    visiting.add(id);
    const step = steps.find((s) => s.agentId === id);
    const deps = (step?.dependsOn || []).filter((d) => validIds.has(d) && d !== id);
    const w = deps.length === 0 ? 1 : Math.max(...deps.map(resolveWave)) + 1;
    visiting.delete(id);
    waveOf.set(id, w);
    return w;
  };

  return steps.map((s) => {
    if (!s.agentId || s.enabled === false) return { ...s, wave: s.wave || 1 };
    return {
      ...s,
      dependsOn: (s.dependsOn || []).filter((d) => validIds.has(d) && d !== s.agentId),
      wave: resolveWave(s.agentId),
    };
  });
}

export const TeamPlanView: React.FC<TeamPlanViewProps> = ({
  runId,
  plan,
  rationale,
  goal,
  allAgents = [],
  editable = false,
  running = false,
  onExecutePlan,
  onCancelPlan,
}) => {
  const { t } = useTeamRoomI18n();
  const agentSteps = useMemo(() => plan.filter((s) => Boolean(s.agentId)), [plan]);
  const [draftSteps, setDraftSteps] = useState<TeamPlanStep[]>([]);
  const [addAgentId, setAddAgentId] = useState("");
  const initKeyRef = useRef("");

  const planInitKey = useMemo(
    () =>
      editable
        ? `${runId || ""}:${agentSteps.map((s) => `${s.id}:${s.agentId || ""}:${s.subtask || ""}`).join("|")}`
        : "",
    [editable, runId, agentSteps],
  );

  useEffect(() => {
    if (!editable) {
      initKeyRef.current = "";
      return;
    }
    if (initKeyRef.current === planInitKey) return;
    initKeyRef.current = planInitKey;
    setDraftSteps(
      agentSteps.map((s) => ({
        ...s,
        enabled: s.enabled !== false,
        dependsOn: [...(s.dependsOn || [])],
      })),
    );
  }, [editable, planInitKey, agentSteps]);

  const computedDraftSteps = useMemo(
    () => (editable ? computeDynamicWaves(draftSteps) : agentSteps),
    [editable, draftSteps, agentSteps],
  );

  const waves = useMemo(() => {
    const grouped = new Map<number, TeamPlanStep[]>();
    for (const step of computedDraftSteps) {
      const w = step.wave || 1;
      const list = grouped.get(w) || [];
      list.push(step);
      grouped.set(w, list);
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0]);
  }, [computedDraftSteps]);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const step of computedDraftSteps) {
      if (step.agentId) map.set(step.agentId, step.agentName || step.title);
    }
    return map;
  }, [computedDraftSteps]);

  const addableAgents = useMemo(() => {
    const existing = new Set(draftSteps.map((s) => s.agentId).filter(Boolean));
    return allAgents.filter((a) => !existing.has(a.id));
  }, [allAgents, draftSteps]);

  const enabledCount = editable ? computedDraftSteps.filter((s) => s.enabled !== false).length : agentSteps.length;

  const updateStep = (agentId: string, patch: Partial<TeamPlanStep>) => {
    setDraftSteps((prev) => prev.map((s) => (s.agentId === agentId ? { ...s, ...patch } : s)));
  };

  const toggleDependency = (agentId: string, depId: string) => {
    setDraftSteps((prev) => {
      const target = prev.find((s) => s.agentId === agentId);
      if (!target) return prev;
      const current = target.dependsOn || [];
      if (current.includes(depId)) {
        return prev.map((s) => (s.agentId === agentId ? { ...s, dependsOn: current.filter((d) => d !== depId) } : s));
      }
      if (wouldCreateCycle(prev, agentId, depId)) return prev;
      return prev.map((s) => (s.agentId === agentId ? { ...s, dependsOn: [...current, depId] } : s));
    });
  };

  const handleAddAgentStep = () => {
    const picked = addableAgents.find((a) => a.id === addAgentId);
    if (!picked) return;
    setDraftSteps((prev) => [
      ...prev,
      {
        id: `agent_${picked.id}`,
        agentId: picked.id,
        agentName: picked.name,
        role: picked.role,
        title: `مهمة ${picked.name}`,
        subtask: goal ? `قدّم مساهمتك ضمن تخصصك (${picked.name}) لتحقيق الهدف: ${goal}` : `مهمة ${picked.name}`,
        dependsOn: [],
        wave: 1,
        status: "pending",
        enabled: true,
      },
    ]);
    setAddAgentId("");
  };

  const synthesizeStep = plan.find((s) => s.id === "synthesize");

  if (plan.length === 0) return null;

  return (
    <section
      aria-label="خطة عمل الفريق"
      className={cn(
        "rounded-xl border p-4 space-y-3",
        editable
          ? "border-primary/40 bg-primary/5"
          : "border-border/80 bg-card",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitBranch className="size-4 text-primary shrink-0" />
          <h3 className="text-xs font-semibold text-foreground">
            {editable ? "راجع وعدّل خطة الفريق قبل التنفيذ" : "خطة العمل والموجات الحية"}
          </h3>
          {waves.length > 1 && (
            <Badge variant="outline" className="text-[11px]">
              {waves.length} موجات تنفيذ
            </Badge>
          )}
        </div>
        {synthesizeStep?.status === "running" && (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-primary">
            <Loader2 className="size-3 animate-spin" />
            جاري تجميع الملخص التنفيذي…
          </span>
        )}
      </div>

      {rationale && (
        <p className="text-xs leading-relaxed text-muted-foreground">{rationale}</p>
      )}

      {agentSteps.length === 0 ? (
        <ul className="space-y-1.5">
          {plan.map((step) => (
            <li key={step.id} className="flex items-center gap-2 text-xs text-muted-foreground">
              {step.status === "running" ? (
                <Loader2 className="size-3.5 animate-spin text-primary shrink-0" />
              ) : step.status === "done" ? (
                <CheckCircle2 className="size-3.5 text-primary shrink-0" />
              ) : (
                <Circle className="size-3.5 text-muted-foreground/50 shrink-0" />
              )}
              <span>{step.title}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-3">
          {waves.map(([waveNum, steps]) => (
            <div key={waveNum} className="space-y-2">
              <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
                <span className="rounded-md bg-muted px-2 py-0.5 text-foreground">
                  الموجة {waveNum}
                </span>
                <span>
                  {steps.length > 1
                    ? "تعمل بالتوازي لتسريع التنفيذ"
                    : waveNum > 1
                      ? "تبني على مخرجات الموجة السابقة"
                      : "تنفيذ مباشر"}
                </span>
              </div>

              <div className="grid gap-2 md:grid-cols-2">
                {steps.map((step) => {
                  const isDisabled = editable && step.enabled === false;
                  const duration = formatDuration(step.durationMs);
                  const depNames = (step.dependsOn || [])
                    .map((id) => agentNameById.get(id))
                    .filter(Boolean);
                  const otherPeers = editable
                    ? computedDraftSteps.filter(
                        (other) => other.agentId && other.agentId !== step.agentId && other.enabled !== false,
                      )
                    : [];

                  return (
                    <div
                      key={step.id}
                      className={cn(
                        "rounded-lg border p-3 transition-colors space-y-2",
                        isDisabled
                          ? "border-border/50 bg-muted/30 opacity-60"
                          : step.status === "running"
                            ? "border-primary/50 bg-primary/5"
                            : step.status === "failed"
                              ? "border-destructive/40 bg-destructive/5"
                              : "border-border/70 bg-background",
                      )}
                    >
                      <div className="flex items-start gap-2">
                        {editable ? (
                          <input
                            type="checkbox"
                            checked={step.enabled !== false}
                            disabled={running}
                            onChange={(e) =>
                              step.agentId && updateStep(step.agentId, { enabled: e.target.checked })
                            }
                            aria-label={`تضمين ${step.agentName || step.title}`}
                            className="mt-0.5 size-4 accent-primary cursor-pointer"
                          />
                        ) : step.status === "done" ? (
                          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
                        ) : step.status === "running" ? (
                          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-primary" />
                        ) : step.status === "failed" ? (
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                        ) : step.status === "stopped" ? (
                          <Square className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                        ) : step.status === "skipped" ? (
                          <X className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" />
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={cn(
                                "text-xs font-semibold",
                                step.status === "skipped"
                                  ? "line-through text-muted-foreground"
                                  : "text-foreground",
                              )}
                            >
                              {step.agentName || step.title}
                            </span>
                            {step.status === "skipped" && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-muted-foreground">
                                {t("statusSkipped")}
                              </Badge>
                            )}
                            {step.role && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {formatTeamRoleAr(step.role)}
                              </Badge>
                            )}
                            {duration && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground ms-auto font-mono tabular-nums">
                                <Clock className="size-2.5" />
                                {duration}
                              </span>
                            )}
                          </div>

                          {editable ? (
                            <>
                              <textarea
                                rows={2}
                                value={step.subtask || ""}
                                disabled={running || isDisabled}
                                aria-label={`المهمة الفرعية لـ ${step.agentName || step.title}`}
                                onChange={(e) =>
                                  step.agentId && updateStep(step.agentId, { subtask: e.target.value })
                                }
                                className="w-full resize-none rounded-md border border-border/80 bg-card px-2 py-1.5 text-xs text-foreground focus:border-primary focus:outline-none"
                              />
                              {!isDisabled && otherPeers.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                  <span className="text-[10px] text-muted-foreground">ينتظر:</span>
                                  {otherPeers.map((peer) => {
                                    const depActive = (step.dependsOn || []).includes(peer.agentId!);
                                    const blocked = !depActive && wouldCreateCycle(computedDraftSteps, step.agentId!, peer.agentId!);
                                    return (
                                      <button
                                        key={peer.agentId}
                                        type="button"
                                        disabled={running || blocked}
                                        onClick={() => step.agentId && toggleDependency(step.agentId, peer.agentId!)}
                                        className={cn(
                                          "rounded-full border px-2 py-0.5 text-[10px] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed",
                                          depActive
                                            ? "border-primary bg-primary/10 font-medium text-primary"
                                            : "border-border/70 text-muted-foreground hover:text-foreground",
                                        )}
                                      >
                                        {peer.agentName || peer.title}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          ) : (
                            step.subtask && (
                              <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                                {step.subtask}
                              </p>
                            )
                          )}

                          {step.activeTool && step.status === "running" && (
                            <div className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] text-primary">
                              <Wrench className="size-3 animate-pulse" />
                              <span>يشغّل: {getAgentToolLabel(step.activeTool)}</span>
                            </div>
                          )}

                          {!editable && depNames.length > 0 && (
                            <p className="text-[10px] text-muted-foreground">
                              يعتمد على: {depNames.join("، ")}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {editable && addableAgents.length > 0 && computedDraftSteps.length < 8 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-2.5">
          <select
            value={addAgentId}
            disabled={running}
            onChange={(e) => setAddAgentId(e.target.value)}
            aria-label="إضافة وكيل للخطة"
            className="h-8 rounded-lg border border-border/80 bg-card px-2.5 text-xs text-foreground focus:border-primary focus:outline-none"
          >
            <option value="">+ إضافة وكيل آخر للخطة…</option>
            {addableAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({formatTeamRoleAr(a.role)})
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={running || !addAgentId}
            onClick={handleAddAgentStep}
            className="h-8 gap-1 text-xs"
          >
            <Plus className="size-3.5" />
            <span>إضافة للخطة</span>
          </Button>
        </div>
      )}

      {editable && onExecutePlan && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
          {onCancelPlan && (
            <Button type="button" variant="ghost" size="sm" disabled={running} onClick={onCancelPlan}>
              <X className="size-3.5 me-1" />
              إلغاء
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            disabled={running || enabledCount === 0}
            onClick={() => onExecutePlan(computedDraftSteps)}
            className="gap-1.5"
          >
            <Play className="size-3.5" />
            <span>اعتماد الخطة وبدء التنفيذ ({enabledCount})</span>
          </Button>
        </div>
      )}
    </section>
  );
};
