import React, { useEffect, useState } from 'react';
import { CheckCircle2, Pause, Play, Plus, Target, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';
import {
  buildGoalTurnPrompt,
  createPersistentGoal,
  deletePersistentGoal,
  GOAL_BLUEPRINTS,
  loadPersistentGoals,
  recordGoalAttempt,
  updateGoalStatus,
  type GoalBlueprint,
  type PersistentGoal,
  type PersistentGoalCadence,
} from '@/lib/goalsStore';

const CADENCE_LABELS: Record<PersistentGoalCadence, string> = {
  daily: 'يوميًا',
  '6h': 'كل 6 ساعات',
  weekly: 'أسبوعيًا',
};

export interface PersistentGoalsCardProps {
  scope: string;
  agents: AgentRecord[];
  onRunGoal: (agentId: string, prompt: string) => void;
  compact?: boolean;
}

export const PersistentGoalsCard: React.FC<PersistentGoalsCardProps> = ({
  scope,
  agents,
  onRunGoal,
  compact = false,
}) => {
  const [goals, setGoals] = useState<PersistentGoal[]>(() => loadPersistentGoals(scope));
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [condition, setCondition] = useState('');
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '');
  const [cadence, setCadence] = useState<PersistentGoalCadence>('daily');
  const [maxAttempts, setMaxAttempts] = useState(10);

  useEffect(() => {
    setGoals(loadPersistentGoals(scope));
  }, [scope]);

  useEffect(() => {
    if (!agentId && agents[0]?.id) setAgentId(agents[0].id);
  }, [agentId, agents]);

  const applyBlueprint = (bp: GoalBlueprint) => {
    setTitle(bp.title);
    setCondition(bp.targetCondition);
    setCadence(bp.cadence);
    setMaxAttempts(bp.maxAttempts);
    const matched = agents.find((a) => bp.preferredRoles.includes((a.role || '').toUpperCase())) ?? agents[0];
    if (matched) setAgentId(matched.id);
    setAdding(true);
  };

  const handleCreate = () => {
    if (!title.trim() || !condition.trim()) {
      toast.error('اكتب عنوان الهدف وشرط التوقف بوضوح');
      return;
    }
    const targetAgent = agentId || agents[0]?.id || '';
    if (!targetAgent) {
      toast.error('اختر الوكيل المسؤول عن متابعة الهدف');
      return;
    }
    const next = createPersistentGoal(scope, {
      title,
      targetCondition: condition,
      agentId: targetAgent,
      cadence,
      maxAttempts,
    });
    setGoals(next);
    setTitle('');
    setCondition('');
    setAdding(false);
    toast.success('تم إنشاء الهدف المستمر بنجاح');
  };

  const handleRun = (goal: PersistentGoal) => {
    const res = recordGoalAttempt(scope, goal.id);
    setGoals(res.goals);
    if (res.goal) {
      onRunGoal(res.goal.agentId, buildGoalTurnPrompt(res.goal));
    }
  };

  const visibleGoals = compact ? goals.slice(0, 4) : goals;

  return (
    <section
      aria-label="الأهداف المستمرة"
      data-testid="persistent-goals-card"
      className="rounded-xl border border-border/75 bg-card p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="size-4 text-petrol" />
          <h2 className="text-[14px] font-semibold text-foreground">الأهداف المستمرة (Persistent Goals)</h2>
          {goals.length > 0 && (
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
              {goals.filter((g) => g.status === 'active').length} نشط
            </span>
          )}
        </div>
        <Button size="sm" variant="outline" onClick={() => setAdding((v) => !v)} data-testid="new-goal-toggle">
          {adding ? <X className="size-3.5" /> : <Plus className="size-3.5" />}
          {adding ? 'إغلاق' : 'هدف جديد'}
        </Button>
      </div>

      {!adding && goals.length === 0 && (
        <div className="space-y-2">
          <p className="text-[12.5px] text-muted-foreground">
            حدد هدفًا بشرط تحقق وسقف جولات بدل روتين مفتوح للأبد — ابدأ من قالب جاهز أو اكتب هدفك:
          </p>
          <div className="flex flex-wrap gap-1.5">
            {GOAL_BLUEPRINTS.map((bp) => (
              <button
                key={bp.id}
                type="button"
                onClick={() => applyBlueprint(bp)}
                className="rounded-lg border border-border/70 bg-surface-subtle/60 px-2.5 py-1.5 text-start text-[12px] text-foreground transition-colors hover:border-petrol/50 hover:bg-petrol-tint/40 cursor-pointer"
              >
                + {bp.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {adding && (
        <div className="space-y-2.5 rounded-lg border border-border/70 bg-surface-subtle/40 p-3" data-testid="new-goal-form">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان الهدف (مثال: خفض الشحنات المتأخرة تحت 3%)"
            aria-label="عنوان الهدف"
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
          />
          <input
            type="text"
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
            placeholder="شرط التحقق والتوقف (مثال: نزول المتأخر لأقل من 3% من الشحنات المفتوحة)"
            aria-label="شرط التوقف"
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground outline-none focus:border-petrol"
          />
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              aria-label="الوكيل المسؤول"
              value={agentId}
              onChange={(e) => setAgentId(e.target.value)}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-foreground outline-none"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {agentTitle(a).name}
                </option>
              ))}
            </select>
            <select
              aria-label="وتيرة المتابعة"
              value={cadence}
              onChange={(e) => setCadence(e.target.value as PersistentGoalCadence)}
              className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[13px] text-foreground outline-none"
            >
              <option value="daily">يوميًا</option>
              <option value="6h">كل 6 ساعات</option>
              <option value="weekly">أسبوعيًا</option>
            </select>
            <input
              type="number"
              min={1}
              max={60}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(Number(e.target.value) || 1)}
              aria-label="الحد الأقصى للجولات"
              className="h-9 rounded-lg border border-border bg-surface px-3 font-mono text-sm tabular-nums text-foreground outline-none focus:border-petrol"
            />
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
              إلغاء
            </Button>
            <Button size="sm" onClick={handleCreate} data-testid="save-goal-btn">
              حفظ الهدف المستمر
            </Button>
          </div>
        </div>
      )}

      {visibleGoals.length > 0 && (
        <ul className="space-y-2">
          {visibleGoals.map((goal) => {
            const pct = Math.min(100, Math.round((goal.attemptsDone / Math.max(1, goal.maxAttempts)) * 100));
            const agent = agents.find((a) => a.id === goal.agentId);
            const finished = goal.status === 'achieved' || goal.status === 'capped';
            return (
              <li
                key={goal.id}
                className="rounded-lg border border-border/60 bg-surface-subtle/30 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-foreground">{goal.title}</span>
                      <span
                        className={cn(
                          'shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium',
                          goal.status === 'achieved'
                            ? 'bg-petrol-tint text-petrol'
                            : goal.status === 'paused' || goal.status === 'capped'
                              ? 'bg-persimmon-tint text-persimmon-ink'
                              : 'bg-surface text-muted-foreground',
                        )}
                      >
                        {goal.status === 'achieved'
                          ? 'تحقق ✓'
                          : goal.status === 'paused'
                            ? 'متوقف مؤقتًا'
                            : goal.status === 'capped'
                              ? 'بلغ السقف'
                              : CADENCE_LABELS[goal.cadence]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                      الشرط: {goal.targetCondition}
                      {agent ? ` · ${agentTitle(agent).name}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!finished && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRun(goal)}
                        data-testid={`run-goal-${goal.id}`}
                        className="h-7 px-2 text-[11.5px]"
                      >
                        <Play className="size-3" />
                        متابعة الآن
                      </Button>
                    )}
                    {goal.status !== 'achieved' && (
                      <button
                        type="button"
                        onClick={() => setGoals(updateGoalStatus(scope, goal.id, 'achieved'))}
                        aria-label="تحديد كهدف متحقق"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-petrol-tint hover:text-petrol cursor-pointer"
                      >
                        <CheckCircle2 className="size-3.5" />
                      </button>
                    )}
                    {goal.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => setGoals(updateGoalStatus(scope, goal.id, 'paused'))}
                        aria-label="إيقاف مؤقت للهدف"
                        className="rounded-md p-1.5 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                      >
                        <Pause className="size-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setGoals(deletePersistentGoal(scope, goal.id))}
                      aria-label="حذف الهدف"
                      className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-subtle">
                    <div
                      className={cn('h-full rounded-full transition-all', goal.status === 'achieved' ? 'bg-petrol' : 'bg-petrol/80')}
                      style={{ width: `${goal.status === 'achieved' ? 100 : pct}%` }}
                    />
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                    {goal.attemptsDone}/{goal.maxAttempts} جولة
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
