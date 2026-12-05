import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, RefreshCw } from 'lucide-react';
import type { ConversationReview } from './useWorkspaceReEvaluation';

export interface WorkspaceWhatsAppReEvaluationProps {
  isArabic: boolean;
  reviews: ConversationReview[];
  loading: boolean;
  running: boolean;
  error: string | null;
  onRefresh: () => void;
  onRunNow: () => void;
  onUseDraft: (text: string) => void;
}

const VERDICT_TONE: Record<string, { ar: string; en: string; className: string; text: string }> = {
  excellent: {
    ar: 'ممتاز',
    en: 'Excellent',
    className: 'border-success/30 bg-success/10 text-success',
    text: 'text-success',
  },
  good: {
    ar: 'جيد',
    en: 'Good',
    className: 'border-primary/30 bg-primary/10 text-primary',
    text: 'text-primary',
  },
  needs_improvement: {
    ar: 'يحتاج تحسين',
    en: 'Needs work',
    className: 'border-warning/40 bg-warning/10 text-warning',
    text: 'text-warning',
  },
  risky: {
    ar: 'مخاطرة',
    en: 'Risky',
    className: 'border-destructive/40 bg-destructive/10 text-destructive',
    text: 'text-destructive',
  },
};

const FALLBACK_TONE = {
  ar: 'جيد',
  en: 'Good',
  className: 'border-primary/30 bg-primary/10 text-primary',
  text: 'text-primary',
};

const TRIGGER_LABEL: Record<string, { ar: string; en: string }> = {
  message_sent: { ar: 'بعد إرسال رسالة', en: 'After message' },
  site_action: { ar: 'بعد إجراء على الطلب', en: 'After order action' },
  manual: { ar: 'تقييم يدوي', en: 'Manual' },
};

const formatTime = (value: string | null, isArabic: boolean): string => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(isArabic ? 'ar-EG' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const WorkspaceWhatsAppReEvaluation: React.FC<WorkspaceWhatsAppReEvaluationProps> = ({
  isArabic,
  reviews,
  loading,
  running,
  error,
  onRefresh,
  onRunNow,
  onUseDraft,
}) => {
  const latest = reviews[0] || null;
  const verdict = latest ? VERDICT_TONE[latest.verdict || ''] || FALLBACK_TONE : null;

  const header = (
    <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/10 px-4 py-2">
      <span className="truncate text-[11px] text-muted-foreground">
        {running
          ? isArabic
            ? 'جاري إعادة التقييم…'
            : 'Re-evaluating…'
          : latest
            ? `${TRIGGER_LABEL[latest.trigger]?.[isArabic ? 'ar' : 'en'] || latest.trigger} · ${formatTime(latest.created_at, isArabic)}`
            : isArabic
              ? 'لا يوجد تقييم بعد'
              : 'No evaluation yet'}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onRunNow}
          disabled={running}
          className="rounded-lg border border-border/70 bg-card px-2 py-1 text-[10px] font-bold text-foreground transition-all hover:bg-muted active:scale-[0.97] disabled:opacity-40"
        >
          {isArabic ? 'قيّم الآن' : 'Re-evaluate'}
        </button>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label={isArabic ? 'تحديث' : 'Refresh'}
          className="rounded-lg border border-border/70 bg-card p-1 text-muted-foreground transition-all hover:bg-muted active:scale-[0.97] disabled:opacity-40"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : undefined} />
        </button>
      </div>
    </div>
  );

  if (loading && !latest) {
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <div className="flex flex-1 items-center justify-center">
          <RefreshCw size={20} className="animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  if (!latest) {
    return (
      <div className="flex flex-1 flex-col">
        {header}
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-border/70 bg-muted/20 text-muted-foreground">
            <ClipboardCheck size={20} />
          </div>
          <p className="text-xs font-bold text-foreground">
            {isArabic ? 'لم يتم تقييم هذه المحادثة' : 'This conversation is not evaluated yet'}
          </p>
          <p className="max-w-[240px] text-[11px] text-muted-foreground">
            {isArabic
              ? 'التقييم يُسجَّل تلقائياً بعد كل رسالة تُرسل للعميل أو إجراء على الطلب.'
              : 'Recorded automatically after each message sent or order action.'}
          </p>
          {error && <p className="text-[10px] font-mono text-destructive">{error}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      {header}

      <div className="flex items-start gap-3 border-b border-border/70 px-4 py-3">
        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl border border-border/70 bg-card">
          <span className="font-mono text-lg font-bold leading-none tabular-nums text-foreground">
            {latest.score ?? '—'}
          </span>
          <span className="mt-0.5 text-[9px] text-muted-foreground">/100</span>
        </div>
        <div className="min-w-0 flex-1">
          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-bold ${verdict?.className}`}>
            {verdict ? verdict[isArabic ? 'ar' : 'en'] : latest.verdict}
          </span>
          <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-foreground">
            {latest.summary || '—'}
          </p>
        </div>
      </div>

      {latest.issues.length > 0 && (
        <section className="border-b border-border/70 px-4 py-3">
          <h4 className="text-[11px] font-bold text-muted-foreground">
            {isArabic ? 'ملاحظات' : 'Issues'}
          </h4>
          <ul className="mt-1.5 space-y-1">
            {latest.issues.map((issue, index) => (
              <li key={`issue-${index}`} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-foreground">
                <AlertTriangle size={12} className="mt-0.5 shrink-0 text-warning" />
                <span>{issue}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {latest.strengths.length > 0 && (
        <section className="border-b border-border/70 px-4 py-3">
          <h4 className="text-[11px] font-bold text-muted-foreground">
            {isArabic ? 'نقاط قوة' : 'Strengths'}
          </h4>
          <ul className="mt-1.5 space-y-1">
            {latest.strengths.map((strength, index) => (
              <li key={`strength-${index}`} className="flex items-start gap-1.5 text-[11px] leading-relaxed text-foreground">
                <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-success" />
                <span>{strength}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {latest.next_action.kind !== 'none' && latest.next_action.label && (
        <section className="border-b border-border/70 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-[11px] font-bold text-muted-foreground">
              {isArabic ? 'الخطوة التالية' : 'Next step'}
            </h4>
            <span className="text-[10px] text-muted-foreground">
              {latest.next_action.kind === 'message'
                ? isArabic
                  ? 'رسالة للعميل'
                  : 'Customer message'
                : isArabic
                  ? 'إجراء على الطلب'
                  : 'Order action'}
            </span>
          </div>
          <p className="mt-1 text-xs font-bold text-foreground">{latest.next_action.label}</p>
          {latest.next_action.draft_message && (
            <>
              <p className="mt-2 whitespace-pre-wrap rounded-lg border border-border/70 bg-muted/20 p-2.5 text-[11px] leading-relaxed text-foreground">
                {latest.next_action.draft_message}
              </p>
              <button
                type="button"
                onClick={() => onUseDraft(latest.next_action.draft_message)}
                className="mt-2 inline-flex items-center rounded-lg border border-success/30 bg-success/10 px-3 py-1 text-[11px] font-bold text-success transition-all hover:bg-success/20 active:scale-[0.97]"
              >
                {isArabic ? 'استخدم الرد' : 'Use reply'}
              </button>
            </>
          )}
        </section>
      )}

      {reviews.length > 1 && (
        <section className="px-4 py-3">
          <h4 className="text-[11px] font-bold text-muted-foreground">
            {isArabic ? 'سجل التقييمات' : 'History'}
          </h4>
          <ul className="mt-1 divide-y divide-border/70">
            {reviews.slice(1).map((review) => (
              <li key={review.id} className="flex items-center justify-between gap-2 py-1.5">
                <span className="truncate text-[11px] text-muted-foreground">
                  {TRIGGER_LABEL[review.trigger]?.[isArabic ? 'ar' : 'en'] || review.trigger}
                  {' · '}
                  <span dir="ltr">{formatTime(review.created_at, isArabic)}</span>
                </span>
                <span
                  className={`shrink-0 font-mono text-[11px] tabular-nums ${
                    (VERDICT_TONE[review.verdict || ''] || FALLBACK_TONE).text
                  }`}
                >
                  {review.score ?? '—'}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <p className="px-4 pb-3 text-[10px] font-mono text-destructive">{error}</p>
      )}
    </div>
  );
};

export default WorkspaceWhatsAppReEvaluation;
