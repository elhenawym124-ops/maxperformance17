import { useState } from 'react';
import { PaperAirplaneIcon } from '@heroicons/react/24/outline';

interface ReplyComposerProps {
  disabled: boolean;
  disabledHint: string | null;
  sending: boolean;
  onSend: (text: string) => Promise<boolean>;
}

export function ReplyComposer({ disabled, disabledHint, sending, onSend }: ReplyComposerProps) {
  const [text, setText] = useState('');

  const submit = async () => {
    const body = text.trim();
    if (!body || sending || disabled) return;
    const sent = await onSend(body);
    if (sent) setText('');
  };

  if (disabled) {
    return (
      <div className="border-t border-border/70 bg-muted/20 px-3.5 py-3 text-center text-xs text-muted-foreground">
        {disabledHint || 'الرد غير متاح لهذه المحادثة'}
      </div>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="flex items-end gap-2 border-t border-border/70 bg-card p-2.5"
    >
      <textarea
        rows={2}
        data-testid="reply-input"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void submit();
          }
        }}
        placeholder="اكتب الرد لشركة الشحن…"
        aria-label="نص الرد"
        className="max-h-32 min-h-9 flex-1 resize-none rounded-lg border border-border/70 bg-background px-3 py-2 text-[13px] text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus:border-primary/60 focus:ring-2 focus:ring-primary/25"
      />
      <button
        type="submit"
        data-testid="reply-send"
        disabled={sending || !text.trim()}
        className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
      >
        <PaperAirplaneIcon className="size-4 rotate-180" aria-hidden="true" />
        {sending ? 'جاري الإرسال…' : 'إرسال'}
      </button>
    </form>
  );
}
