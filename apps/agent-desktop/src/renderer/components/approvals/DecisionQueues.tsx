import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, HelpCircle, Loader2, Send, ShieldAlert, Sparkles, X } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentConflictItem, AuditFindingItem, KnowledgeQuestionItem, LearnedRuleItem } from '@shared/contract';
import { relativeAr } from '@/components/chat';
import { MemoryDiffBlock } from '@/components/approvals/MemoryDiffBlock';
import { Button } from '@/components/ui/button';
import { getAgentChannelLabel } from '@/lib/agentLabels';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

/** Loads pending knowledge questions across companies, plus Hermes learned proposals and data conflicts. */
export function useDecisionExtras() {
  const [questions, setQuestions] = useState<KnowledgeQuestionItem[]>([]);
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);
  const [learned, setLearned] = useState<LearnedRuleItem[]>([]);
  const [conflicts, setConflicts] = useState<AgentConflictItem[]>([]);
  const [auditFindings, setAuditFindings] = useState<AuditFindingItem[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const api = bridge();
    if (!api.knowledge) {
      setLoading(false);
      return;
    }
    const [qRes, lRes, cRes, aRes] = await Promise.allSettled([
      api.knowledge.listAll('pending'),
      api.knowledge.listLearned(),
      api.knowledge.listConflicts(),
      api.knowledge.listAuditFindings ? api.knowledge.listAuditFindings() : Promise.resolve({ success: false as const, error: '' }),
    ]);
    if (qRes.status === 'fulfilled' && qRes.value.success) {
      setQuestions(qRes.value.questions);
      setMissingCompanies(qRes.value.missing);
    }
    if (lRes.status === 'fulfilled' && lRes.value.success) {
      setLearned(lRes.value.rules);
    }
    if (cRes.status === 'fulfilled' && cRes.value.success) {
      setConflicts(cRes.value.conflicts.filter((c) => c.status !== 'resolved'));
    }
    if (aRes.status === 'fulfilled' && aRes.value.success) {
      setAuditFindings(aRes.value.findings);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const answerQuestion = useCallback(async (item: KnowledgeQuestionItem, answer: string): Promise<boolean> => {
    const clean = answer.trim();
    if (!clean) return false;
    const res = await bridge().knowledge.answer(item.id, clean, item.company_id);
    if (!res.success) {
      toast.error(res.error || 'تعذر حفظ الإجابة');
      return false;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== item.id));
    toast.success('تم إرسال الإجابة للعميل وتدريب الوكيل عليها');
    return true;
  }, []);

  const rejectQuestion = useCallback(async (item: KnowledgeQuestionItem): Promise<boolean> => {
    const res = await bridge().knowledge.reject(item.id, item.company_id);
    if (!res.success) {
      toast.error(res.error || 'تعذر تجاهل السؤال');
      return false;
    }
    setQuestions((prev) => prev.filter((q) => q.id !== item.id));
    toast.success('تم تجاهل السؤال');
    return true;
  }, []);

  const decideLearned = useCallback(async (rule: LearnedRuleItem, approved: boolean) => {
    const res = await bridge().knowledge.decideLearned(rule.id, approved);
    if (!res.success) {
      toast.error(res.error || 'تعذر تسجيل القرار');
      return;
    }
    setLearned((prev) => prev.filter((item) => item.id !== rule.id));
    toast.success(approved ? 'تم اعتماد القاعدة وتفعيلها للوكيل' : 'تم رفض القاعدة المقترحة');
  }, []);

  const resolveConflict = useCallback(async (conflict: AgentConflictItem) => {
    const res = await bridge().knowledge.resolveConflict(conflict.id);
    if (!res.success) {
      toast.error(res.error || 'تعذر إغلاق التعارض');
      return;
    }
    setConflicts((prev) => prev.filter((item) => item.id !== conflict.id));
    toast.success('تم تسوية التعارض');
  }, []);

  const pendingLearned = useMemo(
    () => learned.filter((item) => !item.status || item.status.toLowerCase() === 'pending' || item.status.toLowerCase() === 'proposed'),
    [learned],
  );

  return {
    questions,
    missingCompanies,
    learned,
    pendingLearned,
    conflicts,
    auditFindings,
    loading,
    refresh,
    answerQuestion,
    rejectQuestion,
    decideLearned,
    resolveConflict,
  };
}

export const KnowledgeQuestionsQueue: React.FC<{
  questions: KnowledgeQuestionItem[];
  missing: string[];
  loading: boolean;
  onAnswer: (item: KnowledgeQuestionItem, answer: string) => Promise<boolean>;
  onReject: (item: KnowledgeQuestionItem) => Promise<boolean>;
}> = ({ questions, missing, loading, onAnswer, onReject }) => {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  if (loading) {
    return <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">جارٍ تحميل أسئلة العملاء…</p>;
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4">
      {missing.length > 0 && (
        <p role="alert" className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          تعذر تحميل أسئلة {missing.join('، ')}
        </p>
      )}
      {questions.length === 0 ? (
        <p role="status" className="pt-6 text-[15px] text-muted-foreground">
          لا توجد أسئلة عملاء بانتظار إجابتك حاليًا.
        </p>
      ) : (
        <ul className="mx-auto max-w-[820px] space-y-3">
          {questions.map((item) => {
            const busy = busyId === item.id;
            const draft = drafts[item.id] ?? '';
            const channel = item.channel ? getAgentChannelLabel(item.channel) : '';
            return (
              <li key={`${item.company_id}:${item.id}`} className="rounded-xl border border-border/70 bg-card p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <HelpCircle className="mt-0.5 size-4 shrink-0 text-persimmon-ink" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium leading-relaxed text-foreground">{item.customer_question}</p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {[item.companyName, channel, item.created_at ? relativeAr(item.created_at) : ''].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={draft}
                    disabled={busy}
                    onChange={(e) => setDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && draft.trim() && !busy) {
                        setBusyId(item.id);
                        void onAnswer(item, draft).then((ok) => {
                          setBusyId(null);
                          if (ok) setDrafts((prev) => ({ ...prev, [item.id]: '' }));
                        });
                      }
                    }}
                    placeholder="اكتب الإجابة الصح لتُرسل للعميل ويتعلمها الوكيل تلقائيًا…"
                    aria-label="الإجابة على سؤال العميل"
                    className="h-9 min-w-0 flex-1 rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
                  />
                  <Button
                    size="md"
                    disabled={busy || !draft.trim()}
                    onClick={() => {
                      setBusyId(item.id);
                      void onAnswer(item, draft).then((ok) => {
                        setBusyId(null);
                        if (ok) setDrafts((prev) => ({ ...prev, [item.id]: '' }));
                      });
                    }}
                  >
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                    إرسال وتدريب
                  </Button>
                  <Button
                    size="md"
                    variant="ghost"
                    disabled={busy}
                    aria-label="تجاهل السؤال"
                    onClick={() => {
                      setBusyId(item.id);
                      void onReject(item).finally(() => setBusyId(null));
                    }}
                  >
                    <X className="size-4" />
                    تجاهل
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export const LearningAndConflictsQueue: React.FC<{
  pendingLearned: LearnedRuleItem[];
  conflicts: AgentConflictItem[];
  auditFindings?: AuditFindingItem[];
  loading: boolean;
  onDecideLearned: (rule: LearnedRuleItem, approved: boolean) => Promise<void>;
  onResolveConflict: (conflict: AgentConflictItem) => Promise<void>;
}> = ({ pendingLearned, conflicts, auditFindings = [], loading, onDecideLearned, onResolveConflict }) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  if (loading) {
    return <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">جارٍ تحميل المراجعات ومقترحات التعلّم…</p>;
  }

  if (pendingLearned.length === 0 && conflicts.length === 0 && auditFindings.length === 0) {
    return (
      <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">
        لا توجد تعارضات بيانات أو قواعد مقترحة بانتظار المراجعة حاليًا.
      </p>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4">
      <div className="mx-auto max-w-[820px] space-y-6">
        {pendingLearned.length > 0 && (
          <section aria-label="قواعد تعلّمها الوكيل" className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Sparkles className="size-4 text-petrol" />
              قواعد مقترحة من تعلّم الوكلاء ({pendingLearned.length})
            </h2>
            <ul className="space-y-2.5">
              {pendingLearned.map((rule) => {
                const busy = busyId === rule.id;
                return (
                  <li key={rule.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">{rule.ruleTitle}</p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
                          {rule.category && <span>{rule.category}</span>}
                          {rule.origin && (
                            <span className="rounded bg-surface-subtle px-1.5 py-0.5 text-[11px]">
                              {rule.origin === 'background_review' ? 'مراجعة خلفية تلقائية' : rule.origin}
                            </span>
                          )}
                        </div>
                      </div>
                      {rule.createdAt && <span className="shrink-0 text-[12px] text-muted-foreground">{relativeAr(rule.createdAt)}</span>}
                    </div>
                    <MemoryDiffBlock before={rule.previousInstructions} after={rule.ruleInstructions} />
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="md"
                        disabled={busy}
                        onClick={() => {
                          setBusyId(rule.id);
                          void onDecideLearned(rule, true).finally(() => setBusyId(null));
                        }}
                      >
                        <Check className="size-4" />
                        اعتماد وتفعيل
                      </Button>
                      <Button
                        size="md"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setBusyId(rule.id);
                          void onDecideLearned(rule, false).finally(() => setBusyId(null));
                        }}
                      >
                        <X className="size-4" />
                        رفض
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {conflicts.length > 0 && (
          <section aria-label="تعارضات البيانات" className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <AlertTriangle className="size-4 text-persimmon-ink" />
              تعارضات وملاحظات جودة ({conflicts.length})
            </h2>
            <ul className="space-y-2.5">
              {conflicts.map((conflict) => {
                const busy = busyId === conflict.id;
                return (
                  <li key={conflict.id} className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card p-4">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">{conflict.title || 'تعارض بيانات'}</p>
                      {conflict.description && <p className="mt-1 text-sm text-muted-foreground">{conflict.description}</p>}
                    </div>
                    <Button
                      size="md"
                      variant="outline"
                      disabled={busy}
                      className={cn('shrink-0')}
                      onClick={() => {
                        setBusyId(conflict.id);
                        void onResolveConflict(conflict).finally(() => setBusyId(null));
                      }}
                    >
                      <Check className="size-4" />
                      تم الحل
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {auditFindings.length > 0 && (
          <section aria-label="تدقيق جودة الوكلاء" className="space-y-2.5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <ShieldAlert className="size-4 text-petrol" />
              ملاحظات تدقيق الجودة ({auditFindings.length})
            </h2>
            <ul className="space-y-2.5">
              {auditFindings.map((finding) => (
                <li key={finding.id} className="rounded-xl border border-border/70 bg-card p-4 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-foreground">{finding.title}</p>
                    {finding.agentName && <span className="shrink-0 text-[12px] text-petrol">{finding.agentName}</span>}
                  </div>
                  {finding.description && <p className="text-sm text-muted-foreground">{finding.description}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
};
