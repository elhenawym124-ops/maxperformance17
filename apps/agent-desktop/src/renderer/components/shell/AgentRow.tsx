import React from 'react';
import { Columns2, ExternalLink, EyeOff, Loader2, MessageSquarePlus, Pin, PinOff, SlidersHorizontal } from 'lucide-react';
import type { AgentRecord, RecentChat, SidebarDensity } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import type { Mood } from '@/components/agents/AgentFace';
import { plainLine, shortAgo } from '@/components/chat';
import { Tip } from '@/components/ui/tooltip';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import type { Run } from '@/hooks/useRuns';

export interface AgentRowProps {
  agent: AgentRecord;
  collapsed: boolean;
  density?: SidebarDensity;
  active: boolean;
  /** Pinned agents float to the top of the Team sidebar list. */
  pinned?: boolean;
  /** Its latest conversation, when the server can say. */
  last?: RecentChat;
  /** Kept for caller compatibility; conversations live in the dedicated «المحادثات» tab and agent panel. */
  chats?: RecentChat[];
  activeSessionId?: string | null;
  /** What it is working on, while it is. */
  run?: Run;
  waiting: boolean;
  unread: boolean;
  onSelect: () => void;
  onOpenChat?: (chat: { agentId: string; id: string }) => void;
  onNewChatWithAgent?: () => void;
  onOpenSplitChat?: () => void;
  onOpenInNewWindow?: () => void;
  onOpenHub?: () => void;
  onTogglePin?: () => void;
  onHideAgent?: () => void;
}

export const moodOf = (agent: AgentRecord, busy: boolean, waiting: boolean): Mood =>
  busy ? 'busy' : waiting ? 'waiting' : agent.status && agent.status.toUpperCase() !== 'ACTIVE' ? 'off' : 'ready';

/**
 * Clean compact agent card for the Team sidebar list:
 * shows avatar, name, role/live status, and instant hover micro-actions without repeating nested chat trees.
 */
export const AgentRow: React.FC<AgentRowProps> = ({
  agent,
  collapsed,
  density = 'default',
  active,
  pinned = false,
  last,
  chats = [],
  run,
  waiting,
  unread,
  onSelect,
  onNewChatWithAgent,
  onOpenSplitChat,
  onOpenInNewWindow,
  onOpenHub,
  onTogglePin,
  onHideAgent,
}) => {
  const { name, job } = agentTitle(agent);
  const state = run ? (run.step ?? 'يعمل الآن') : unread ? 'رد جديد' : waiting ? 'بانتظار قرارك' : null;
  const preview = last?.preview ? plainLine(last.preview) : '';
  const line = state ?? (preview || job);
  const mark = run ? (
    <Loader2 role="img" aria-label="يعمل الآن" className="size-3.5 shrink-0 animate-spin text-petrol" />
  ) : unread ? (
    <span role="img" aria-label="رد جديد" className="size-2 shrink-0 rounded-full bg-petrol" />
  ) : waiting ? (
    <span role="img" aria-label="بانتظار قرارك" className="size-2 shrink-0 rounded-full bg-persimmon-ink" />
  ) : null;

  const isExtra = density === 'extra-compact';
  const isCompact = density === 'compact';
  const faceSize = collapsed ? 32 : isExtra ? 24 : isCompact ? 28 : 34;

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
        className={cn(
          'instant-hover relative flex min-w-0 flex-1 items-center rounded-xl border border-transparent text-start cursor-pointer',
          collapsed && 'justify-center px-0 py-2',
          !collapsed && (isExtra ? 'gap-2 px-2 py-1' : isCompact ? 'gap-2 px-2 py-1.5' : 'gap-2.5 px-2.5 py-2'),
          active
            ? 'border-petrol/25 bg-petrol-tint/60 text-foreground'
            : 'hover:bg-surface-hover/80',
        )}
      >
        <AgentFace agent={agent} size={faceSize} mood={moodOf(agent, Boolean(run), waiting)} />
        {!collapsed && (
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span
                className={cn(
                  'min-w-0 flex-1 truncate leading-snug text-foreground',
                  isExtra ? 'text-[13px]' : 'text-[13.5px]',
                  active || unread ? 'font-semibold' : 'font-medium',
                )}
              >
                {name}
              </span>
              {pinned && (
                <Pin aria-label="وكيل مثبّت" className="size-3 shrink-0 text-petrol/80 group-hover:opacity-0" />
              )}
              {isExtra ? (
                mark ?? (chats.length > 0 && <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{chats.length}</span>)
              ) : (
                last &&
                !run && (
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground group-hover:opacity-0">
                    {shortAgo(last.updatedAt)}
                  </span>
                )
              )}
            </span>
            {!isExtra && (
              <span className="flex items-center gap-1.5">
                <span className={cn('min-w-0 flex-1 truncate text-[12px] leading-snug', state ? 'text-foreground' : 'text-muted-foreground')}>
                  {line}
                </span>
                {mark}
              </span>
            )}
          </span>
        )}
        {collapsed && mark && <span className="absolute end-0.5 top-0.5 flex rounded-full bg-frame-sidebar p-0.5">{mark}</span>}
      </button>

      {!collapsed && (onOpenHub || onNewChatWithAgent || onOpenSplitChat || onOpenInNewWindow || onTogglePin || onHideAgent) && (
        <div className="pointer-events-none absolute end-1 top-1 flex items-center rounded-md bg-frame-sidebar/95 px-0.5 opacity-0 shadow-2xs ring-1 ring-border/70 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
          {onTogglePin && (
            <Tip label={pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى'} side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onTogglePin();
                }}
                aria-label={pinned ? `إلغاء تثبيت ${name}` : `تثبيت ${name}`}
                aria-pressed={pinned}
                className={cn(
                  'instant-hover inline-flex size-[18px] items-center justify-center rounded cursor-pointer hover:bg-surface-hover',
                  pinned ? 'text-petrol' : 'text-muted-foreground hover:text-petrol',
                )}
              >
                {pinned ? <PinOff className="size-2.5" /> : <Pin className="size-2.5" />}
              </button>
            </Tip>
          )}
          {onNewChatWithAgent && (
            <Tip label="محادثة جديدة" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onNewChatWithAgent();
                }}
                aria-label={`محادثة جديدة مع ${name}`}
                className="instant-hover inline-flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
              >
                <MessageSquarePlus className="size-2.5" />
              </button>
            </Tip>
          )}
          {onOpenSplitChat && (
            <Tip label="فتح جنب المحادثة (Dual Chat)" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenSplitChat();
                }}
                aria-label={`فتح ${name} في عرض مقسّم`}
                className="instant-hover inline-flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
              >
                <Columns2 className="size-2.5" />
              </button>
            </Tip>
          )}
          {onOpenInNewWindow && (
            <Tip label="فتح في نافذة مستقلة" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInNewWindow();
                }}
                aria-label={`فتح ${name} في نافذة جديدة`}
                className="instant-hover inline-flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
              >
                <ExternalLink className="size-2.5" />
              </button>
            </Tip>
          )}
          {onOpenHub && (
            <Tip label="مركز الوكيل" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenHub();
                }}
                aria-label={`مركز ${name}`}
                className="instant-hover inline-flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
              >
                <SlidersHorizontal className="size-2.5" />
              </button>
            </Tip>
          )}
          {onHideAgent && (
            <Tip label="إخفاء من القائمة" side="top">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onHideAgent();
                }}
                aria-label={`إخفاء ${name}`}
                className="instant-hover inline-flex size-[18px] items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
              >
                <EyeOff className="size-2.5" />
              </button>
            </Tip>
          )}
        </div>
      )}
    </div>
  );
};
