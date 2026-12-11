import React from 'react';
import { Loader2, Send, Sparkles } from 'lucide-react';

import type { AiReplyBusy } from './useAiReplyAssist';

export interface AiReplyActionsProps {
  busy: AiReplyBusy;
  onGenerateDraft: () => void;
  onGenerateAndSend: () => void;
  /** Hide the one-click send (e.g. channel window closed or no send permission). */
  hideSend?: boolean;
  disabled?: boolean;
  className?: string;
  error?: string | null;
}

const baseButton =
  'inline-flex items-center justify-center rounded-md p-1.5 text-muted-foreground transition hover:bg-muted/60 hover:text-foreground active:scale-95 disabled:cursor-not-allowed disabled:opacity-40';

/**
 * Generate / generate-and-send controls, shared by every chat surface.
 * Kept presentational: the calling page owns thread ids and refresh behaviour.
 */
export const AiReplyActions: React.FC<AiReplyActionsProps> = ({
  busy,
  onGenerateDraft,
  onGenerateAndSend,
  hideSend = false,
  disabled = false,
  className = '',
  error = null,
}) => {
  const isBusy = busy !== null;

  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button
        type="button"
        className={baseButton}
        aria-label="توليد رد بالذكاء الاصطناعي"
        title={error || 'توليد رد بالذكاء الاصطناعي'}
        disabled={disabled || isBusy}
        onClick={onGenerateDraft}
      >
        {busy === 'draft' ? (
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
        )}
      </button>

      {hideSend ? null : (
        <button
          type="button"
          className={baseButton}
          aria-label="توليد وإرسال الرد"
          title={error || 'توليد وإرسال الرد'}
          disabled={disabled || isBusy}
          onClick={onGenerateAndSend}
        >
          {busy === 'send' ? (
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-3.5 text-success" aria-hidden="true" />
          )}
        </button>
      )}

      {error ? (
        <span role="alert" className="max-w-[220px] truncate text-[11px] text-destructive" title={error}>
          {error}
        </span>
      ) : null}
    </div>
  );
};

export default AiReplyActions;
