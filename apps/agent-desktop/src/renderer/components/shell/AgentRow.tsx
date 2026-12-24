import React from 'react';
import { Loader2 } from 'lucide-react';
import type { AgentRecord } from '@shared/contract';
import { cn } from '@/lib/cn';
import { agentTitle, initialOf } from '@/lib/agentPresentation';

export interface AgentRowProps {
  agent: AgentRecord;
  collapsed: boolean;
  active: boolean;
  running: boolean;
  waiting: boolean;
  unread: boolean;
  onSelect: () => void;
}

/** One agent: who it is, and what it is doing in place of its job when it is busy or needs an answer. */
export const AgentRow: React.FC<AgentRowProps> = ({ agent, collapsed, active, running, waiting, unread, onSelect }) => {
  const { name, job } = agentTitle(agent);
  const state = running ? 'يعمل الآن' : unread ? 'رد جديد' : waiting ? 'بانتظار قرارك' : null;
  const mark = running ? (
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
      title={collapsed ? `${name}، ${state ?? job}` : agent.description || undefined}
      className={cn(
        'relative flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-start transition-colors cursor-pointer',
        collapsed && 'justify-center px-0',
        active ? 'bg-petrol-tint' : 'hover:bg-petrol-tint/60',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold',
          active ? 'bg-petrol text-on-petrol' : 'bg-petrol-tint-2 text-petrol',
        )}
      >
        {initialOf(name)}
      </span>
      {!collapsed && (
        <span className="min-w-0 flex-1">
          <span className={cn('block truncate text-sm leading-tight', active ? 'font-semibold text-petrol' : 'text-foreground')}>{name}</span>
          <span className="block truncate text-[13px] leading-snug text-muted-foreground">{state ?? job}</span>
        </span>
      )}
      {mark && <span className={cn('flex', collapsed && 'absolute end-0.5 top-0.5 rounded-full bg-canvas p-0.5')}>{mark}</span>}
    </button>
  );
};
