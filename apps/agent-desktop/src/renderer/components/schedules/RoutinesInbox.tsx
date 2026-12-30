import React, { useMemo, useState } from 'react';
import { CheckCheck, MessageSquareReply } from 'lucide-react';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { relativeAr } from '@/components/chat';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import { momentAr, taskLabel } from './timetable';
import { scheduleKey } from './useSchedules';

const SEEN_KEY = (scope: string) => `agent-studio:routines-seen:${scope}`;

export function readRoutinesSeenMap(scope: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY(scope));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function markRoutineSeen(scope: string, key: string, lastRunAt: string): void {
  try {
    const map = readRoutinesSeenMap(scope);
    map[key] = lastRunAt;
    localStorage.setItem(SEEN_KEY(scope), JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function countUnreadRoutines(schedules: ScheduleItem[] | null | undefined, scope: string): number {
  if (!schedules?.length) return 0;
  const seen = readRoutinesSeenMap(scope);
  return schedules.filter((item) => Boolean(item.lastRunAt && item.lastResult && seen[scheduleKey(item)] !== item.lastRunAt)).length;
}

export interface RoutinesInboxProps {
  scope: string;
  schedules: ScheduleItem[];
  agents: AgentRecord[];
  onReplyInChat: (agent: AgentRecord, seedText: string) => void;
  onSeenChange?: () => void;
}

/** Inbox of completed scheduled routine results: unread badges + one-click reply to continue inside a full agent chat. */
export const RoutinesInbox: React.FC<RoutinesInboxProps> = ({ scope, schedules, agents, onReplyInChat, onSeenChange }) => {
  const [seenMap, setSeenMap] = useState<Record<string, string>>(() => readRoutinesSeenMap(scope));
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const completed = useMemo(
    () =>
      schedules
        .filter((item) => Boolean(item.lastRunAt && item.lastResult))
        .sort((a, b) => Date.parse(b.lastRunAt || '') - Date.parse(a.lastRunAt || '')),
    [schedules],
  );

  const chosen = completed.find((item) => scheduleKey(item) === selectedKey) ?? completed[0] ?? null;
  const agentOf = (item: ScheduleItem) => agents.find((a) => a.id === item.agentId) ?? agents[0] ?? null;

  const openItem = (item: ScheduleItem) => {
    const key = scheduleKey(item);
    setSelectedKey(key);
    if (item.lastRunAt && seenMap[key] !== item.lastRunAt) {
      markRoutineSeen(scope, key, item.lastRunAt);
      setSeenMap((prev) => ({ ...prev, [key]: item.lastRunAt! }));
      onSeenChange?.();
    }
  };

  const markAllRead = () => {
    const next = { ...seenMap };
    for (const item of completed) {
      if (item.lastRunAt) {
        const key = scheduleKey(item);
        next[key] = item.lastRunAt;
        markRoutineSeen(scope, key, item.lastRunAt);
      }
    }
    setSeenMap(next);
    onSeenChange?.();
  };

  if (completed.length === 0) {
    return (
      <div role="status" className="px-6 pt-12 text-[15px] text-muted-foreground">
        لا توجد نتائج لمهام مجدولة بعد. عند اكتمال أي مهمة مجدولة ستصل نتيجتها هنا ويمكنك الرد عليها مباشرة.
      </div>
    );
  }

  const chosenAgent = chosen ? agentOf(chosen) : null;

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 w-[340px] shrink-0 flex-col border-e border-border/70 max-[1180px]:w-[280px]">
        <div className="flex items-center justify-between border-b border-border/60 px-4 py-2 text-[12px] text-muted-foreground">
          <span>{completed.length} نتيجة</span>
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <CheckCheck className="size-3.5" />
            تحديد الكل كمقروء
          </button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto pb-6">
          {completed.map((item) => {
            const key = scheduleKey(item);
            const agent = agentOf(item);
            const unread = Boolean(item.lastRunAt && seenMap[key] !== item.lastRunAt);
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => openItem(item)}
                  aria-current={item === chosen ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-start gap-3 border-b border-border/60 px-4 py-3 text-start transition-colors cursor-pointer',
                    item === chosen ? 'bg-petrol-tint' : 'hover:bg-surface-hover/60',
                  )}
                >
                  {agent && <AgentFace agent={agent} size={30} className="mt-0.5" />}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      {unread && <span className="size-2 shrink-0 rounded-full bg-petrol" aria-label="غير مقروء" />}
                      <span className={cn('min-w-0 flex-1 truncate text-sm text-foreground', unread ? 'font-semibold' : 'font-medium')}>
                        {taskLabel(item.taskType)}
                      </span>
                    </span>
                    <span className="block truncate text-[12px] text-muted-foreground">
                      {item.lastResult?.split('\n').find((l) => l.trim()) ?? ''}
                    </span>
                    {item.lastRunAt && (
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">{relativeAr(item.lastRunAt)}</span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {chosen && (
        <article aria-label={`نتيجة ${taskLabel(chosen.taskType)}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-semibold text-foreground">{taskLabel(chosen.taskType)}</h2>
              <p className="text-[12px] text-muted-foreground">
                {chosenAgent ? `${agentTitle(chosenAgent).name} · ` : ''}
                {chosen.lastRunAt ? momentAr(chosen.lastRunAt) : ''}
              </p>
            </div>
            {chosenAgent && (
              <Button
                size="sm"
                onClick={() => {
                  const excerpt = (chosen.lastResult ?? '').slice(0, 500);
                  onReplyInChat(
                    chosenAgent,
                    `بخصوص نتيجة المهمة المجدولة «${taskLabel(chosen.taskType)}»:\n> ${excerpt.replace(/\n/g, '\n> ')}\n\n`,
                  );
                }}
              >
                <MessageSquareReply className="size-3.5" />
                رد ومتابعة في المحادثة
              </Button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-[740px] break-words text-[15px] leading-[1.75] text-foreground">
              <AgentChatMessageBody text={chosen.lastResult || ''} />
            </div>
          </div>
        </article>
      )}
    </div>
  );
};
