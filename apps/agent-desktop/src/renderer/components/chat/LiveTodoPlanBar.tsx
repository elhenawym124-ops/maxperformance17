import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  ClipboardList,
  Loader2,
  Play,
  X,
} from 'lucide-react';
import type { TodoPlanSnapshot } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export interface LiveTodoPlanBarProps {
  plan: TodoPlanSnapshot;
  awaitingExecution?: boolean;
  sending?: boolean;
  onExecutePlan?: () => void;
  onDismiss?: () => void;
}

export const LiveTodoPlanBar: React.FC<LiveTodoPlanBarProps> = ({
  plan,
  awaitingExecution = false,
  sending = false,
  onExecutePlan,
  onDismiss,
}) => {
  const [expanded, setExpanded] = useState(true);
  const total = plan.total_tasks || plan.tasks.length;
  const done = plan.completed_tasks;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const activeStep = plan.tasks.find((t) => t.status === 'IN_PROGRESS') ?? plan.tasks.find((t) => t.status === 'PENDING');
  const allDone = total > 0 && done >= total;

  return (
    <div
      data-testid="live-todo-plan-bar"
      className="mb-2 overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm"
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 items-center gap-2 text-start cursor-pointer"
        >
          <ClipboardList className="size-4 shrink-0 text-petrol" />
          <span className="truncate text-[13px] font-semibold text-foreground">{plan.title}</span>
          <span
            className={cn(
              'shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums',
              allDone ? 'bg-petrol-tint text-petrol' : 'bg-surface-subtle text-muted-foreground',
            )}
          >
            {done}/{total}
          </span>
          {!expanded && activeStep && !allDone && (
            <span className="hidden truncate text-[12px] text-muted-foreground sm:inline">
              · {activeStep.title}
            </span>
          )}
          <span className="ms-auto text-muted-foreground">
            {expanded ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </span>
        </button>

        {awaitingExecution && !allDone && onExecutePlan && (
          <Button
            size="sm"
            disabled={sending}
            onClick={onExecutePlan}
            data-testid="execute-approved-plan-btn"
            className="h-7 shrink-0 px-2.5 text-[12px]"
          >
            <Play className="size-3.5" />
            اعتماد وبدء التنفيذ
          </Button>
        )}

        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="إخفاء قائمة المهام"
            className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {/* Progress meter */}
      <div className="h-1 w-full bg-surface-subtle">
        <div
          className="h-full bg-petrol transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      {expanded && (
        <ul className="max-h-44 space-y-1 overflow-y-auto px-3 py-2 text-[12.5px]">
          {plan.tasks.map((task) => {
            const isSubtask = task.parent !== undefined && task.parent !== null;
            return (
              <li
                key={task.id}
                className={cn(
                  'flex items-start gap-2 rounded-md px-1.5 py-1',
                  isSubtask && 'ps-6',
                  task.status === 'IN_PROGRESS' && 'bg-petrol-tint/40',
                  task.status === 'BLOCKED' && 'bg-persimmon/10',
                )}
              >
                <span className="mt-0.5 shrink-0">
                  {task.status === 'DONE' ? (
                    <CheckCircle2 className="size-3.5 text-petrol" />
                  ) : task.status === 'IN_PROGRESS' ? (
                    <Loader2 className="size-3.5 animate-spin text-petrol motion-reduce:animate-none" />
                  ) : task.status === 'BLOCKED' ? (
                    <AlertTriangle className="size-3.5 text-persimmon" />
                  ) : (
                    <Circle className="size-3.5 text-muted-foreground/70" />
                  )}
                </span>
                <span
                  className={cn(
                    'min-w-0 flex-1 leading-snug',
                    task.status === 'DONE'
                      ? 'text-muted-foreground line-through'
                      : task.status === 'IN_PROGRESS'
                        ? 'font-medium text-foreground'
                        : 'text-foreground/90',
                  )}
                >
                  <span className="me-1 font-mono text-[11px] tabular-nums text-muted-foreground">{task.id}.</span>
                  {task.title}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
