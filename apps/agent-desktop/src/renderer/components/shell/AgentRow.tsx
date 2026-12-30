import React from 'react';
import { Loader2, SlidersHorizontal } from 'lucide-react';
import type { AgentRecord, RecentChat, SidebarDensity } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import type { Mood } from '@/components/agents/AgentFace';
import { plainLine, shortAgo } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import type { Run } from '@/hooks/useRuns';

export interface AgentRowProps {
  agent: AgentRecord;
  collapsed: boolean;
  density?: SidebarDensity;
  active: boolean;
  /** Its latest conversation, when the server can say. */
  last?: RecentChat;
  /** What it is working on, while it is. */
  run?: Run;
  waiting: boolean;
  unread: boolean;
  onSelect: () => void;
  onOpenHub?: () => void;
}

export const moodOf = (agent: AgentRecord, busy: boolean, waiting: boolean): Mood =>
  busy ? 'busy' : waiting ? 'waiting' : agent.status && agent.status.toUpperCase() !== 'ACTIVE' ? 'off' : 'ready';

/** One agent, read like a chat: who it is, then what it is doing or the last thing said. */
export const AgentRow: React.FC<AgentRowProps> = ({
  agent,
  collapsed,
  density = 'default',
  active,
  last,
  run,
  waiting,
  unread,
  onSelect,
  onOpenHub,
}) => {
  const { name, job } = agentTitle(agent);
  const state = run ? (run.step ?? 'يعمل الآن') : unread ? 'رد جديد' : waiting ? 'بانتظار قرارك' : null;
  const line = state ?? ((last && plainLine(last.preview)) || job);
  const mark = run ? (
    <Loader2 role="img" aria-label="يعمل الآن" className="size-3.5 shrink-0 animate-spin text-petrol" />
  ) : unread ? (
    <span role="img" aria-label="رد جديد" className="size-2 shrink-0 rounded-full bg-petrol" />
  ) : waiting ? (
    <span role="img" aria-label="بانتظار قرارك" className="size-2 shrink-0 rounded-full bg-persimmon-ink" />
  ) : null;

  const isExtra = density === 'extra-compact';
  const isCompact = density === 'compact';
  const faceSize = collapsed ? 32 : isExtra ? 24 : isCompact ? 30 : 38;

  return (
    <div className="group relative flex items-center">
      <button
        type="button"
        onClick={onSelect}
        onContextMenu={(event) => {
          if (!onOpenHub) return;
          event.preventDefault();
          onOpenHub();
        }}
        aria-current={active ? 'true' : undefined}
        title={collapsed ? `${name}، ${state ?? job}` : `${name}، ${job}`}
        className={cn(
          'relative flex w-full items-center rounded-xl border border-transparent text-start transition-colors cursor-pointer',
          collapsed && 'justify-center px-0 py-2',
          !collapsed && (isExtra ? 'gap-2 px-2 py-1' : isCompact ? 'gap-2.5 px-2 py-1.5' : 'gap-3 px-2 py-2'),
          active ? 'border-border/70 bg-surface' : 'hover:bg-surface-hover',
        )}
      >
        <AgentFace agent={agent} size={faceSize} mood={moodOf(agent, Boolean(run), waiting)} />
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  'min-w-0 flex-1 truncate leading-snug text-foreground',
                  isExtra ? 'text-[13px]' : 'text-sm',
                  active || unread ? 'font-semibold' : 'font-medium',
                )}
              >
                {name}
              </span>
              {isExtra ? (
                mark
              ) : (
                last && !run && <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{shortAgo(last.updatedAt)}</span>
              )}
            </span>
            {!isExtra && (
              <span className="flex items-center gap-1.5">
                <span className={cn('min-w-0 flex-1 truncate text-[13px] leading-snug', state ? 'text-foreground' : 'text-muted-foreground')}>
                  {line}
                </span>
                {mark}
              </span>
            )}
          </span>
        )}
        {collapsed && mark && <span className="absolute end-0.5 top-0.5 flex rounded-full bg-canvas p-0.5">{mark}</span>}
      </button>
      {!collapsed && onOpenHub && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenHub();
          }}
          aria-label={`مركز ${name}`}
          title={`مركز الوكيل: ${name}`}
          className="absolute end-1.5 top-1/2 hidden size-7 -translate-y-1/2 items-center justify-center rounded-lg bg-surface/95 text-muted-foreground shadow-2xs ring-1 ring-border/70 hover:text-petrol group-hover:inline-flex cursor-pointer"
        >
          <SlidersHorizontal className="size-3.5" />
        </button>
      )}
    </div>
  );
};
