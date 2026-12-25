import React from 'react';
import { Loader2 } from 'lucide-react';
import type { AgentRecord, RecentChat } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import type { Mood } from '@/components/agents/AgentFace';
import { plainLine, shortAgo } from '@/components/chat';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import type { Run } from '@/hooks/useRuns';

export interface AgentRowProps {
  agent: AgentRecord;
  collapsed: boolean;
  active: boolean;
  /** Its latest conversation, when the server can say. */
  last?: RecentChat;
  /** What it is working on, while it is. */
  run?: Run;
  waiting: boolean;
  unread: boolean;
  onSelect: () => void;
}

export const moodOf = (agent: AgentRecord, busy: boolean, waiting: boolean): Mood =>
  busy ? 'busy' : waiting ? 'waiting' : agent.status && agent.status.toUpperCase() !== 'ACTIVE' ? 'off' : 'ready';

/** One agent, read like a chat: who it is, then what it is doing or the last thing said. */
export const AgentRow: React.FC<AgentRowProps> = ({ agent, collapsed, active, last, run, waiting, unread, onSelect }) => {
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

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={active ? 'true' : undefined}
      title={collapsed ? `${name}، ${state ?? job}` : `${name}، ${job}`}
      className={cn(
        'relative flex w-full items-center gap-3 rounded-xl border border-transparent px-2 py-2 text-start transition-colors cursor-pointer',
        collapsed && 'justify-center px-0',
        active ? 'border-border/70 bg-surface' : 'hover:bg-surface-hover',
      )}
    >
      <AgentFace agent={agent} size={collapsed ? 32 : 38} mood={moodOf(agent, Boolean(run), waiting)} />
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn('min-w-0 flex-1 truncate text-sm leading-snug text-foreground', active || unread ? 'font-semibold' : 'font-medium')}>{name}</span>
            {last && !run && <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">{shortAgo(last.updatedAt)}</span>}
          </span>
          <span className="flex items-center gap-1.5">
            <span className={cn('min-w-0 flex-1 truncate text-[13px] leading-snug', state ? 'text-foreground' : 'text-muted-foreground')}>{line}</span>
            {mark}
          </span>
        </span>
      )}
      {collapsed && mark && <span className="absolute end-0.5 top-0.5 flex rounded-full bg-canvas p-0.5">{mark}</span>}
    </button>
  );
};
