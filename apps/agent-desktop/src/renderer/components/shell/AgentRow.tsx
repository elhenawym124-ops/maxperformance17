import React, { useState } from 'react';
import { ChevronDown, Columns2, ExternalLink, EyeOff, Loader2, MessageSquarePlus, SlidersHorizontal } from 'lucide-react';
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
  /** Its latest conversation, when the server can say. */
  last?: RecentChat;
  /** Recent conversations belonging to this agent (rendered nested under the agent card). */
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
  onHideAgent?: () => void;
}

export const moodOf = (agent: AgentRecord, busy: boolean, waiting: boolean): Mood =>
  busy ? 'busy' : waiting ? 'waiting' : agent.status && agent.status.toUpperCase() !== 'ACTIVE' ? 'off' : 'ready';

const INITIAL_NESTED_CHATS = 3;

/**
 * One agent card with inline nested recent chats (3 most recent + "عرض الكل" disclosure),
 * instant hover actions (new chat, agent hub, hide), and clean indentation guide.
 */
export const AgentRow: React.FC<AgentRowProps> = ({
  agent,
  collapsed,
  density = 'default',
  active,
  last,
  chats = [],
  activeSessionId = null,
  run,
  waiting,
  unread,
  onSelect,
  onOpenChat,
  onNewChatWithAgent,
  onOpenSplitChat,
  onOpenInNewWindow,
  onOpenHub,
  onHideAgent,
}) => {
  const { name, job } = agentTitle(agent);
  const [showAllChats, setShowAllChats] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState(true);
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
  const faceSize = collapsed ? 32 : isExtra ? 24 : isCompact ? 28 : 34;

  // Always keep the currently open session visible even if it is older than the top 3.
  const visibleChats = (() => {
    if (showAllChats || chats.length <= INITIAL_NESTED_CHATS) return chats;
    const top = chats.slice(0, INITIAL_NESTED_CHATS);
    if (activeSessionId && !top.some((c) => c.id === activeSessionId)) {
      const open = chats.find((c) => c.id === activeSessionId);
      if (open) return [...top, open];
    }
    return top;
  })();
  const hiddenCount = Math.max(0, chats.length - visibleChats.length);

  return (
    <div className="space-y-0.5">
      <div className="group relative flex items-center">
        {!collapsed && chats.length > 0 && (
          <button
            type="button"
            onClick={() => setThreadsOpen((v) => !v)}
            aria-label={threadsOpen ? `طي محادثات ${name}` : `عرض محادثات ${name}`}
            aria-expanded={threadsOpen}
            className="instant-hover inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground/70 hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <ChevronDown className={cn('size-3 transition-transform', !threadsOpen && 'rotate-90')} />
          </button>
        )}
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
            !collapsed && (isExtra ? 'gap-2 px-2 py-1' : isCompact ? 'gap-2 px-2 py-1.5' : 'gap-2.5 px-2 py-2'),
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

        {!collapsed && (onOpenHub || onNewChatWithAgent || onOpenSplitChat || onOpenInNewWindow || onHideAgent) && (
          <div className="pointer-events-none absolute end-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 rounded-lg bg-frame-sidebar/95 p-0.5 opacity-0 shadow-2xs ring-1 ring-border/70 transition-opacity group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100">
            {onNewChatWithAgent && (
              <Tip label="محادثة جديدة" side="top">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onNewChatWithAgent();
                  }}
                  aria-label={`محادثة جديدة مع ${name}`}
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
                >
                  <MessageSquarePlus className="size-3.5" />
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
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
                >
                  <Columns2 className="size-3.5" />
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
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
                >
                  <ExternalLink className="size-3.5" />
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
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-petrol cursor-pointer"
                >
                  <SlidersHorizontal className="size-3.5" />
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
                  className="instant-hover inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <EyeOff className="size-3.5" />
                </button>
              </Tip>
            )}
          </div>
        )}
      </div>

      {!collapsed && !isExtra && threadsOpen && visibleChats.length > 0 && onOpenChat && (
        <ul className="ms-6 space-y-0.5 border-s border-border/60 ps-2.5">
          {visibleChats.map((chat) => {
            const isOpenChat = activeSessionId === chat.id;
            return (
              <li key={chat.id}>
                <button
                  type="button"
                  onClick={() => onOpenChat({ agentId: agent.id, id: chat.id })}
                  aria-current={isOpenChat ? 'page' : undefined}
                  className={cn(
                    'instant-hover flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start text-[12.5px] cursor-pointer',
                    isOpenChat
                      ? 'bg-frame-stage font-medium text-petrol ring-1 ring-petrol/25'
                      : 'text-muted-foreground hover:bg-surface-hover/70 hover:text-foreground',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate">{chat.title}</span>
                  <span className="shrink-0 font-mono text-[10.5px] tabular-nums opacity-75">
                    {shortAgo(chat.updatedAt)}
                  </span>
                </button>
              </li>
            );
          })}
          {hiddenCount > 0 && (
            <li>
              <button
                type="button"
                onClick={() => setShowAllChats(true)}
                className="instant-hover w-full rounded-lg px-2 py-1 text-start text-[11.5px] font-medium text-petrol/90 hover:bg-surface-hover/70 cursor-pointer"
              >
                عرض الكل ({chats.length})
              </button>
            </li>
          )}
          {showAllChats && chats.length > INITIAL_NESTED_CHATS && (
            <li>
              <button
                type="button"
                onClick={() => setShowAllChats(false)}
                className="instant-hover w-full rounded-lg px-2 py-1 text-start text-[11.5px] text-muted-foreground hover:bg-surface-hover/70 hover:text-foreground cursor-pointer"
              >
                عرض أقل
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  );
};
