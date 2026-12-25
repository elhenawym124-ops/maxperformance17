import React, { useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { relativeAr } from '@/components/chat';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import { momentAr, taskLabel, timetableAr } from './timetable';
import { scheduleKey, useSchedules } from './useSchedules';

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="text-sm leading-relaxed text-foreground">{children}</dd>
  </div>
);

/** Everything that runs by itself, soonest first, with what the last run said. */
export const SchedulesView: React.FC<{ agents: AgentRecord[]; onAsk: (agent: AgentRecord, text: string) => void }> = ({ agents, onAsk }) => {
  const { schedules, problem, load, saving, startedKeys, setEnabled, run } = useSchedules();
  const [chosenKey, setChosenKey] = useState<string | null>(null);

  const agentOf = (item: ScheduleItem) => agents.find((agent) => agent.id === item.agentId);
  const time = (item: ScheduleItem) => (item.enabled && item.nextRunAt ? Date.parse(item.nextRunAt) : Infinity);
  const sorted = [...(schedules ?? [])].sort((a, b) => Number(b.enabled) - Number(a.enabled) || time(a) - time(b) || 0);
  const chosen = sorted.find((item) => scheduleKey(item) === chosenKey) ?? sorted[0];
  const isRunning = (item: ScheduleItem) => item.running || startedKeys.includes(scheduleKey(item));
  const chosenAgent = chosen && agentOf(chosen);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="text-lg font-semibold text-foreground">المهام المجدولة</h1>
      </PageHeader>

      {!chosen ? (
        <div role="status" className="space-y-4 px-5 pt-10 text-[15px] text-muted-foreground">
          <p>{problem ?? (schedules ? 'لا توجد مهام مجدولة. اطلب من مدير النمو أو خبير الإعلانات أن يكرر عملًا في موعد ثابت.' : 'جارٍ التحميل…')}</p>
          {problem && (
            <Button size="md" onClick={() => void load()}>
              إعادة المحاولة
            </Button>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <ul className="min-h-0 min-w-0 flex-1 overflow-y-auto pb-6">
            {sorted.map((item) => {
              const key = scheduleKey(item);
              const agent = agentOf(item);
              return (
                <li
                  key={key}
                  className={cn(
                    'flex items-center gap-4 border-b border-border/60 pe-5 transition-colors',
                    item === chosen ? 'bg-petrol-tint' : 'hover:bg-surface-hover/60',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setChosenKey(key)}
                    aria-current={item === chosen ? 'true' : undefined}
                    className="flex min-w-0 flex-1 items-start gap-3 py-3 ps-5 text-start cursor-pointer"
                  >
                    {agent && <AgentFace agent={agent} size={32} className="mt-0.5" />}
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-sm font-medium', item.enabled ? 'text-foreground' : 'text-muted-foreground')}>
                        {taskLabel(item.taskType)}
                        {agent && <span className="font-normal text-muted-foreground">، {agentTitle(agent).name}</span>}
                      </span>
                      <span className="block truncate text-[13px] text-muted-foreground">
                        {item.lastFailed && <span className="font-medium text-destructive">فشل آخر تشغيل. </span>}
                        {timetableAr(item)}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 pt-0.5 text-[13px] text-muted-foreground">
                      {isRunning(item) ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin text-petrol" />
                          يعمل الآن
                        </>
                      ) : !item.enabled ? (
                        'متوقفة'
                      ) : (
                        item.nextRunAt && relativeAr(item.nextRunAt)
                      )}
                    </span>
                  </button>
                  <Switch
                    ariaLabel={`${item.enabled ? 'إيقاف' : 'تشغيل'} ${taskLabel(item.taskType)}`}
                    checked={item.enabled}
                    disabled={saving.includes(key)}
                    onCheckedChange={(enabled) => void setEnabled(item, enabled)}
                  />
                </li>
              );
            })}
          </ul>

          <aside
            aria-label="تفاصيل المهمة"
            className="w-[380px] shrink-0 space-y-4 overflow-y-auto border-s border-border/70 p-4 pb-8 max-[1180px]:w-[340px]"
          >
            <h2 className="text-[15px] font-semibold text-foreground">{taskLabel(chosen.taskType)}</h2>
            <dl className="space-y-3">
              {chosen.instruction && (
                <Field label={chosen.source === 'broadcast' ? 'الرسالة' : 'المطلوب'}>
                  <span className="whitespace-pre-wrap break-words">{chosen.instruction}</span>
                </Field>
              )}
              <Field label="الموعد">
                {timetableAr(chosen)}
                {(chosen.targetTime || chosen.scheduleType === 'CRON') && ' بتوقيت القاهرة'}
              </Field>
              {chosen.maxRecipients && <Field label="المستلمون">بحد أقصى {chosen.maxRecipients.toLocaleString('en-US')} في كل مرة</Field>}
              {chosen.nextRunAt && <Field label="المرة القادمة">{momentAr(chosen.nextRunAt)}</Field>}
              {chosen.lastRunAt && (
                <Field label="آخر مرة">
                  {momentAr(chosen.lastRunAt)}
                  {chosen.lastFailed && <span className="text-destructive">، ولم تكتمل</span>}
                </Field>
              )}
            </dl>
            {(chosen.source !== 'broadcast' || chosenAgent) && (
              <div className="flex flex-wrap gap-2">
                {chosen.source !== 'broadcast' && (
                  <Button size="md" variant="outline" disabled={!chosen.enabled || isRunning(chosen)} onClick={() => void run(chosen)}>
                    <Play />
                    تشغيل الآن
                  </Button>
                )}
                {chosenAgent && (
                  <Button size="md" variant="ghost" onClick={() => onAsk(chosenAgent, `بخصوص مهمتك المجدولة «${taskLabel(chosen.taskType)}» (${timetableAr(chosen)}): `)}>
                    تعديلها مع {agentTitle(chosenAgent).name}
                  </Button>
                )}
              </div>
            )}
            {chosen.lastResult && !chosen.lastFailed && (
              <section aria-label="نتيجة آخر مرة" className="border-t border-border/70 pt-4">
                <h3 className="mb-2 text-[13px] font-medium text-muted-foreground">نتيجة آخر مرة</h3>
                <div className="break-words text-sm leading-relaxed text-foreground">
                  <AgentChatMessageBody text={chosen.lastResult} />
                </div>
              </section>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
