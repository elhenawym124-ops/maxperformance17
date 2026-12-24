import React from "react";
import { AlertTriangle, Check, Loader2, ShieldCheck } from "lucide-react";
import { getAgentToolLabel } from "@/lib/agentLabels";
import type { UnifiedToolExecution } from "./types";

const ICONS = {
  running: <Loader2 className="size-4 shrink-0 animate-spin text-primary" />,
  success: <Check className="size-4 shrink-0 text-primary" />,
  awaiting_approval: <ShieldCheck className="size-4 shrink-0 text-warning" />,
  failed: <AlertTriangle className="size-4 shrink-0 text-destructive" />,
  error: <AlertTriangle className="size-4 shrink-0 text-destructive" />,
};

/** The tools of the turn being written, each marked as it starts and ends. */
export const LiveToolSteps: React.FC<{ steps: UnifiedToolExecution[] }> = ({ steps }) => (
  <ul className="space-y-1.5 border-s border-border ps-3.5 text-sm text-muted-foreground">
    {steps.map((step, index) => (
      <li key={step.callId ?? index} data-status={step.status} className="flex items-center gap-2">
        {ICONS[step.status]}
        <span>{getAgentToolLabel(step.name)}</span>
      </li>
    ))}
  </ul>
);
