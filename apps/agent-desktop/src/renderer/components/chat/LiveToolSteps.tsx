import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, Loader2, ShieldCheck } from "lucide-react";
import { getAgentToolLabel } from "@/lib/agentLabels";
import { cn } from "@/lib/cn";
import type { UnifiedToolExecution } from "./types";

const ICONS = {
  running: <Loader2 className="size-4 shrink-0 animate-spin text-primary" />,
  success: <Check className="size-4 shrink-0 text-primary" />,
  awaiting_approval: <ShieldCheck className="size-4 shrink-0 text-warning" />,
  failed: <AlertTriangle className="size-4 shrink-0 text-destructive" />,
  error: <AlertTriangle className="size-4 shrink-0 text-destructive" />,
};

/** AG-UI live tool steps: compact by default, expandable on click to inspect redacted args, summary and timing. */
export const LiveToolSteps: React.FC<{ steps: UnifiedToolExecution[] }> = ({ steps }) => {
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <ul className="space-y-1.5 border-s border-border ps-3.5 text-sm text-muted-foreground">
      {steps.map((step, index) => {
        const hasArgs = Boolean(step.argsPreview && Object.keys(step.argsPreview).length > 0);
        const hasDetail = hasArgs || Boolean(step.resultSummary);
        const expanded = openIndex === index;
        return (
          <li key={step.callId ?? index} data-status={step.status} className="space-y-1">
            <div className="flex items-center gap-2">
              {ICONS[step.status]}
              {hasDetail ? (
                <button
                  type="button"
                  onClick={() => setOpenIndex(expanded ? null : index)}
                  aria-expanded={expanded}
                  className="inline-flex items-center gap-1.5 text-start text-foreground/90 hover:text-petrol cursor-pointer"
                >
                  <span>{getAgentToolLabel(step.name)}</span>
                  <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", expanded && "rotate-180")} />
                </button>
              ) : (
                <span>{getAgentToolLabel(step.name)}</span>
              )}
              {typeof step.durationMs === "number" && (
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground" dir="ltr">
                  {(step.durationMs / 1000).toFixed(1)}s
                </span>
              )}
            </div>
            {expanded && hasDetail && (
              <div className="ms-6 space-y-1 rounded-lg border border-border/60 bg-surface-subtle/70 p-2 text-[12px]">
                {hasArgs && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                    {Object.entries(step.argsPreview ?? {}).map(([k, v]) => (
                      <span key={k}>
                        <strong className="font-medium text-foreground">{k}:</strong> <bdi dir="auto">{String(v)}</bdi>
                      </span>
                    ))}
                  </div>
                )}
                {step.resultSummary && <p className="text-foreground/90">{step.resultSummary}</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
