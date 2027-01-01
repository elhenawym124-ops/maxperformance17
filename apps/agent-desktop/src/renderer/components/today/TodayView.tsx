import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Clock, HelpCircle, Send, Sparkles, Users } from 'lucide-react';
import type { AgentConflictItem, AgentRecord, KnowledgeQuestionItem, LearnedRuleItem, RecentChat, ScheduleItem } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { groupCases, toCases } from '@/components/approvals/cases';
import type { ApprovalCase } from '@/components/approvals/cases';
import type { DecisionSection } from '@/components/approvals/ApprovalsCenter';
import { plainLine, relativeAr, shortAgo } from '@/components/chat';
import { isToday, taskLabel, timetableAr } from '@/components/schedules/timetable';
import { scheduleKey } from '@/components/schedules/useSchedules';
import { moodOf } from '@/components/shell/AgentRow';
import { Button } from '@/components/ui/button';
import type { Run } from '@/hooks/useRuns';
import { getAgentChannelLabel } from '@/lib/agentLabels';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { AskBox } from './AskBox';
import { ExecutivePlaybooks } from './ExecutivePlaybooks';
import { OnboardingCheckInCard } from './OnboardingCheckInCard';
import { PersistentGoalsCard } from './PersistentGoalsCard';

export interface TodayViewProps {
  agents: AgentRecord[];
  /** The agent the user was last with. */
  agentId: string;
  /** The conversations to carry on with. */
  recent: RecentChat[];
  waiting: ApprovalCase[];
  questions?: KnowledgeQuestionItem[];
  pendingLearned?: LearnedRuleItem[];
  conflicts?: AgentConflictItem[];
  onAnswerQuestion?: (item: KnowledgeQuestionItem, answer: string) => Promise<boolean>;
  onOpenDecisionSection?: (section: DecisionSection) => void;
  running: Run[];
  finished: Run[];
  onReview: (label: string) => void;
  onOpenAgent: (agentId: string) => void;
  onOpenChat: (chat: { agentId: string; id: string }) => void;
  onAsk: (agentId: string, text: string) => void;
  onOpenSchedules: () => void;
  onOpenTeam?: () => void;
  onOpenVault?: () => void;
  scope?: string;
}

const DATE = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const FAILED = ['failed', 'blocked'];

const Section: React.FC<{ title: string; onAll?: () => void; children: React.ReactNode }> = ({ title, onAll, children }) => (
  <section aria-label={title} className="pt-7">
    <div className="mb-1 flex items-baseline">
      <h2 className="flex-1 text-[13px] font-medium text-muted-foreground">{title}</h2>
      {onAll && (
        <button type="button" onClick={onAll} className="text-[13px] text-petrol cursor-pointer hover:text-petrol-hover">
          عرض الكل
        </button>
      )}
    </div>
    <ul className="divide-y divide-border/60">{children}</ul>
  </section>
);

const Item: React.FC<{ mark: React.ReactNode; title: string; note?: string; children?: React.ReactNode }> = ({ mark, title, note, children }) => (
  <li className="flex items-center gap-3 py-3">
    <span className="flex w-7 shrink-0 justify-center">{mark}</span>
    <div className="min-w-0 flex-1">
      <p className="truncate text-[15px] text-foreground">{title}</p>
      {note && <p className="truncate text-[13px] text-muted-foreground">{note}</p>}
    </div>
    {children}
  </li>
);

const Dot: React.FC<{ className: string }> = ({ className }) => <span aria-hidden="true" className={cn('size-2 rounded-full', className)} />;

/** Where the day starts: what needs a decision, who is working, what came back, and what was carried out today. */
export const TodayView: React.FC<TodayViewProps> = ({
  agents,
  agentId,
  recent,
  waiting,
  questions = [],
  pendingLearned = [],
  conflicts = [],
  onAnswerQuestion,
  onOpenDecisionSection,
  running,
  finished,
  onReview,
  onOpenAgent,
  onOpenChat,
  onAsk,
  onOpenSchedules,
  onOpenTeam,
  onOpenVault,
  scope = 'default',
}) => {
  const [done, setDone] = useState<ApprovalCase[]>([]);
  const [next, setNext] = useState<ScheduleItem[]>([]);
  const [quickAnswers, setQuickAnswers] = useState<Record<string, string>>({});
  const [answeringId, setAnsweringId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void bridge()
      .schedules.list()
      .then((result) => {
        if (!alive || !result.success) return;
        const soon = result.schedules.filter((item) => item.enabled && isToday(item.nextRunAt) && Date.parse(item.nextRunAt as string) > Date.now());
        setNext(soon.sort((a, b) => Date.parse(a.nextRunAt as string) - Date.parse(b.nextRunAt as string)).slice(0, 5));
      });
    return () => {
      alive = false;
    };
  }, []);

  // Read again whenever the queue changes: a decision just moved from it to here.
  useEffect(() => {
    let alive = true;
    void bridge()
      .approvals.list('approved')
      .then((result) => {
        if (!alive || !result.success) return;
        const today = new Date().toDateString();
        setDone(
          result.approvals
            .filter((row) => row.decided_at && new Date(String(row.decided_at)).toDateString() === today)
            .flatMap((row) => toCases([row], agents)),
        );
      });
    return () => {
      alive = false;
    };
  }, [agents, waiting]);

  const nameOf = (agentId: string) => {
    const agent = agents.find((item) => item.id === agentId);
    return agent ? agentTitle(agent).name : '';
  };
  const quiet = !waiting.length && !questions.length && !pendingLearned.length && !conflicts.length && !running.length && !finished.length && !done.length && !next.length && !recent.length;

  const superAgent = agents.find((item) => String(item.role || '').toUpperCase() === 'SUPER_ORCHESTRATOR') ?? null;

  const moods = (agent: AgentRecord) =>
    moodOf(
      agent,
      running.some((run) => run.agentId === agent.id),
      waiting.some((item) => item.agent?.id === agent.id),
    );
  const face = (agentId?: string | null) => {
    const agent = agents.find((item) => item.id === agentId);
    return agent && <AgentFace agent={agent} size={28} mood={moods(agent)} />;
  };

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface px-8 pb-12">
      <div className="mx-auto w-full max-w-[1000px]">
        <h1 className="pb-5 pt-10 text-[26px] font-semibold leading-tight text-foreground">{DATE.format(new Date())}</h1>
        <AskBox key={agentId} agents={agents} agentId={agentId} onAsk={onAsk} />

        <OnboardingCheckInCard
          scope={scope}
          recentCount={recent.length}
          onTryPlanMode={() => onAsk(agentId, '/خطة ساعدني أرتّب أولويات المتجر لهذا الأسبوع')}
          onOpenSchedules={onOpenSchedules}
          onOpenVault={onOpenVault}
        />

        {quiet && <p className="pt-7 text-[15px] text-muted-foreground">لا شيء بانتظارك اليوم.</p>}

        <div className="grid gap-x-10 min-[1100px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] [&>div:empty]:hidden">
          <div>
            {waiting.length > 0 && (
              <Section title="تحتاج قرارك">
                {groupCases(waiting).map(({ label, cases }) => (
                  <Item
                    key={label}
                    mark={face(cases[0].agent?.id) || <Dot className="bg-persimmon-ink" />}
                    title={label}
                    note={cases
                      .slice(0, 3)
                      .map((item) => item.subject.slice(0, 60) + (item.companyName ? ` (${item.companyName})` : ''))
                      .join('، ')}
                  >
                    <Button size="md" variant="outline" onClick={() => onReview(label)}>
                      مراجعة <span className="tabular-nums">{cases.length}</span>
                    </Button>
                  </Item>
                ))}
              </Section>
            )}

            {questions.length > 0 && (
              <Section title="عملاء ينتظرون إجابتك" onAll={() => onOpenDecisionSection?.('questions')}>
                {questions.slice(0, 3).map((q) => {
                  const draft = quickAnswers[q.id] ?? '';
                  const busy = answeringId === q.id;
                  const meta = [q.companyName, q.channel ? getAgentChannelLabel(q.channel) : ''].filter(Boolean).join(' · ');
                  return (
                    <li key={`${q.company_id}:${q.id}`} className="space-y-2 py-3">
                      <div className="flex items-start gap-3">
                        <span className="flex w-7 shrink-0 justify-center pt-0.5">
                          <HelpCircle className="size-4 text-persimmon-ink" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[15px] text-foreground">{q.customer_question}</p>
                          {meta && <p className="text-[12px] text-muted-foreground">{meta}</p>}
                        </div>
                      </div>
                      {onAnswerQuestion && (
                        <div className="flex items-center gap-2 ps-10">
                          <input
                            type="text"
                            value={draft}
                            disabled={busy}
                            onChange={(e) => setQuickAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && draft.trim() && !busy) {
                                setAnsweringId(q.id);
                                void onAnswerQuestion(q, draft).then((ok) => {
                                  setAnsweringId(null);
                                  if (ok) setQuickAnswers((prev) => ({ ...prev, [q.id]: '' }));
                                });
                              }
                            }}
                            placeholder="رد سريع يُرسل للعميل ويُحفظ كقاعدة…"
                            className="h-8 min-w-0 flex-1 rounded-lg border border-border/70 bg-card px-2.5 text-[13px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
                          />
                          <Button
                            size="sm"
                            disabled={busy || !draft.trim()}
                            onClick={() => {
                              setAnsweringId(q.id);
                              void onAnswerQuestion(q, draft).then((ok) => {
                                setAnsweringId(null);
                                if (ok) setQuickAnswers((prev) => ({ ...prev, [q.id]: '' }));
                              });
                            }}
                          >
                            <Send className="size-3.5" />
                            إرسال
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </Section>
            )}

            {(pendingLearned.length > 0 || conflicts.length > 0) && (
              <Section title="مراجعات جودة وقواعد مقترحة" onAll={() => onOpenDecisionSection?.('learning')}>
                {pendingLearned.slice(0, 2).map((rule) => (
                  <Item key={rule.id} mark={<Sparkles className="size-4 text-petrol" />} title={rule.ruleTitle} note={rule.ruleInstructions}>
                    <Button size="md" variant="outline" onClick={() => onOpenDecisionSection?.('learning')}>
                      مراجعة
                    </Button>
                  </Item>
                ))}
                {conflicts.slice(0, 2).map((c) => (
                  <Item key={c.id} mark={<AlertTriangle className="size-4 text-persimmon-ink" />} title={c.title || 'تعارض بيانات'} note={c.description}>
                    <Button size="md" variant="outline" onClick={() => onOpenDecisionSection?.('learning')}>
                      مراجعة
                    </Button>
                  </Item>
                ))}
              </Section>
            )}

            {running.length > 0 && (
              <Section title="يعمل الآن">
                {running.map((run) => (
                  <Item key={run.agentId} mark={face(run.agentId)} title={nameOf(run.agentId)} note={run.asked}>
                    {run.step && <span className="shrink-0 text-[13px] text-petrol">{run.step}</span>}
                    <Button size="md" variant="outline" onClick={() => onOpenAgent(run.agentId)}>
                      متابعة
                    </Button>
                  </Item>
                ))}
              </Section>
            )}

            {finished.length > 0 && (
              <Section title="ردود لم تفتحها">
                {finished.map((run) => (
                  <Item
                    key={run.agentId}
                    mark={run.failed ? <AlertTriangle className="size-4 text-destructive" /> : face(run.agentId)}
                    title={run.failed ? `${nameOf(run.agentId)}: لم يكتمل الرد` : nameOf(run.agentId)}
                    note={run.asked}
                  >
                    <span className="shrink-0 text-[13px] text-muted-foreground">{relativeAr(run.at)}</span>
                    <Button size="md" variant="outline" onClick={() => onOpenAgent(run.agentId)}>
                      فتح
                    </Button>
                  </Item>
                ))}
              </Section>
            )}

            {recent.length > 0 && (
              <Section title="كمّل من حيث وقفت">
                {recent.map((chat) => (
                  <li key={chat.id}>
                    <button type="button" onClick={() => onOpenChat(chat)} className="flex w-full items-center gap-3 py-3 text-start cursor-pointer hover:text-petrol">
                      <span className="flex w-7 shrink-0 justify-center">{face(chat.agentId)}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px]">{chat.title}</span>
                        <span className="block truncate text-[13px] text-muted-foreground">{plainLine(chat.preview)}</span>
                      </span>
                      <span className="shrink-0 text-[13px] text-muted-foreground">{shortAgo(chat.updatedAt)}</span>
                    </button>
                  </li>
                ))}
              </Section>
            )}
          </div>

          <div className="space-y-4">
            {superAgent && <ExecutivePlaybooks agent={superAgent} onRun={onAsk} compact />}
            <div className="pt-4">
              <PersistentGoalsCard scope={scope} agents={agents} onRunGoal={onAsk} compact />
            </div>
            {onOpenTeam && agents.length > 1 && (
              <Section title="غرفة الفريق">
                <Item
                  mark={<Users className="size-4 text-petrol" />}
                  title="وجّه الفريق كله معًا"
                  note="وزّع هدفًا واحدًا على عدة وكلاء واستلم خطة موحدة وحزمة اعتمادات"
                >
                  <Button size="md" variant="outline" onClick={onOpenTeam}>
                    افتح الفريق
                  </Button>
                </Item>
              </Section>
            )}
            {next.length > 0 && (
              <Section title="القادم اليوم" onAll={onOpenSchedules}>
                {next.map((item) => (
                  <Item
                    key={scheduleKey(item)}
                    mark={face(item.agentId) || <Clock className="size-4 text-muted-foreground" />}
                    title={taskLabel(item.taskType)}
                    note={timetableAr(item)}
                  >
                    <span className="shrink-0 text-[13px] text-muted-foreground">{relativeAr(item.nextRunAt as string)}</span>
                  </Item>
                ))}
              </Section>
            )}

            {done.length > 0 && (
              <Section title="اعتُمد اليوم">
                {done.map((item) => {
                  const [draft] = item.drafts;
                  const failed = FAILED.includes(draft.status ?? '');
                  return (
                    <Item
                      key={draft.id}
                      mark={failed ? <AlertTriangle className="size-4 text-destructive" /> : <Check className="size-4 text-petrol" />}
                      title={`${item.label}: ${item.subject}`}
                      note={failed ? 'فشل التنفيذ' : item.agent ? agentTitle(item.agent).name : undefined}
                    >
                      <span className="shrink-0 text-[13px] text-muted-foreground">{relativeAr(draft.decidedAt || '')}</span>
                    </Item>
                  );
                })}
              </Section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
