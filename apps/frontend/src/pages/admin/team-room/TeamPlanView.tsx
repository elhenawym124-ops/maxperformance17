import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Clock,
  GitBranch,
  Loader2,
  Play,
  Square,
  Wrench,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/utils";
import type { TeamPlanStep } from "./types";

interface TeamPlanViewProps {
  plan: TeamPlanStep[];
  rationale?: string;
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

export const TeamPlanView: React.FC<TeamPlanViewProps> = ({
  plan,
  rationale,
  editable = false,
  running = false,
  onExecutePlan,
  onCancelPlan,
}) => {
  const agentSteps = useMemo(() => plan.filter((s) => Boolean(s.agentId)), [plan]);
  const [draftSteps, setDraftSteps] = useState<TeamPlanStep[]>([]);

  useEffect(() => {
    if (editable) {
      setDraftSteps(agentSteps.map((s) => ({ ...s, enabled: s.enabled !== false })));
    }
  }, [editable, agentSteps]);

  const waves = useMemo(() => {
    const source = editable ? draftSteps : agentSteps;
    const grouped = new Map<number, TeamPlanStep[]>();
    for (const step of source) {
      const w = step.wave || 1;
      const list = grouped.get(w) || [];
      list.push(step);
      grouped.set(w, list);
    }
    return [...grouped.entries()].sort((a, b) => a[0] - b[0]);
  }, [editable, draftSteps, agentSteps]);

  const agentNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const step of agentSteps) {
      if (step.agentId) map.set(step.agentId, step.agentName || step.title);
    }
    return map;
  }, [agentSteps]);

  const enabledCount = editable ? draftSteps.filter((s) => s.enabled !== false).length : agentSteps.length;

  const updateStep = (agentId: string, patch: Partial<TeamPlanStep>) => {
    setDraftSteps((prev) => prev.map((s) => (s.agentId === agentId ? { ...s, ...patch } : s)));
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
                        ) : (
                          <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground/40" />
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-foreground">
                              {step.agentName || step.title}
                            </span>
                            {step.role && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {step.role}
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

                          {depNames.length > 0 && (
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
            onClick={() => onExecutePlan(draftSteps)}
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
