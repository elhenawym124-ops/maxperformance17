import React, { useCallback, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, RefreshCw, Send, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { apiClient } from '@/services/apiClient';
import type { Contact, Message } from '../../../../hooks/useWhatsAppQueries';

const REVIEW_ENDPOINT = '/proxy/ai-service/agents/re-evaluate';
const COACH_ENDPOINT = '/proxy/ai-service/agents/re-evaluate/coach';
const LEARN_ENDPOINT = '/proxy/ai-service/agents/re-evaluate/learn';
const MAX_TRANSCRIPT = 12;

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

interface ChatRightPanelCoachTabProps {
  contact: Contact | null;
  messages: Message[];
  isArabic: boolean;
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
  POTENTIAL_INJECTION_DETECTED: 'الرسالة مرفوضة',
};

export const ChatRightPanelCoachTab: React.FC<ChatRightPanelCoachTabProps> = ({
  contact,
  messages,
  isArabic,
}) => {
  const [review, setReview] = useState<ConversationReview | null>(null);
  const [coverage, setCoverage] = useState<{ total: number; included: number } | null>(null);
  const [aiTurns, setAiTurns] = useState<number | null>(null);
  const [turns, setTurns] = useState<CoachTurn[]>([]);
  const [input, setInput] = useState('');
  const [evaluating, setEvaluating] = useState(false);
  const [sending, setSending] = useState(false);
  const [savingTurnId, setSavingTurnId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const threadId = contact?.jid || contact?.id || '';
  const customerName = contact?.customer
    ? `${contact.customer.firstName || ''} ${contact.customer.lastName || ''}`.trim()
    : contact?.name || contact?.pushName || '';

  const transcript = useMemo(
    () =>
      messages
        .slice(-MAX_TRANSCRIPT)
        .filter((message) => typeof message.content === 'string' && message.content.trim())
        .map((message) => ({
          role: message.fromMe ? ('agent' as const) : ('customer' as const),
          text: (message.content || '').trim().slice(0, 2000),
          at: message.timestamp || null,
        })),
    [messages],
  );

  const orderContext = useMemo(
    () => ({
      channel: 'whatsapp',
      customerName,
      phone: contact?.jid?.split('@')[0] || '',
      customerStatus: contact?.customer?.status || null,
      unreadCount: contact?.unreadCount ?? null,
    }),
    [contact, customerName],
  );

  const pushTurn = useCallback((turn: Omit<CoachTurn, 'id'>) => {
    setTurns((prev) => [...prev, { ...turn, id: `${turn.role}-${Date.now()}-${prev.length}` }]);
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }));
  }, []);

  const handleEvaluate = useCallback(async () => {
    if (!threadId) return;
    setEvaluating(true);
    setError(null);
    try {
      const response = await apiClient.post<ReviewResponse>(REVIEW_ENDPOINT, {
        threadId,
        sessionId: contact?.sessionId || null,
        scope: 'ai',
        trigger: 'manual',
        activityLabel: isArabic ? 'تقييم من شات العميل' : 'Inbox evaluation',
        messages: transcript,
        orderContext,
      });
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
        setError(String(response.data?.error || 'REVIEW_FAILED'));
      }
    } catch {
      setError('REVIEW_FAILED');
    } finally {
      setEvaluating(false);
    }
  }, [threadId, contact?.sessionId, transcript, orderContext, isArabic, pushTurn]);

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || sending || !threadId) return;
    const history = turns.map((turn) => ({ role: turn.role, text: turn.text }));
    setInput('');
    setSending(true);
    setError(null);
    pushTurn({ role: 'merchant', text });
    try {
      const response = await apiClient.post<CoachResponse>(COACH_ENDPOINT, {
        threadId,
        sessionId: contact?.sessionId || null,
        message: text,
        messages: transcript,
        history,
        review,
        orderContext,
      });
      const data = response.data?.data;
      if (response.data?.success && data?.reply) {
        pushTurn({ role: 'agent', text: data.reply, rule: data.proposed_rule || null });
      } else {
        setError(String(response.data?.error || 'COACH_FAILED'));
      }
    } catch {
      setError('COACH_FAILED');
    } finally {
      setSending(false);
    }
  }, [input, sending, threadId, contact?.sessionId, turns, transcript, review, orderContext, pushTurn]);

  const handleSaveRule = useCallback(
    async (turn: CoachTurn) => {
      if (!turn.rule || !threadId || savingTurnId) return;
      setSavingTurnId(turn.id);
      try {
        const response = await apiClient.post<LearnResponse>(LEARN_ENDPOINT, {
          threadId,
          title: turn.rule.title,
          instructions: turn.rule.instructions,
          category: turn.rule.category,
          reviewId: review?.id || null,
        });
        if (response.data?.success) {
          setTurns((prev) =>
            prev.map((row) => (row.id === turn.id ? { ...row, saved: true } : row)),
          );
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
    [threadId, savingTurnId, review, isArabic],
  );

  if (!contact) {
    return (
      <div className="p-4 text-center text-xs text-muted-foreground">
        اختر محادثة أولاً
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {review && (
        <div className="shrink-0 border-b border-border/50 px-3 py-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-foreground">
              {VERDICT_LABEL[review.verdict || ''] || review.verdict || '—'}
            </span>
            <span
              className={`font-mono text-sm font-bold tabular-nums ${verdictTone(review.verdict)}`}
            >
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
            <p className="text-xs font-bold text-foreground">
              {isArabic ? 'قيّم المحادثة وصحّح الأيجنت' : 'Evaluate and coach the agent'}
            </p>
            <button
              type="button"
              onClick={() => void handleEvaluate()}
              className="mt-1 rounded-lg border border-primary/30 bg-primary/10 px-3 py-1.5 text-[11px] font-bold text-primary transition-all hover:bg-primary/20 active:scale-[0.97]"
            >
              {isArabic ? 'ابدأ التقييم' : 'Start evaluation'}
            </button>
          </div>
        )}

        {evaluating && (
          <div className="flex items-center justify-center gap-2 py-4 text-[11px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            <span>{isArabic ? 'جاري التقييم…' : 'Evaluating…'}</span>
          </div>
        )}

        {turns.map((turn) => (
          <div
            key={turn.id}
            className={`flex flex-col ${turn.role === 'merchant' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                turn.role === 'merchant'
                  ? 'rounded-ee-xs bg-primary text-primary-foreground'
                  : 'rounded-es-xs border border-border/60 bg-card text-foreground'
              }`}
            >
              {turn.text}
            </div>

            {turn.rule && (
              <div className="mt-1.5 w-full rounded-xl border border-border/60 bg-muted/20 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold text-foreground">{turn.rule.title}</p>
                  <span className="shrink-0 font-mono text-[9px] text-muted-foreground">
                    {turn.rule.category}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                  {turn.rule.instructions}
                </p>
                {turn.saved ? (
                  <span className="mt-1.5 inline-flex items-center gap-1 text-[10px] font-bold text-success">
                    <CheckCircle2 className="size-3" />
                    {isArabic ? 'اتحفظت كتدريب' : 'Saved as training'}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSaveRule(turn)}
                    disabled={savingTurnId === turn.id}
                    className="mt-1.5 inline-flex items-center gap-1 rounded-lg border border-success/30 bg-success/10 px-2 py-1 text-[10px] font-bold text-success transition-all hover:bg-success/20 active:scale-[0.97] disabled:opacity-50"
                  >
                    {savingTurnId === turn.id ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <CheckCircle2 className="size-3" />
                    )}
                    {isArabic ? 'احفظها كتدريب' : 'Save as training'}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}

        {error && (
          <p className="text-center text-[10px] text-destructive">{ERROR_TEXT[error] || error}</p>
        )}
        <div ref={endRef} />
      </div>

      <div className="shrink-0 border-t border-border/50 p-2">
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => void handleEvaluate()}
            disabled={evaluating}
            className="mb-1.5 inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
          >
            <RefreshCw className={`size-3 ${evaluating ? 'animate-spin' : ''}`} />
            {isArabic ? 'أعد التقييم' : 'Re-evaluate'}
          </button>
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
            rows={2}
            placeholder={isArabic ? 'صحّح الأيجنت…' : 'Correct the agent…'}
            className="flex-1 resize-none rounded-xl border border-border/60 bg-background p-2 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/20"
          />
          <button
            type="button"
            onClick={() => void handleSend()}
            disabled={sending || !input.trim()}
            className="inline-flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-all active:scale-[0.97] disabled:opacity-40"
            aria-label={isArabic ? 'إرسال' : 'Send'}
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4 rtl:rotate-180" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ChatRightPanelCoachTab;
