import React, { useEffect, useRef } from 'react';
import { Loader2, Plus, X } from 'lucide-react';
import type { AgentRecord } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import type { ChatTab } from '@/hooks/useTabs';
import { isTab } from '@/hooks/useTabs';

export interface ChatTabsProps {
  tabs: ChatTab[];
  agents: AgentRecord[];
  /** The conversation on screen, if one is. */
  current: ChatTab | null;
  runningIds: string[];
  unreadIds: string[];
  onOpen: (tab: ChatTab) => void;
  onClose: (tab: ChatTab) => void;
  onNew: () => void;
}

/** The open conversations, one click apart. Middle click closes one, as in a browser. */
export const ChatTabs: React.FC<ChatTabsProps> = ({ tabs, agents, current, runningIds, unreadIds, onOpen, onClose, onNew }) => {
  const stripRef = useRef<HTMLDivElement>(null);
  const currentKey = current && `${current.agentId}:${current.id}`;
  useEffect(() => {
    stripRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [currentKey, tabs.length]);

  return (
    <div className="flex min-w-0 flex-1 items-end ps-2">
      <div ref={stripRef} role="tablist" aria-label="المحادثات المفتوحة" className="flex min-w-0 items-end overflow-x-auto [scrollbar-width:none]">
        {tabs.map((tab) => {
          const agent = agents.find((item) => item.id === tab.agentId);
          if (!agent) return null;
          const active = isTab(tab, current?.agentId, current?.id);
          const busy = runningIds.includes(tab.agentId);
          const unread = !active && unreadIds.includes(tab.agentId);
          return (
            <div
              key={`${tab.agentId}:${tab.id}`}
              className={cn(
                'app-no-drag group relative flex h-9 max-w-52 min-w-32 shrink items-center rounded-t-lg border border-b-0 transition-colors',
                active ? 'border-border bg-surface' : 'border-transparent hover:bg-surface-hover',
              )}
              onAuxClick={(event) => event.button === 1 && onClose(tab)}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                title={`${agentTitle(agent).name}: ${tab.title}`}
                onClick={() => onOpen(tab)}
                className="flex h-full min-w-0 flex-1 items-center gap-2 ps-2.5 text-start text-[13px] cursor-pointer"
              >
                <AgentFace agent={agent} size={18} mood={busy ? 'busy' : 'ready'} />
                <span className={cn('min-w-0 flex-1 truncate', active ? 'font-medium text-foreground' : 'text-muted-foreground group-hover:text-foreground')}>
                  {tab.title}
                </span>
                {busy && !active && <Loader2 className="size-3 shrink-0 animate-spin text-petrol" />}
                {unread && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-petrol" />}
              </button>
              <button
                type="button"
                aria-label={`إغلاق «${tab.title}»`}
                onClick={() => onClose(tab)}
                className={cn(
                  'me-1 inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground',
                  !active && 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100',
                )}
              >
                <X className="size-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onNew}
        aria-label="محادثة جديدة"
        title="محادثة جديدة (Ctrl N)"
        className="app-no-drag mb-1 ms-1 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
};
