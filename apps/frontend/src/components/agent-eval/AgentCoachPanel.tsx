import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/services/apiClient';
import { useRecordCompanyId } from '@/services/companyApi';

/**
 * One panel for every conversation surface: judge the thread, correct the agent,
 * persist the correction as a tenant rule, and ask the agent to actually do
 * something on this thread. The backend rebuilds the transcript from the
 * conversation itself, so the panel works from any inbox without the page
 * having to hand over its message list.
 */
const REVIEW_ENDPOINT = '/proxy/ai-service/agents/re-evaluate';
const COACH_ENDPOINT = '/proxy/ai-service/agents/re-evaluate/coach';
const LEARN_ENDPOINT = '/proxy/ai-service/agents/re-evaluate/learn';
const COMMAND_ENDPOINT = '/proxy/ai-service/agents/conversations';
const MAX_TRANSCRIPT = 12;

export interface CoachTranscriptMessage {
  role: 'customer' | 'ai' | 'human';
  text: string;
  at?: string | null;
}

export interface AgentCoachPanelProps {
  /** Canonical key: the conversation id (unifies every inbox screen). */
  conversationId?: string | null;
  /** The conversation's company, when it may be another than the open one. */
  companyId?: string;
  /** Legacy key used for thread lookups (WhatsApp jid / order id). Defaults to conversationId. */
  threadId?: string | null;
  sessionId?: string | null;
  messages?: CoachTranscriptMessage[];
  isArabic?: boolean;
  orderContext?: Record<string, unknown>;
  /** Show the "ask the agent to execute" input. Needs a conversationId. */
  withCommand?: boolean;
  className?: string;
}

interface ConversationReview {
  id: string;
  thread_id: string;
  score: number | null;
  verdict: string | null;
  summary: string;
  issues: string[];
  strengths: string[];
}

interface ProposedRule {
  title: string;
  instructions: string;
  category: string;
}

interface CoachTurn {
  id: string;
  role: 'agent' | 'merchant';
  text: string;
  rule?: ProposedRule | null;
  saved?: boolean;
  status?: 'awaiting_approval' | 'ok';
  draftId?: string | null;
}

interface ReviewResponse {
  success?: boolean;
  error?: string;
  data?: ConversationReview;
  coverage?: { total: number; included: number };
  meta?: { messages?: number; ai_messages?: number; human_messages?: number };
}

interface CoachResponse {
  success?: boolean;
  error?: string;
  data?: { reply?: string; proposed_rule?: ProposedRule | null };
}

interface LearnResponse {
  success?: boolean;
  error?: string;
  data?: { skill_id?: string; rule_added?: string; total_rules?: number };
}

interface CommandResponse {
  success?: boolean;
  error?: string;
  status?: 'ok' | 'awaiting_approval' | 'paused' | 'escalated';
  reply?: string;
  draft_id?: string | null;
  reply_hint?: string | null;
}

const VERDICT_LABEL: Record<string, string> = {
  excellent: 'ممتاز',
  good: 'جيد',
  needs_improvement: 'يحتاج تحسين',
  risky: 'مخاطرة',
};

const verdictTone = (verdict: string | null): string => {
  if (verdict === 'excellent') return 'text-success';
  if (verdict === 'needs_improvement') return 'text-warning';
  if (verdict === 'risky') return 'text-destructive';
  return 'text-primary';
};

const ERROR_TEXT: Record<string, string> = {
  NO_AGENT_TURNS: 'مفيش ردود من الأيجنت الآلي في المحادثة دي',
  NO_REVIEW_MODEL: 'موديل المراجعة غير متاح',
  REVIEW_FAILED: 'فشل التقييم',
  COACH_FAILED: 'فشل إرسال التصحيح',
  COMMAND_FAILED: 'فشل تنفيذ الطلب',
  AGENT_PAUSED: 'الأيجنت موقوف حالياً',
  NO_AGENT_ASSIGNED: 'مفيش أيجنت نشط مرتبط بالمحادثة',
  POTENTIAL_INJECTION_DETECTED: 'الرسالة مرفوضة',
};

const errorLabel = (code: string | undefined, fallback: string): string =>
  (code && ERROR_TEXT[code]) || fallback;

export const AgentCoachPanel: React.FC<AgentCoachPanelProps> = ({
  conversationId,
  companyId: givenCompanyId,
  threadId,
  sessionId,
  messages,
  isArabic = true,
  orderContext,
  withCommand = false,
  className,
}) => {
  // The chat's company: what is taught here must reach that company's agent.
  const recordCompanyId = useRecordCompanyId();
  const companyId = givenCompanyId ?? recordCompanyId ?? undefined;
  const [review, setReview] = useState<ConversationReview | null>(null);
  const [coverage, setCoverage] = useState<{ total: number; included: number } | null>(null);
  const [aiTurns, setAiTurns] = useState<number | null>(null);
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'coach' | 'command'>('coach');
  const [evaluating, setEvaluating] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingTurnId, setSavingTurnId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const reviewKey = (threadId || conversationId || '').trim();
  const canCommand = withCommand && Boolean(conversationId);

  const transcript = useMemo(
    () =>
      (messages || [])
        .slice(-MAX_TRANSCRIPT)
        .filter((message) => typeof message.text === 'string' && message.text.trim())
        .map((message) => ({
          role: message.role,
          text: message.text.trim().slice(0, 2000),
          at: message.at || null,
        })),
    [messages],
  );

  const pushTurn = useCallback((turn: Omit<CoachTurn, 'id'>) => {
    setTurns((prev) => [...prev, { ...turn, id: `${turn.role}-${Date.now()}-${prev.length}` }]);
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
  }, []);

  const handleEvaluate = useCallback(async () => {
    if (!reviewKey) return;
    setEvaluating(true);
    setError(null);
    try {
      const response = await apiClient.post<ReviewResponse>(REVIEW_ENDPOINT, {
        threadId: reviewKey,
        conversationId: conversationId || null,
        sessionId: sessionId || null,
        scope: 'ai',
        trigger: 'manual',
        activityLabel: isArabic ? 'تقييم من المحادثة' : 'Inbox evaluation',
        messages: transcript,
        orderContext: orderContext || {},
      }, companyId ? { _companyId: companyId } : undefined);
      const data = response.data?.data;
      if (response.data?.success && data) {
        setReview(data);
        setCoverage(response.data.coverage || null);
        setAiTurns(response.data.meta?.ai_messages ?? null);
        pushTurn({
          role: 'agent',
          text: [data.summary, ...(data.issues || []).map((issue) => `• ${issue}`)]
            .filter(Boolean)
            .join('\n'),
        });
      } else {
        setError(errorLabel(response.data?.error, isArabic ? 'فشل التقييم' : 'REVIEW_FAILED'));
      }
    } catch {
      setError(isArabic ? 'فشل التقييم' : 'REVIEW_FAILED');
    } finally {
      setEvaluating(false);
    }
  }, [reviewKey, conversationId, companyId, sessionId, transcript, orderContext, isArabic, pushTurn]);

  const handleCoach = useCallback(
    async (text: string) => {
      const history = turns.map((turn) => ({ role: turn.role, text: turn.text }));
      const response = await apiClient.post<CoachResponse>(COACH_ENDPOINT, {
        threadId: reviewKey,
        conversationId: conversationId || null,
        sessionId: sessionId || null,
        message: text,
        messages: transcript,
        history,
        review,
        orderContext: orderContext || {},
      }, companyId ? { _companyId: companyId } : undefined);
      const data = response.data?.data;
      if (response.data?.success && data?.reply) {
        pushTurn({ role: 'agent', text: data.reply, rule: data.proposed_rule || null });
        return;
      }
      setError(errorLabel(response.data?.error, isArabic ? 'فشل إرسال التصحيح' : 'COACH_FAILED'));
    },
    [turns, reviewKey, conversationId, companyId, sessionId, transcript, review, orderContext, isArabic, pushTurn],
  );

  const handleCommand = useCallback(
    async (text: string) => {
      const response = await apiClient.post<CommandResponse>(
        `${COMMAND_ENDPOINT}/${encodeURIComponent(String(conversationId))}/command`,
        { message: text },
        companyId ? { _companyId: companyId } : undefined,
      );
      const data = response.data;
      if (data?.success) {
        pushTurn({
          role: 'agent',
          text: (data.reply || '').trim() || (isArabic ? 'تم تنفيذ الطلب' : 'Command executed'),
          status: data.status === 'awaiting_approval' ? 'awaiting_approval' : 'ok',
          draftId: data.draft_id || null,
        });
        if (data.status === 'awaiting_approval') {
          toast.success(isArabic ? 'الأمر جاهز ومستني اعتمادك' : 'Command drafted, awaiting approval');
        }
        return;
      }
      const code = data?.error || data?.status;
      setError(errorLabel(code, isArabic ? 'فشل تنفيذ الطلب' : 'COMMAND_FAILED'));
    },
    [conversationId, companyId, isArabic, pushTurn],
  );

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || sending || !reviewKey) return;
    if (mode === 'command' && !canCommand) return;
    setInput('');
    setSending(true);
    setError(null);
    pushTurn({ role: 'merchant', text });
    try {
      if (mode === 'command') {
        await handleCommand(text);
      } else {
        await handleCoach(text);
      }
    } catch {
      setError(isArabic ? 'فشل الاتصال' : 'REQUEST_FAILED');
    } finally {
      setSending(false);
    }
  }, [input, sending, reviewKey, mode, canCommand, isArabic, pushTurn, handleCommand, handleCoach]);

  const handleSaveRule = useCallback(
    async (turn: CoachTurn) => {
      if (!turn.rule || !reviewKey || savingTurnId) return;
      setSavingTurnId(turn.id);
      try {
        const response = await apiClient.post<LearnResponse>(LEARN_ENDPOINT, {
          threadId: reviewKey,
          conversationId: conversationId || null,
          title: turn.rule.title,
          instructions: turn.rule.instructions,
          category: turn.rule.category,
          reviewId: review?.id || null,
        }, companyId ? { _companyId: companyId } : undefined);
        if (response.data?.success) {
          setTurns((prev) => prev.map((row) => (row.id === turn.id ? { ...row, saved: true } : row)));
          toast.success(
            isArabic
              ? `اتحفظت كتدريب — الكتيب بقى فيه ${response.data.data?.total_rules ?? 1} قاعدة`
              : 'Saved as training rule',
          );
        } else {
          toast.error(isArabic ? 'تعذر حفظ القاعدة' : 'Failed to save the rule');
        }
      } catch {
        toast.error(isArabic ? 'تعذر حفظ القاعدة' : 'Failed to save the rule');
      } finally {
        setSavingTurnId(null);
      }
    },
    [reviewKey, conversationId, companyId, savingTurnId, review, isArabic],
  );

  if (!reviewKey) {
    return (
      <div className="p-4 text-center text-xs text-muted-foreground">
        {isArabic ? 'اختر محادثة أولاً' : 'Select a conversation first'}
      </div>
    );
  }

  return (
    <div className={`flex h-full flex-col ${className || ''}`}>
      {review && (
        <div className="shrink-0 border-b border-border/50 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-foreground">
              {VERDICT_LABEL[review.verdict || ''] || review.verdict || '—'}
            </span>
            <span className={`font-mono text-sm font-bold tabular-nums ${verdictTone(review.verdict)}`}>
              {review.score ?? '—'}
              <span className="text-[9px] font-normal text-muted-foreground">/100</span>
            </span>
          </div>
          {(review.issues || []).length > 0 && (
            <ul className="mt-1 space-y-0.5">
              {review.issues.slice(0, 3).map((issue, index) => (
                <li key={`issue-${index}`} className="flex items-start gap-1 text-[10px] text-foreground">
                  <AlertTriangle className="mt-0.5 size-3 shrink-0 text-warning" />
                  <span>{issue}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 font-mono text-[9px] tabular-nums text-muted-foreground">
            {coverage
              ? `اتقيّم ${coverage.included} من ${coverage.total} رسالة`
              : `${transcript.length} رسالة محمّلة`}
            {aiTurns !== null ? ` · ${aiTurns} رد للأيجنت` : ''}
          </p>
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {turns.length === 0 && !evaluating && (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <div className="flex size-10 items-center justify-center rounded-xl border border-border/60 bg-muted/20 text-primary">
              <Sparkles className="size-4" />
            </div>
            <p className="text-xs font-semibold text-foreground">
              {isArabic ? 'قيّم المحادثة وصحّح الأيجنت' : 'Evaluate and coach the agent'}
            </p>
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              className="mt-1 rounded-lg border border-border/70 px-3 py-1.5 text-[11px] font-bold text-primary transition active:scale-[0.97] hover:bg-primary/5"
            >
              {isArabic ? 'ابدأ التقييم' : 'Start evaluation'}
            </button>
          </div>
        )}

        {evaluating && (
          <div className="flex items-center justify-center gap-2 py-4 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>{isArabic ? 'جاري التقييم…' : 'Evaluating…'}</span>
          </div>
        )}

        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`rounded-xl border border-border/60 px-3 py-2 text-[11px] leading-relaxed ${
              turn.role === 'merchant' ? 'bg-muted/30 text-foreground' : 'bg-card text-foreground'
            }`}
          >
            <p className="whitespace-pre-line break-words">{turn.text}</p>

            {turn.status === 'awaiting_approval' && (
              <p className="mt-1.5 flex items-center gap-1 text-[10px] font-bold text-warning">
                <AlertTriangle className="size-3" />
                {turn.draftId
                  ? `مسودة اعتماد #${turn.draftId} — بانتظار موافقتك`
                  : 'بانتظار موافقتك'}
              </p>
            )}

            {turn.rule && (
              <div className="mt-2 rounded-lg border border-border/60 bg-muted/20 p-2">
                <p className="text-[10px] font-bold text-foreground">{turn.rule.title}</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">{turn.rule.instructions}</p>
                {turn.saved ? (
                  <p className="mt-1 flex items-center gap-1 text-[10px] font-bold text-success">
                    <CheckCircle2 className="size-3" /> اتحفظت كتدريب
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSaveRule(turn)}
                    disabled={savingTurnId === turn.id}
                    className="mt-1.5 rounded-md bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary transition active:scale-[0.97] disabled:opacity-50"
                  >
                    {savingTurnId === turn.id ? 'جاري الحفظ…' : 'احفظها كتدريب'}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {error && (
        <p className="shrink-0 border-t border-border/50 px-3 py-1.5 text-[10px] font-bold text-destructive">
          {error}
        </p>
      )}

      <div className="shrink-0 border-t border-border/50 p-2">
        {canCommand && (
          <div className="mb-1.5 flex gap-1">
            {(['coach', 'command'] as const).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setMode(option)}
                className={`rounded-md px-2 py-1 text-[10px] font-bold transition active:scale-[0.97] ${
                  mode === option
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {option === 'coach'
                  ? isArabic
                    ? 'تصحيح'
                    : 'Coach'
                  : isArabic
                    ? 'نفّذ طلب'
                    : 'Command'}
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-1.5">
          <textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
            rows={1}
            placeholder={
              mode === 'command'
                ? isArabic
                  ? 'اطلب من الأيجنت ينفّذ حاجة في المحادثة دي…'
                  : 'Ask the agent to act on this conversation…'
                : isArabic
                  ? 'صحّح الأيجنت…'
                  : 'Correct the agent…'
            }
            className="max-h-24 min-h-8 flex-1 resize-none rounded-lg border border-border/70 bg-background px-2 py-1.5 text-[11px] text-foreground outline-none focus:border-primary/60"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            className="rounded-lg bg-primary p-2 text-primary-foreground transition active:scale-[0.97] disabled:opacity-40"
            aria-label={isArabic ? 'إرسال' : 'Send'}
          >
            {sending ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => void handleEvaluate()}
            disabled={evaluating}
            className="rounded-lg border border-border/70 p-2 text-muted-foreground transition active:scale-[0.97] hover:text-foreground disabled:opacity-40"
            aria-label={isArabic ? 'أعد التقييم' : 'Re-evaluate'}
          >
            <RefreshCw className={`size-3.5 ${evaluating ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  );
};

export default AgentCoachPanel;
