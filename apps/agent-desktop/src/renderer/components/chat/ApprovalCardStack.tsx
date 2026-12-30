import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Layers } from 'lucide-react';
import { cn } from '@/lib/cn';
import { UnifiedApprovalCard } from './UnifiedApprovalCard';
import type { UnifiedApprovalDraft, UnifiedInstructionSnapshot } from './types';

export interface ApprovalCardStackProps {
  pending: UnifiedApprovalDraft[];
  busyIds: string[];
  currentInstructions?: UnifiedInstructionSnapshot;
  onDecide: (approval: UnifiedApprovalDraft, approved: boolean, reason?: string) => void;
  onAlways?: (approval: UnifiedApprovalDraft) => void;
  onExpandAll: () => void;
}

/**
 * Cursor/Hermes-style queued approval card stack above the composer:
 * shows the active decision card with a subtle 96%-scale silhouette card peeking 7px behind it
 * when multiple approvals are queued, keeping decisions inline without hijacking the whole screen.
 */
export const ApprovalCardStack: React.FC<ApprovalCardStackProps> = ({
  pending,
  busyIds,
  currentInstructions,
  onDecide,
  onAlways,
  onExpandAll,
}) => {
  const [index, setIndex] = useState(0);
  if (!pending.length) return null;

  const safeIndex = Math.min(index, pending.length - 1);
  const current = pending[safeIndex];
  const hasStack = pending.length > 1;

  return (
    <div className="relative pt-2" data-slot="approval-card-stack">
      {hasStack && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-0.5 h-6 scale-[0.96] rounded-t-xl border border-border/70 bg-frame-sidebar/90 opacity-75"
        />
      )}
      <div className="surface-elevated relative z-10 overflow-hidden rounded-xl border border-border/80 bg-frame-elevated">
        <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-frame-sidebar/60 px-3 py-1.5 text-[12px]">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-persimmon-ink" aria-hidden="true" />
            <span className="font-semibold text-foreground">بانتظار قرارك</span>
            {hasStack && (
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                {safeIndex + 1} / {pending.length}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
            {hasStack && (
              <>
                <button
                  type="button"
                  onClick={() => setIndex((i) => (i - 1 + pending.length) % pending.length)}
                  aria-label="الطلب السابق"
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <ChevronRight className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIndex((i) => (i + 1) % pending.length)}
                  aria-label="الطلب التالي"
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <ChevronLeft className="size-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onExpandAll}
              className={cn(
                'instant-hover inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11.5px] font-medium text-petrol hover:bg-petrol-tint cursor-pointer',
              )}
            >
              <Layers className="size-3" />
              <span>{hasStack ? `مراجعة (${pending.length})` : 'مراجعة'}</span>
            </button>
          </div>
        </div>
        <UnifiedApprovalCard
          key={current.id}
          approval={current}
          busy={busyIds.includes(current.id)}
          currentInstructions={currentInstructions}
          onDecide={onDecide}
          onAlways={onAlways}
        />
      </div>
    </div>
  );
};
