import React from 'react';
import { cn } from '@/lib/cn';

export interface DiffToken {
  text: string;
  kind: 'same' | 'removed' | 'added';
}

/**
 * Lightweight word-level prefix/suffix diff for Arabic & English memory/rule changes.
 * Highlights the exact changed middle span while preserving untouched context words.
 */
export function computeWordDiff(before: string, after: string): { beforeTokens: DiffToken[]; afterTokens: DiffToken[] } {
  const oldWords = before.trim() ? before.trim().split(/(\s+)/) : [];
  const newWords = after.trim() ? after.trim().split(/(\s+)/) : [];

  let prefix = 0;
  const maxPrefix = Math.min(oldWords.length, newWords.length);
  while (prefix < maxPrefix && oldWords[prefix] === newWords[prefix]) {
    prefix += 1;
  }

  let suffix = 0;
  const maxSuffix = Math.min(oldWords.length - prefix, newWords.length - prefix);
  while (
    suffix < maxSuffix &&
    oldWords[oldWords.length - 1 - suffix] === newWords[newWords.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  const beforeTokens: DiffToken[] = [];
  const afterTokens: DiffToken[] = [];

  if (prefix > 0) {
    const sharedStart = oldWords.slice(0, prefix).join('');
    beforeTokens.push({ text: sharedStart, kind: 'same' });
    afterTokens.push({ text: sharedStart, kind: 'same' });
  }

  const oldMid = oldWords.slice(prefix, oldWords.length - suffix).join('');
  const newMid = newWords.slice(prefix, newWords.length - suffix).join('');
  if (oldMid) beforeTokens.push({ text: oldMid, kind: 'removed' });
  if (newMid) afterTokens.push({ text: newMid, kind: 'added' });

  if (suffix > 0) {
    const sharedEnd = oldWords.slice(oldWords.length - suffix).join('');
    beforeTokens.push({ text: sharedEnd, kind: 'same' });
    afterTokens.push({ text: sharedEnd, kind: 'same' });
  }

  return { beforeTokens, afterTokens };
}

export interface MemoryDiffBlockProps {
  before?: string | null;
  after: string;
  className?: string;
}

/** Displays a surgical Before / After diff for staged memory updates and learned rules. */
export const MemoryDiffBlock: React.FC<MemoryDiffBlockProps> = ({ before, after, className }) => {
  const prev = (before ?? '').trim();
  const next = after.trim();
  if (!prev || prev === next) {
    return (
      <div
        data-testid="memory-diff-add"
        className={cn('rounded-lg border-s-2 border-petrol bg-petrol-tint/40 px-3 py-2 text-sm leading-relaxed text-foreground', className)}
      >
        <div className="mb-1 text-[11px] font-semibold text-petrol">النص المقترح للحفظ</div>
        <p className="whitespace-pre-wrap break-words">{next}</p>
      </div>
    );
  }

  const { beforeTokens, afterTokens } = computeWordDiff(prev, next);

  return (
    <div className={cn('space-y-2', className)} data-testid="memory-diff-pair">
      <div
        data-testid="memory-diff-before"
        className="rounded-lg border-s-2 border-destructive/70 bg-destructive/5 px-3 py-2 text-sm leading-relaxed text-foreground"
      >
        <div className="mb-1 text-[11px] font-semibold text-destructive">قبل التعديل</div>
        <p className="whitespace-pre-wrap break-words">
          {beforeTokens.map((tok, i) =>
            tok.kind === 'removed' ? (
              <mark
                key={i}
                className="rounded bg-destructive/15 px-0.5 text-destructive line-through decoration-destructive/70"
              >
                {tok.text}
              </mark>
            ) : (
              <React.Fragment key={i}>{tok.text}</React.Fragment>
            ),
          )}
        </p>
      </div>

      <div
        data-testid="memory-diff-after"
        className="rounded-lg border-s-2 border-petrol bg-petrol-tint/50 px-3 py-2 text-sm leading-relaxed text-foreground"
      >
        <div className="mb-1 text-[11px] font-semibold text-petrol">بعد التعديل</div>
        <p className="whitespace-pre-wrap break-words">
          {afterTokens.map((tok, i) =>
            tok.kind === 'added' ? (
              <mark key={i} className="rounded bg-petrol/15 px-0.5 font-medium text-petrol">
                {tok.text}
              </mark>
            ) : (
              <React.Fragment key={i}>{tok.text}</React.Fragment>
            ),
          )}
        </p>
      </div>
    </div>
  );
};
