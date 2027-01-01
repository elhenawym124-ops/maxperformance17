import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Archive, CheckCheck, History, MessageSquareReply, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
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
const ARCHIVED_KEY = (scope: string) => `agent-studio:routines-archived:${scope}`;
const PREV_RESULT_KEY = (scope: string) => `agent-studio:routines-prev-result:${scope}`;

function readJsonMap(storageKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeJsonMap(storageKey: string, map: Record<string, string>): void {
  try {
    localStorage.setItem(storageKey, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

export function readRoutinesSeenMap(scope: string): Record<string, string> {
  return readJsonMap(SEEN_KEY(scope));
}

export function markRoutineSeen(scope: string, key: string, lastRunAt: string): void {
  const map = readRoutinesSeenMap(scope);
  map[key] = lastRunAt;
  writeJsonMap(SEEN_KEY(scope), map);
}

export function readArchivedRoutinesMap(scope: string): Record<string, string> {
  return readJsonMap(ARCHIVED_KEY(scope));
}

export function countUnreadRoutines(schedules: ScheduleItem[] | null | undefined, scope: string): number {
  if (!schedules?.length) return 0;
  const seen = readRoutinesSeenMap(scope);
  const archived = readArchivedRoutinesMap(scope);
  return schedules.filter((item) => {
    const key = scheduleKey(item);
    const hasPayload = Boolean(item.lastRunAt && (item.lastResult || item.lastFailed));
    if (!hasPayload) return false;
    if (archived[key] === item.lastRunAt) return false;
    return seen[key] !== item.lastRunAt;
  }).length;
}

/** Return lines present in `current` that were not in `previous` (Hermes folded-diff pattern). */
export function computeRoutineResultDiff(previous: string | undefined, current: string | undefined): string[] {
  if (!previous || !current || previous.trim() === current.trim()) return [];
  const prevSet = new Set(
    previous
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length >= 6),
  );
  return current
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && !prevSet.has(l))
    .slice(0, 6);
}

export interface RoutinesInboxProps {
  scope: string;
  schedules: ScheduleItem[];
  agents: AgentRecord[];
  onReplyInChat: (agent: AgentRecord, seedText: string) => void;
  onSeenChange?: () => void;
}

/**
 * Routines Inbox v2 (Hermes `070e44c1`..`a4567f4e`):
 * - All / Unread filter pill + Mark all read
 * - Archive any result with 1-click Undo
 * - Explicit Failed badge for errored routine runs
 * - Folded diff block highlighting what changed since the previous seen run
 */
export const RoutinesInbox: React.FC<RoutinesInboxProps> = ({ scope, schedules, agents, onReplyInChat, onSeenChange }) => {
  const [seenMap, setSeenMap] = useState<Record<string, string>>(() => readRoutinesSeenMap(scope));
  const [archivedMap, setArchivedMap] = useState<Record<string, string>>(() => readArchivedRoutinesMap(scope));
  const [prevResults, setPrevResults] = useState<Record<string, string>>(() => readJsonMap(PREV_RESULT_KEY(scope)));
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [diffOpen, setDiffOpen] = useState(false);

  useEffect(() => {
    setSeenMap(readRoutinesSeenMap(scope));
    setArchivedMap(readArchivedRoutinesMap(scope));
    setPrevResults(readJsonMap(PREV_RESULT_KEY(scope)));
  }, [scope]);

  const completed = useMemo(
    () =>
      schedules
        .filter((item) => {
          const key = scheduleKey(item);
          const hasPayload = Boolean(item.lastRunAt && (item.lastResult || item.lastFailed));
          return hasPayload && archivedMap[key] !== item.lastRunAt;
        })
        .sort((a, b) => Date.parse(b.lastRunAt || '') - Date.parse(a.lastRunAt || '')),
    [schedules, archivedMap],
  );

  const visibleItems = useMemo(() => {
    if (filterMode === 'all') return completed;
    return completed.filter((item) => Boolean(item.lastRunAt && seenMap[scheduleKey(item)] !== item.lastRunAt));
  }, [completed, filterMode, seenMap]);

  const unreadCount = useMemo(
    () => completed.filter((item) => Boolean(item.lastRunAt && seenMap[scheduleKey(item)] !== item.lastRunAt)).length,
    [completed, seenMap],
  );

  const chosen = visibleItems.find((item) => scheduleKey(item) === selectedKey) ?? visibleItems[0] ?? null;
  const agentOf = (item: ScheduleItem) => agents.find((a) => a.id === item.agentId) ?? agents[0] ?? null;

  const openItem = (item: ScheduleItem) => {
    const key = scheduleKey(item);
    setSelectedKey(key);
    setDiffOpen(false);
    if (item.lastRunAt && seenMap[key] !== item.lastRunAt) {
      markRoutineSeen(scope, key, item.lastRunAt);
      setSeenMap((prev) => ({ ...prev, [key]: item.lastRunAt! }));
      if (item.lastResult) {
        const nextPrev = { ...prevResults };
        if (!nextPrev[key]) {
          nextPrev[key] = item.lastResult.slice(0, 4000);
          writeJsonMap(PREV_RESULT_KEY(scope), nextPrev);
          setPrevResults(nextPrev);
        }
      }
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

  const archiveItem = (item: ScheduleItem) => {
    if (!item.lastRunAt) return;
    const key = scheduleKey(item);
    const runAt = item.lastRunAt;
    const next = { ...archivedMap, [key]: runAt };
    setArchivedMap(next);
    writeJsonMap(ARCHIVED_KEY(scope), next);
    onSeenChange?.();
    toast(`تمت أرشفة نتيجة «${taskLabel(item.taskType)}»`, {
      action: {
        label: 'تراجع',
        onClick: () => {
          const restored = { ...readArchivedRoutinesMap(scope) };
          delete restored[key];
          writeJsonMap(ARCHIVED_KEY(scope), restored);
          setArchivedMap(restored);
          onSeenChange?.();
        },
      },
    });
  };

  const restoreArchived = () => {
    writeJsonMap(ARCHIVED_KEY(scope), {});
    setArchivedMap({});
    onSeenChange?.();
  };

  const archivedCount = Object.keys(archivedMap).length;

  if (completed.length === 0) {
    return (
      <div role="status" className="space-y-3 px-6 pt-12 text-[15px] text-muted-foreground">
        <p>لا توجد نتائج لمهام مجدولة بعد. عند اكتمال أي مهمة مجدولة ستصل نتيجتها هنا ويمكنك الرد عليها مباشرة.</p>
        {archivedCount > 0 && (
          <Button size="sm" variant="outline" onClick={restoreArchived}>
            <RotateCcw className="size-3.5" />
            استرجاع المؤرشف ({archivedCount})
          </Button>
        )}
      </div>
    );
  }

  const chosenAgent = chosen ? agentOf(chosen) : null;
  const chosenKey = chosen ? scheduleKey(chosen) : '';
  const diffLines = chosen ? computeRoutineResultDiff(prevResults[chosenKey], chosen.lastResult ?? undefined) : [];

  return (
    <div className="flex min-h-0 flex-1">
      <div className="flex min-h-0 w-[350px] shrink-0 flex-col border-e border-border/70 max-[1180px]:w-[290px]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-3 py-2 text-[12px] text-muted-foreground">
          <div role="group" aria-label="تصفية النتائج" className="inline-flex rounded-md border border-border/70 bg-frame-stage p-0.5">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              aria-pressed={filterMode === 'all'}
              data-testid="inbox-filter-all"
              className={cn(
                'rounded px-2 py-0.5 text-[11.5px] transition-colors cursor-pointer',
                filterMode === 'all' ? 'bg-petrol-tint font-medium text-petrol' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              الكل ({completed.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('unread')}
              aria-pressed={filterMode === 'unread'}
              data-testid="inbox-filter-unread"
              className={cn(
                'rounded px-2 py-0.5 text-[11.5px] transition-colors cursor-pointer',
                filterMode === 'unread' ? 'bg-petrol-tint font-medium text-petrol' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              غير المقروء ({unreadCount})
            </button>
          </div>
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
          >
            <CheckCheck className="size-3.5" />
            تحديد الكل كمقروء
          </button>
        </div>

        {visibleItems.length === 0 ? (
          <div role="status" className="px-4 py-8 text-center text-[13px] text-muted-foreground">
            لا توجد نتائج غير مقروءة حاليًا.
          </div>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto pb-6">
            {visibleItems.map((item) => {
              const key = scheduleKey(item);
              const agent = agentOf(item);
              const unread = Boolean(item.lastRunAt && seenMap[key] !== item.lastRunAt);
              return (
                <li key={key} className="group relative border-b border-border/60">
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    aria-current={item === chosen ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-start gap-3 px-4 py-3 pe-10 text-start transition-colors cursor-pointer',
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
                        {item.lastFailed && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                            <AlertTriangle className="size-2.5" />
                            فشل
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[12px] text-muted-foreground">
                        {item.lastResult?.split('\n').find((l) => l.trim()) ?? (item.lastFailed ? 'تعذر إكمال التشغيل الأخير' : '')}
                      </span>
                      {item.lastRunAt && (
                        <span className="mt-0.5 block text-[11px] text-muted-foreground">{relativeAr(item.lastRunAt)}</span>
                      )}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => archiveItem(item)}
                    aria-label={`أرشفة ${taskLabel(item.taskType)}`}
                    data-testid={`inbox-archive-${key}`}
                    className="absolute end-2 top-3 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-60 transition-opacity hover:bg-surface-hover hover:text-foreground group-hover:opacity-100 cursor-pointer"
                  >
                    <Archive className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {chosen && (
        <article aria-label={`نتيجة ${taskLabel(chosen.taskType)}`} className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-semibold text-foreground">{taskLabel(chosen.taskType)}</h2>
                {chosen.lastFailed && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
                    <AlertTriangle className="size-3" />
                    فشل آخر تشغيل
                  </span>
                )}
              </div>
              <p className="text-[12px] text-muted-foreground">
                {chosenAgent ? `${agentTitle(chosenAgent).name} · ` : ''}
                {chosen.lastRunAt ? momentAr(chosen.lastRunAt) : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => archiveItem(chosen)}>
                <Archive className="size-3.5" />
                أرشفة
              </Button>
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
          </div>

          {diffLines.length > 0 && (
            <div className="border-b border-border/60 bg-petrol-tint/25 px-5 py-2">
              <button
                type="button"
                onClick={() => setDiffOpen((v) => !v)}
                aria-expanded={diffOpen}
                className="inline-flex items-center gap-1.5 text-[12px] font-medium text-petrol cursor-pointer"
              >
                <History className="size-3.5" />
                <span>الجديد مقارنة بالمرة السابقة ({diffLines.length} نقطة)</span>
              </button>
              {diffOpen && (
                <ul className="mt-1.5 space-y-1 text-[12.5px] text-foreground">
                  {diffLines.map((line, idx) => (
                    <li key={idx} className="truncate">
                      • {line}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <div className="mx-auto max-w-[740px] break-words text-[15px] leading-[1.75] text-foreground">
              <AgentChatMessageBody text={chosen.lastResult || 'لم يُرجع التشغيل الأخير نصًا — راجع سجل النشاط.'} />
            </div>
          </div>
        </article>
      )}
    </div>
  );
};
