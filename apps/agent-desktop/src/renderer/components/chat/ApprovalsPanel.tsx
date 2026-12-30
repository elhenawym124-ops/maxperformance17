import React from "react";
import { X } from "lucide-react";
import { UnifiedApprovalCard } from "./UnifiedApprovalCard";
import { approvalToolLabel } from "./approvalDetails";
import type { UnifiedApprovalDraft, UnifiedInstructionSnapshot } from "./types";

interface ApprovalsPanelProps {
  pending: UnifiedApprovalDraft[];
  busyIds: string[];
  currentInstructions?: UnifiedInstructionSnapshot;
  onDecide: (approval: UnifiedApprovalDraft, approved: boolean, reason?: string) => void;
  onAlways?: (approval: UnifiedApprovalDraft) => void;
  onClose: () => void;
}

/** What the open agent wants to do, beside the conversation rather than in its place. */
export const ApprovalsPanel: React.FC<ApprovalsPanelProps> = ({ pending, busyIds, currentInstructions, onDecide, onAlways, onClose }) => (
  <aside
    aria-label="الموافقات"
    className="flex w-[380px] shrink-0 flex-col border-s border-border/70 bg-surface max-[1180px]:absolute max-[1180px]:inset-y-0 max-[1180px]:end-0 max-[1180px]:z-20 max-[1180px]:shadow-xl max-[1180px]:shadow-foreground/10"
  >
    <div className="flex h-12 shrink-0 items-center gap-2 border-b border-border/70 pe-2 ps-4">
      <h2 className="flex-1 text-sm font-semibold text-foreground">
        بانتظار قرارك <span className="font-normal tabular-nums text-muted-foreground">{pending.length}</span>
      </h2>
      <button
        type="button"
        onClick={onClose}
        aria-label="إغلاق الموافقات"
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
      >
        <X className="size-4" />
      </button>
    </div>
    <div className="min-h-0 flex-1 divide-y divide-border/70 overflow-y-auto">
      {pending.map((approval) => (
        <UnifiedApprovalCard
          key={approval.id}
          approval={approval}
          busy={busyIds.includes(approval.id)}
          currentInstructions={currentInstructions}
          onDecide={onDecide}
          onAlways={onAlways}
        />
      ))}
    </div>
  </aside>
);

/** One line above the composer: how many decisions wait, and the way to them. */
export const ApprovalsBar: React.FC<{ pending: UnifiedApprovalDraft[]; onOpen: () => void }> = ({ pending, onOpen }) => {
  const [first] = pending;
  if (!first) return null;
  const count = pending.length;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-surface py-2 pe-2 ps-3.5 text-sm">
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-persimmon-ink" />
      <span className="min-w-0 flex-1 truncate text-foreground">
        {count === 1 ? approvalToolLabel(first.tool, first.args) : count === 2 ? "طلبان" : `${count} ${count <= 10 ? "طلبات" : "طلبًا"}`}
        <span className="text-muted-foreground"> بانتظار قرارك</span>
      </span>
      <button
        type="button"
        onClick={onOpen}
        className="h-8 shrink-0 rounded-lg bg-petrol px-3.5 text-[13px] font-semibold text-on-petrol transition-[background-color,transform] cursor-pointer hover:bg-petrol-hover active:scale-[0.97]"
      >
        مراجعة
      </button>
    </div>
  );
};
