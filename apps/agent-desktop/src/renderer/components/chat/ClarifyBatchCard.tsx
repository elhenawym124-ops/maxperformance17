import React, { useState } from 'react';
import { Check, HelpCircle, Send, X } from 'lucide-react';
import type { ClarifyBatchPayload } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export interface ClarifyBatchCardProps {
  batch: ClarifyBatchPayload;
  sending?: boolean;
  onSubmit: (formattedReply: string) => void;
  onDismiss: () => void;
}

export function formatClarifyAnswers(
  batch: ClarifyBatchPayload,
  selected: Record<string, string[]>,
  custom: Record<string, string>,
): string {
  const lines = [`إجاباتي على «${batch.title}»:`];
  batch.questions.forEach((q, idx) => {
    const picks = selected[q.id] ?? [];
    const free = (custom[q.id] ?? '').trim();
    const parts = [...picks, ...(free ? [free] : [])];
    const answer = parts.length > 0 ? parts.join('، ') : 'بحسب تقديرك الأنسب';
    lines.push(`${idx + 1}. ${q.question} ← ${answer}`);
  });
  return lines.join('\n');
}

export const ClarifyBatchCard: React.FC<ClarifyBatchCardProps> = ({
  batch,
  sending = false,
  onSubmit,
  onDismiss,
}) => {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [custom, setCustom] = useState<Record<string, string>>({});

  const toggleChoice = (qid: string, choice: string, multi: boolean) => {
    setSelected((prev) => {
      const cur = prev[qid] ?? [];
      if (!multi) {
        return { ...prev, [qid]: cur[0] === choice ? [] : [choice] };
      }
      return {
        ...prev,
        [qid]: cur.includes(choice) ? cur.filter((c) => c !== choice) : [...cur, choice],
      };
    });
  };

  const answeredCount = batch.questions.filter(
    (q) => (selected[q.id]?.length ?? 0) > 0 || Boolean((custom[q.id] ?? '').trim()),
  ).length;

  return (
    <div
      data-testid="clarify-batch-card"
      className="mb-2 overflow-hidden rounded-xl border border-petrol/35 bg-card shadow-sm"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-petrol-tint/40 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <HelpCircle className="size-4 shrink-0 text-petrol" />
          <span className="truncate text-[13px] font-semibold text-foreground">{batch.title}</span>
          <span className="shrink-0 rounded-full bg-card px-2 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {answeredCount}/{batch.questions.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="إغلاق أسئلة التوضيح"
          className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="max-h-64 space-y-3 overflow-y-auto px-3.5 py-3">
        {batch.questions.map((q, idx) => {
          const picks = selected[q.id] ?? [];
          const hasChoices = Array.isArray(q.choices) && q.choices.length > 0;
          return (
            <div key={q.id} className="space-y-1.5">
              <div className="text-[12.5px] font-medium text-foreground">
                <span className="me-1 font-mono text-[11.5px] tabular-nums text-petrol">{idx + 1}.</span>
                {q.question}
                {q.multi_select && <span className="ms-1.5 text-[11px] font-normal text-muted-foreground">(اختيار متعدد)</span>}
              </div>
              {hasChoices && (
                <div className="flex flex-wrap gap-1.5">
                  {q.choices!.map((choice) => {
                    const active = picks.includes(choice);
                    return (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => toggleChoice(q.id, choice, Boolean(q.multi_select))}
                        aria-pressed={active}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                          active
                            ? 'border-petrol bg-petrol text-on-petrol font-medium'
                            : 'border-border bg-surface text-foreground hover:border-petrol/50 hover:bg-petrol-tint/40',
                        )}
                      >
                        {active && <Check className="size-3" />}
                        <span>{choice}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <input
                type="text"
                value={custom[q.id] ?? ''}
                onChange={(e) => setCustom((prev) => ({ ...prev, [q.id]: e.target.value }))}
                placeholder={hasChoices ? 'أو اكتب إجابة مخصصة (اختياري)…' : 'اكتب إجابتك هنا…'}
                aria-label={`إجابة السؤال ${idx + 1}`}
                className="h-8 w-full rounded-lg border border-border/80 bg-surface px-2.5 text-[12.5px] text-foreground outline-none focus:border-petrol"
              />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border/60 bg-surface-subtle/50 px-3.5 py-2">
        <Button size="sm" variant="ghost" onClick={onDismiss}>
          تخطي
        </Button>
        <Button
          size="sm"
          disabled={sending || answeredCount === 0}
          data-testid="clarify-submit-btn"
          onClick={() => onSubmit(formatClarifyAnswers(batch, selected, custom))}
        >
          <Send className="size-3.5" />
          إرسال الإجابات ({answeredCount})
        </Button>
      </div>
    </div>
  );
};
