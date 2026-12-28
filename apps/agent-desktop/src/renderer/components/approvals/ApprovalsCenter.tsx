import React, { useEffect, useMemo, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentConflictItem, AgentRecord, ApprovalsOverview, AuditFindingItem, KnowledgeQuestionItem, LearnedRuleItem } from '@shared/contract';
import { AgentFace } from '@/components/agents/AgentFace';
import { relativeAr, UnifiedApprovalCard } from '@/components/chat';
import { Dialog } from '@/components/shell/Dialog';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { AutomaticPanel } from './AutomaticPanel';
import { CompanyFilter } from './CompanyFilter';
import { KnowledgeQuestionsQueue, LearningAndConflictsQueue } from './DecisionQueues';
import { groupCases, toCases } from './cases';
import type { ApprovalCase } from './cases';

type Tab = 'pending' | 'approved' | 'rejected' | 'expired';
export type DecisionSection = 'approvals' | 'questions' | 'learning' | 'automatic';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'pending', label: 'بانتظارك' },
  { id: 'approved', label: 'معتمدة' },
  { id: 'rejected', label: 'مرفوضة' },
  { id: 'expired', label: 'منتهية' },
];
const FAILED = ['failed', 'blocked'];

export interface ApprovalsCenterProps {
  agents: AgentRecord[];
  waiting: ApprovalCase[];
  /** Companies whose waiting requests could not be read. */
  missing: string[];
  /** Why the pending requests could not be loaded. */
  pendingProblem?: string | null;
  onRefreshPending?: () => void;
  busyIds: string[];
  /** The kind of request to open on, picked on the Today screen. */
  initialLabel?: string;
  initialSection?: DecisionSection;
  questions?: KnowledgeQuestionItem[];
  questionsMissing?: string[];
  pendingLearned?: LearnedRuleItem[];
  conflicts?: AgentConflictItem[];
  auditFindings?: AuditFindingItem[];
  extrasLoading?: boolean;
  onAnswerQuestion?: (item: KnowledgeQuestionItem, answer: string) => Promise<boolean>;
  onRejectQuestion?: (item: KnowledgeQuestionItem) => Promise<boolean>;
  onDecideLearned?: (rule: LearnedRuleItem, approved: boolean) => Promise<void>;
  onResolveConflict?: (conflict: AgentConflictItem) => Promise<void>;
  onDecide: (cases: ApprovalCase[], approved: boolean, reason?: string) => void;
  onAsk: (agent: AgentRecord, text: string) => void;
  onSwitchAndAsk?: (companyId: string, prompt: string) => void;
}

/** The requests of every company in one list, with customer questions and learning reviews alongside. */
export const ApprovalsCenter: React.FC<ApprovalsCenterProps> = ({
  agents,
  waiting,
  missing,
  pendingProblem = null,
  onRefreshPending,
  busyIds,
  initialLabel,
  initialSection = 'approvals',
  questions = [],
  questionsMissing = [],
  pendingLearned = [],
  conflicts = [],
  auditFindings = [],
  extrasLoading = false,
  onAnswerQuestion,
  onRejectQuestion,
  onDecideLearned,
  onResolveConflict,
  onDecide,
  onAsk,
  onSwitchAndAsk,
}) => {
  const [section, setSection] = useState<DecisionSection>(initialSection);
  const [tab, setTab] = useState<Tab>('pending');
  const [past, setPast] = useState<ApprovalsOverview | null>(null);
  const [companyId, setCompanyId] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [chosenKey, setChosenKey] = useState<string | null>(() => waiting.find((item) => item.label === initialLabel)?.key ?? null);
  const [marked, setMarked] = useState<string[]>([]);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyMax, setPolicyMax] = useState('1500');
  const [policyDaily, setPolicyDaily] = useState('20');
  const [policySaving, setPolicySaving] = useState(false);

  const createTrustPolicy = async (tool: string, agentId?: string | null, forCompany?: string) => {
    setPolicySaving(true);
    try {
      const res = await bridge().control.createTrustPolicy({
        tool,
        agentId: agentId || null,
        maxValue: policyMax.trim() ? Number(policyMax) : null,
        dailyLimit: Math.max(1, Number(policyDaily) || 20),
      }, forCompany);
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ سياسة الاعتماد التلقائي');
        return;
      }
      toast.success('تم حفظ سياسة الاعتماد التلقائي المشروط', { action: { label: 'عرضها', onClick: () => setSection('automatic') } });
      setPolicyOpen(false);
    } finally {
      setPolicySaving(false);
    }
  };

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    setMarked([]);
    if (tab === 'pending') return;
    let alive = true;
    setPast(null);
    setProblem(null);
    void bridge()
      .approvals.listAll(tab)
      .then((result) => {
        if (!alive) return;
        if (result.success) setPast(result);
        else setProblem(result.error);
      });
    return () => {
      alive = false;
    };
  }, [tab]);

  // Past decisions stay one row each: they are a record, not a queue.
  const pastCases = useMemo(
    () => (past?.approvals ?? []).flatMap((row) => toCases([row], agents)).map((item) => ({ ...item, key: item.drafts[0].id })),
    [agents, past],
  );
  const every = tab === 'pending' ? waiting : pastCases;
  // A company with nothing left leaves the filter, and the list goes back to all of them.
  const picked = every.some((item) => item.companyId === companyId) ? companyId : '';
  const cases = useMemo(() => (picked ? every.filter((item) => item.companyId === picked) : every), [every, picked]);
  const unread = tab === 'pending' ? missing : (past?.missing ?? []);
  const groups = useMemo(() => (tab === 'pending' ? groupCases(cases) : [{ label: '', cases }]), [cases, tab]);
  const chosen = cases.find((item) => item.key === chosenKey) ?? groups[0]?.cases[0] ?? null;
  const markedCases = tab === 'pending' ? cases.filter((item) => marked.includes(item.key)) : [];
  const isBusy = (item: ApprovalCase) => item.drafts.some((draft) => busyIds.includes(draft.id));

  const reviewCount = pendingLearned.length + conflicts.length + auditFindings.length;

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="text-lg font-semibold text-foreground max-[1180px]:sr-only">الموافقات</h1>
        <div role="tablist" aria-label="نوع القرارات" className="app-no-drag ms-3 inline-flex rounded-lg max-[1180px]:ms-0 border border-border/70 bg-surface-subtle p-0.5">
          {(
            [
              { id: 'approvals', label: 'الموافقات', count: waiting.length },
              { id: 'questions', label: 'أسئلة العملاء', count: questions.length },
              { id: 'learning', label: 'مراجعات وتعلّم', count: reviewCount },
              { id: 'automatic', label: 'يعمل تلقائيًا', count: 0 },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={section === item.id}
              onClick={() => setSection(item.id)}
              className={cn(
                'whitespace-nowrap rounded-md px-2.5 py-1 text-[13px] transition-colors cursor-pointer max-[1180px]:px-2',
                section === item.id ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {item.label}
              {item.count > 0 && <span className="ms-1.5 font-mono text-[12px] tabular-nums">{item.count}</span>}
            </button>
          ))}
        </div>
        {section === 'approvals' && (
          <>
            <div role="tablist" aria-label="حالة الطلبات" className="app-no-drag ms-2 flex h-12">
              {TABS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={tab === id}
                  onClick={() => setTab(id)}
                  className={cn(
                    'whitespace-nowrap border-b-2 px-3 text-sm transition-colors cursor-pointer max-[1180px]:px-2',
                    tab === id ? 'border-petrol font-medium text-petrol' : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                  {id === 'pending' && waiting.length > 0 && <span className="ms-1.5 tabular-nums">{waiting.length}</span>}
                </button>
              ))}
            </div>
            <CompanyFilter cases={every} value={picked} onChange={setCompanyId} />
          </>
        )}
      </PageHeader>

      {section === 'questions' ? (
        <KnowledgeQuestionsQueue
          questions={questions}
          missing={questionsMissing}
          loading={extrasLoading}
          onAnswer={onAnswerQuestion ?? (async () => false)}
          onReject={onRejectQuestion ?? (async () => false)}
        />
      ) : section === 'learning' ? (
        <LearningAndConflictsQueue
          pendingLearned={pendingLearned}
          conflicts={conflicts}
          auditFindings={auditFindings}
          loading={extrasLoading}
          onDecideLearned={onDecideLearned ?? (async () => {})}
          onResolveConflict={onResolveConflict ?? (async () => {})}
        />
      ) : section === 'automatic' ? (
        <AutomaticPanel agents={agents} />
      ) : (
        <>

      {unread.length > 0 && (
        <p role="alert" className="border-b border-border/70 px-5 py-2.5 text-[13px] text-destructive">
          تعذر تحميل طلبات {unread.join('، ')}
        </p>
      )}

      {!chosen ? (
        tab === 'pending' && pendingProblem ? (
          <div className="flex items-center gap-2 px-5 pt-10">
            <p role="status" className="text-[15px] text-muted-foreground">
              {pendingProblem}
            </p>
            {onRefreshPending && (
              <Button size="sm" variant="ghost" onClick={() => onRefreshPending()}>
                إعادة المحاولة
              </Button>
            )}
          </div>
        ) : (
          <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">
            {problem ?? (tab !== 'pending' && !past ? 'جارٍ التحميل…' : tab === 'pending' ? 'لا شيء بانتظار قرارك.' : 'لا توجد طلبات هنا.')}
          </p>
        )
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto pb-6">
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label || undefined}>
                  {group.label && (
                    <h2 className="px-5 pb-1.5 pt-5 text-[13px] font-medium text-muted-foreground">
                      {group.label} <span className="tabular-nums">{group.cases.length}</span>
                    </h2>
                  )}
                  <ul>
                    {group.cases.map((item) => {
                      const [draft] = item.drafts;
                      const failed = FAILED.includes(draft.status ?? '');
                      return (
                        <li
                          key={item.key}
                          className={cn(
                            'flex items-start gap-3 border-b border-border/60 ps-5 transition-colors',
                            item.key === chosen.key ? 'bg-petrol-tint' : 'hover:bg-surface-hover/60',
                            isBusy(item) && 'opacity-50',
                          )}
                        >
                          {tab === 'pending' && (
                            <input
                              type="checkbox"
                              checked={marked.includes(item.key)}
                              disabled={isBusy(item)}
                              onChange={() =>
                                setMarked((prev) => (prev.includes(item.key) ? prev.filter((key) => key !== item.key) : [...prev, item.key]))
                              }
                              aria-label={`تحديد ${item.subject}`}
                              className="mt-4 size-4 shrink-0 accent-petrol cursor-pointer"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setChosenKey(item.key)}
                            aria-current={item.key === chosen.key ? 'true' : undefined}
                            className="flex min-w-0 flex-1 items-start gap-3 py-3 pe-5 text-start cursor-pointer"
                          >
                            {item.agent && <AgentFace agent={item.agent} size={32} className="mt-0.5" />}
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {tab === 'pending' ? item.subject : `${item.label}: ${item.subject}`}
                              </span>
                              <span className="block truncate text-[13px] text-muted-foreground">
                                {failed && <span className="font-medium text-destructive">فشل التنفيذ. </span>}
                                {item.drafts.length > 1 && <span className="font-medium text-petrol">مكرر {item.drafts.length} مرات. </span>}
                                {item.note}
                              </span>
                            </span>
                            <span className="shrink-0 text-end text-[13px] text-muted-foreground">
                              {item.companyName && <span className="block max-w-36 truncate font-medium text-foreground">{item.companyName}</span>}
                              {item.agent && <span className="block">{agentTitle(item.agent).name}</span>}
                              <span className="block">{relativeAr(draft.decidedAt || draft.createdAt || '')}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            {markedCases.length > 0 && (
              <div className="flex shrink-0 items-center gap-2 border-t border-border/70 px-5 py-3">
                <span className="flex-1 text-sm text-foreground">المحدد: {markedCases.length}</span>
                <Button size="md" variant="ghost" onClick={() => setMarked([])}>
                  إلغاء التحديد
                </Button>
                <Button
                  size="md"
                  onClick={() => {
                    onDecide(markedCases, true);
                    setMarked([]);
                  }}
                >
                  اعتماد المحدد
                </Button>
                <Button
                  size="md"
                  variant="destructive"
                  onClick={() => {
                    onDecide(markedCases, false);
                    setMarked([]);
                  }}
                >
                  رفض المحدد
                </Button>
              </div>
            )}
          </div>

          <aside aria-label="تفاصيل الطلب" className="w-[380px] shrink-0 overflow-y-auto border-s border-border/70 max-[1180px]:w-[340px]">
            {chosen.companyName && <p className="px-4 pt-4 text-sm font-medium text-petrol">{chosen.companyName}</p>}
            <UnifiedApprovalCard
              key={chosen.key}
              approval={chosen.drafts[0]}
              copies={chosen.drafts.length - 1}
              busy={isBusy(chosen)}
              onDecide={tab === 'pending' ? (_draft, approved, reason) => onDecide([chosen], approved, reason) : undefined}
            />
            {tab === 'pending' && (chosen.agent || (!chosen.elsewhere && agents[0]) || (chosen.elsewhere && chosen.companyId && onSwitchAndAsk)) && (
              <div className="space-y-2 px-4 pb-5">
                {chosen.drafts[0]?.tool && (
                  <button
                    type="button"
                    onClick={() => setPolicyOpen(true)}
                    className="flex items-center gap-1.5 text-[13px] text-muted-foreground hover:text-petrol cursor-pointer"
                  >
                    <ShieldCheck className="size-3.5" />
                    اعتمد هذا النوع تلقائيًا ضمن حد…
                  </button>
                )}
                {chosen.agent || (!chosen.elsewhere && agents[0]) ? (
                  <button
                    type="button"
                    onClick={() => {
                      const targetAgent = chosen.agent ?? agents[0];
                      if (targetAgent) onAsk(targetAgent, `بخصوص طلبك «${chosen.label}: ${chosen.subject.slice(0, 80)}»: `);
                    }}
                    className="text-sm text-petrol underline underline-offset-4 cursor-pointer hover:text-petrol-hover"
                  >
                    {chosen.agent ? `اسأل ${agentTitle(chosen.agent).name} قبل القرار` : 'اسأل الوكيل قبل القرار'}
                  </button>
                ) : (
                  chosen.elsewhere &&
                  chosen.companyId &&
                  onSwitchAndAsk && (
                    <button
                      type="button"
                      onClick={() =>
                        onSwitchAndAsk(
                          chosen.companyId as string,
                          `بخصوص الطلب المعلّق «${chosen.label}: ${chosen.subject.slice(0, 80)}»: `,
                        )
                      }
                      className="text-sm text-petrol underline underline-offset-4 cursor-pointer hover:text-petrol-hover"
                    >
                      الانتقال إلى {chosen.companyName || 'الشركة'} وسؤال الوكيل
                    </button>
                  )
                )}
              </div>
            )}
          </aside>
        </div>
      )}
        </>
      )}

      <Dialog open={policyOpen && Boolean(chosen)} onClose={() => setPolicyOpen(false)} title="سياسة اعتماد تلقائي مشروط" className="max-w-md">
        <div className="space-y-3 p-4">
          <p className="text-[13px] text-muted-foreground">
            سيُسمح للوكيل بتنفيذ «{chosen?.label}» تلقائيًا دون انتظارك طالما بقيت القيمة ضمن السقف المحدد. متاح لمالك الشركة والمدير العام فقط.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">السقف الأقصى (مبلغ أو نسبة)</label>
              <input
                type="number"
                value={policyMax}
                onChange={(e) => setPolicyMax(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-[12px] font-medium text-foreground">الحد اليومي للعمليات</label>
              <input
                type="number"
                value={policyDaily}
                onChange={(e) => setPolicyDaily(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <Button size="md" variant="ghost" onClick={() => setPolicyOpen(false)}>
              إلغاء
            </Button>
            <Button
              size="md"
              disabled={policySaving}
              onClick={() => chosen && void createTrustPolicy(chosen.drafts[0].tool, chosen.agent?.id, chosen.elsewhere ? chosen.companyId : undefined)}
            >
              {policySaving ? 'جارٍ الحفظ…' : 'تفعيل السياسة'}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
};
