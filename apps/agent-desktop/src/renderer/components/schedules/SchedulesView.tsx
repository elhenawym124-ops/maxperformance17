import React, { useCallback, useState } from 'react';
import { Loader2, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord, ScheduleItem } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { relativeAr } from '@/components/chat';
import AgentChatMessageBody from '@/components/chat/AgentChatMessageBody';
import { Dialog } from '@/components/shell/Dialog';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { EditScheduleDialog } from './EditScheduleDialog';
import { momentAr, taskLabel, timetableAr } from './timetable';
import { scheduleKey, useSchedules } from './useSchedules';

const EVENT_OPTIONS = [
  { id: 'shipment.delayed', label: 'تأخر شحنة عن موعدها (ساعة)', defaultThreshold: 72, sample: 'افحص الشحنات المتأخرة وافتح تذكرة شحن مع الشركة وجهّز رسالة طمأنة للعميل' },
  { id: 'inventory.low_stock', label: 'انخفاض مخزون منتج/مقاس (قطعة)', defaultThreshold: 3, sample: 'نبّهني بالأصناف القاربة على النفاد واقترح إيقاف إعلانها أو إعادة الطلب' },
  { id: 'ads.roas_drop', label: 'هبوط عائد الإعلانات ROAS عن حد', defaultThreshold: 2, sample: 'حلّل الحملة الإعلانية التي هبط أداؤها وجهّز توصية بتعديل الميزانية أو الإيقاف' },
  { id: 'competitor.price_changed', label: 'تغيّر سعر أو صفحة منافس (%)', defaultThreshold: 5, sample: 'قارن تغيّر سعر المنافس بمنتجاتنا واقترح ردًا تسعيريًا أو عرضًا بديلًا' },
  { id: 'return.high_value', label: 'مرتجع بقيمة مرتفعة (ج.م)', defaultThreshold: 1000, sample: 'راجع سبب المرتجع وتواصل مع شركة الشحن وسجّل التقرير' },
  { id: 'order.unconfirmed_timeout', label: 'طلب غير مؤكد منذ مدة (ساعة)', defaultThreshold: 24, sample: 'جهّز رسالة متابعة لطيفة لتأكيد الطلب قبل الإلغاء' },
];

const Field: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <dt className="text-[13px] text-muted-foreground">{label}</dt>
    <dd className="text-sm leading-relaxed text-foreground">{children}</dd>
  </div>
);

/** Everything that runs by itself, soonest first, with what the last run said. */
export const SchedulesView: React.FC<{ agents: AgentRecord[]; onAsk: (agent: AgentRecord, text: string) => void }> = ({ agents, onAsk }) => {
  const { schedules, problem, load, saving, startedKeys, setEnabled, run, update, remove } = useSchedules();
  const [chosenKey, setChosenKey] = useState<string | null>(null);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [confirmingKey, setConfirmingKey] = useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [mode, setMode] = useState<'DAILY' | 'EVENT'>('EVENT');
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '');
  const [eventType, setEventType] = useState(EVENT_OPTIONS[0].id);
  const [threshold, setThreshold] = useState(String(EVENT_OPTIONS[0].defaultThreshold));
  const [targetTime, setTargetTime] = useState('09:00');
  const [instruction, setInstruction] = useState(EVENT_OPTIONS[0].sample);
  const [creating, setCreating] = useState(false);
  const closeEditor = useCallback(() => setEditingKey(null), []);

  const createAutomation = async () => {
    if (!instruction.trim()) {
      toast.error('اكتب المطلوب من الوكيل تنفيذه');
      return;
    }
    setCreating(true);
    try {
      const res = await bridge().schedules.create({
        scheduleType: mode,
        agentId: agentId || null,
        eventType: mode === 'EVENT' ? eventType : undefined,
        threshold: mode === 'EVENT' && threshold.trim() ? Number(threshold) : undefined,
        targetTime: mode === 'DAILY' ? targetTime : undefined,
        instruction: instruction.trim(),
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر إنشاء الأتمتة');
        return;
      }
      toast.success(mode === 'EVENT' ? 'تم تفعيل أتمتة الحدث بنجاح' : 'تمت جدولة المهمة اليومية');
      setBuilderOpen(false);
      await load();
    } finally {
      setCreating(false);
    }
  };

  const agentOf = (item: ScheduleItem) => agents.find((agent) => agent.id === item.agentId);
  const time = (item: ScheduleItem) => (item.enabled && item.nextRunAt ? Date.parse(item.nextRunAt) : Infinity);
  const sorted = [...(schedules ?? [])].sort((a, b) => Number(b.enabled) - Number(a.enabled) || time(a) - time(b) || 0);
  const chosen = sorted.find((item) => scheduleKey(item) === chosenKey) ?? sorted[0];
  const isRunning = (item: ScheduleItem) => item.running || startedKeys.includes(scheduleKey(item));
  const chosenAgent = chosen && agentOf(chosen);
  const editing = editingKey ? sorted.find((item) => scheduleKey(item) === editingKey) ?? null : null;
  const confirming = chosen ? confirmingKey === scheduleKey(chosen) : false;
  const chosenSaving = chosen ? saving.includes(scheduleKey(chosen)) : false;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="flex-1 text-lg font-semibold text-foreground">المهام المجدولة</h1>
        <Button size="md" className="app-no-drag" onClick={() => setBuilderOpen(true)}>
          <Plus />
          أتمتة جديدة
        </Button>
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
                    onClick={() => {
                      setChosenKey(key);
                      setConfirmingKey(null);
                    }}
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
              confirming ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-foreground">حذف هذه المهمة نهائيًا؟</span>
                  <Button size="md" variant="destructive" disabled={chosenSaving} onClick={() => void remove(chosen)}>
                    حذف
                  </Button>
                  <Button size="md" variant="ghost" disabled={chosenSaving} onClick={() => setConfirmingKey(null)}>
                    إلغاء
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {chosen.source !== 'broadcast' && (
                    <Button size="md" variant="outline" disabled={!chosen.enabled || isRunning(chosen)} onClick={() => void run(chosen)}>
                      <Play />
                      تشغيل الآن
                    </Button>
                  )}
                  {(chosen.source === 'agent' || chosen.source === 'event') && (
                    <Button size="md" variant="outline" disabled={chosenSaving} onClick={() => setEditingKey(scheduleKey(chosen))}>
                      <Pencil />
                      تعديل
                    </Button>
                  )}
                  {chosen.source !== 'broadcast' && (
                    <Button size="md" variant="ghost" disabled={chosenSaving} onClick={() => setConfirmingKey(scheduleKey(chosen))}>
                      <Trash2 />
                      حذف
                    </Button>
                  )}
                  {chosenAgent && (
                    <Button size="md" variant="ghost" onClick={() => onAsk(chosenAgent, `بخصوص مهمتك المجدولة «${taskLabel(chosen.taskType)}» (${timetableAr(chosen)}): `)}>
                      تعديلها مع {agentTitle(chosenAgent).name}
                    </Button>
                  )}
                </div>
              )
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

      <Dialog open={builderOpen} onClose={() => setBuilderOpen(false)} title="إنشاء أتمتة أو مهمة مجدولة" className="max-w-lg">
        <div className="space-y-3.5 p-4">
          <div role="tablist" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'EVENT'}
              onClick={() => setMode('EVENT')}
              className={cn('rounded-md px-3 py-1 text-[13px] cursor-pointer', mode === 'EVENT' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground')}
            >
              عند وقوع حدث (Event Trigger)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'DAILY'}
              onClick={() => setMode('DAILY')}
              className={cn('rounded-md px-3 py-1 text-[13px] cursor-pointer', mode === 'DAILY' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground')}
            >
              موعد يومي ثابت
            </button>
          </div>

          {mode === 'EVENT' ? (
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[12px] font-medium text-foreground">الحدث المُشغِّل</label>
                <select
                  value={eventType}
                  onChange={(e) => {
                    const next = EVENT_OPTIONS.find((opt) => opt.id === e.target.value);
                    setEventType(e.target.value);
                    if (next) {
                      setThreshold(String(next.defaultThreshold));
                      setInstruction(next.sample);
                    }
                  }}
                  className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-sm text-foreground"
                >
                  {EVENT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[12px] font-medium text-foreground">الحد / القيمة</label>
                <input
                  type="number"
                  value={threshold}
                  onChange={(e) => setThreshold(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
                />
              </div>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">الساعة (بتوقيت القاهرة)</label>
              <input
                type="time"
                value={targetTime}
                onChange={(e) => setTargetTime(e.target.value)}
                className="h-9 w-40 rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-[12px] font-medium text-foreground">الوكيل المنفّذ</label>
            <select
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-2.5 text-sm text-foreground"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {agentTitle(a).name} — {agentTitle(a).job}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[12px] font-medium text-foreground">ماذا يفعل الوكيل؟</label>
            <textarea
              rows={3}
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              className="w-full rounded-lg border border-border/70 bg-surface p-2.5 text-sm text-foreground focus:border-petrol focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button size="md" variant="ghost" onClick={() => setBuilderOpen(false)}>
              إلغاء
            </Button>
            <Button size="md" disabled={creating} onClick={() => void createAutomation()}>
              {creating ? 'جارٍ الحفظ…' : 'حفظ وتفعيل'}
            </Button>
          </div>
        </div>
      </Dialog>

      <EditScheduleDialog
        item={editing}
        onClose={closeEditor}
        onSave={(changes) => (editing ? update(editing, changes) : Promise.resolve(false))}
      />
    </div>
  );
};
