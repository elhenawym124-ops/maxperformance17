import React from "react";
import { Check, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AdAction } from "./describeAdAction";
import type { AdApprovalStatus } from "./useAdApprovals";

const DECIDED: Record<Exclude<AdApprovalStatus, "pending">, { label: string; className: string }> = {
  approved: { label: "اتنفذ", className: "text-success" },
  failed: { label: "ماتنفذش", className: "text-destructive" },
  rejected: { label: "مرفوض", className: "text-muted-foreground" },
  closed: { label: "اتاخد فيه قرار", className: "text-muted-foreground" },
};

interface AdApprovalCardProps {
  action: AdAction;
  status: AdApprovalStatus;
  deciding: boolean;
  disabled: boolean;
  onDecide: (approved: boolean) => void;
}

export const AdApprovalCard: React.FC<AdApprovalCardProps> = ({ action, status, deciding, disabled, onDecide }) => (
  <section aria-label={action.title} className="mt-3 border-t border-border/70 pt-3">
    <div className="flex items-center justify-between gap-3">
      <h4 className="text-xs font-bold text-foreground">{action.title}</h4>
      {status !== "pending" && (
        <span className={cn("shrink-0 text-xs font-bold", DECIDED[status].className)}>{DECIDED[status].label}</span>
      )}
    </div>

    {action.rows.length > 0 && (
      <dl className="mt-2 space-y-1.5">
        {action.rows.map((row, index) => (
          <div key={index} className="flex items-baseline justify-between gap-4">
            <dt className="shrink-0 text-muted-foreground">{row.label}</dt>
            <dd
              dir={row.numeric ? "ltr" : "auto"}
              className={cn(
                "min-w-0 break-words text-end font-semibold text-foreground",
                row.numeric && "font-mono tabular-nums",
              )}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    )}

    {status === "pending" && (
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={disabled}
          onClick={() => onDecide(true)}
          className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground transition-transform hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
        >
          {deciding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          موافق
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onDecide(false)}
          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 px-4 text-xs font-bold text-muted-foreground transition-transform hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" />
          رفض
        </button>
      </div>
    )}
  </section>
);
