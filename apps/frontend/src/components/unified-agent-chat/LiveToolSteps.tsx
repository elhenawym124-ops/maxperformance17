import React, { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronLeft, Loader2, ShieldCheck } from "lucide-react";
import { getAgentToolLabel } from "@/lib/agentLabels";
import type { UnifiedToolExecution } from "./types";

const ICONS = {
  running: <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />,
  success: <Check className="size-3.5 shrink-0 text-primary" />,
  awaiting_approval: <ShieldCheck className="size-3.5 shrink-0 text-warning" />,
  failed: <AlertTriangle className="size-3.5 shrink-0 text-destructive" />,
  error: <AlertTriangle className="size-3.5 shrink-0 text-destructive" />,
};

function formatDuration(ms?: number): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms <= 0) return null;
  return ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
}

/** Expandable AG-UI tool trace steps for the web chat (matches Desktop LiveToolSteps). */
export const LiveToolSteps: React.FC<{ steps: UnifiedToolExecution[] }> = ({ steps }) => {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  return (
    <ul className="space-y-1 text-xs text-muted-foreground">
      {steps.map((step, index) => {
        const key = step.callId ?? String(index);
        const argsEntries = step.argsPreview ? Object.entries(step.argsPreview) : [];
        const hasDetails = argsEntries.length > 0 || Boolean(step.resultSummary);
        const open = Boolean(expanded[key]);
        const dur = formatDuration(step.durationMs);

        return (
          <li key={key} data-status={step.status} className="space-y-1">
            <div className="flex items-center gap-1.5">
              {ICONS[step.status]}
              <span className="text-foreground/90">{getAgentToolLabel(step.name)}</span>
              {dur && <span dir="ltr" className="font-mono text-[10.5px] text-muted-foreground/80">{dur}</span>}
              {hasDetails && (
                <button
                  type="button"
                  onClick={() => setExpanded((prev) => ({ ...prev, [key]: !prev[key] }))}
                  className="inline-flex items-center gap-0.5 text-[10.5px] text-primary hover:underline cursor-pointer"
                >
                  {open ? <ChevronDown className="size-3" /> : <ChevronLeft className="size-3" />}
                  تفاصيل
                </button>
              )}
            </div>
            {open && hasDetails && (
              <div className="ms-5 rounded-md border border-border/60 bg-muted/40 px-2.5 py-1.5 text-[11px] space-y-1">
                {argsEntries.length > 0 && (
                  <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                    {argsEntries.map(([k, v]) => (
                      <span key={k}>
                        <span className="text-muted-foreground">{k}:</span>{" "}
                        <bdi dir="ltr" className="font-mono text-foreground">{v}</bdi>
                      </span>
                    ))}
                  </div>
                )}
                {step.resultSummary && <p className="text-foreground/85">{step.resultSummary}</p>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
