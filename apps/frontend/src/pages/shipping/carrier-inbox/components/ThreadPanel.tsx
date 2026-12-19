import { useEffect, useRef, useState } from 'react';
import { ArrowPathIcon, ChevronRightIcon, XMarkIcon } from '@heroicons/react/24/outline';
import type { ThreadCapabilities, ThreadDetail } from '../types';
import { dayLabel, providerLabel } from '../format';
import { StatusPill } from './StatusPill';
import { OrderContextBar } from './OrderContextBar';
import { MessageBubble } from './MessageBubble';
import { ReplyComposer } from './ReplyComposer';

interface ThreadPanelProps {
  thread: ThreadDetail | null;
  capabilities: ThreadCapabilities | null;
  loading: boolean;
  error: string | null;
  sending: boolean;
  closing: boolean;
  onBack: () => void;
  onRetry: () => void;
  onCloseThread: () => void;
  onSend: (text: string) => Promise<boolean>;
}

function dayKey(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toDateString();
}

export function ThreadPanel({
  thread,
  capabilities,
  loading,
  error,
  sending,
  closing,
  onBack,
  onRetry,
  onCloseThread,
  onSend,
}: ThreadPanelProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const messageCount = thread?.messages.length ?? 0;
  const [confirmingClose, setConfirmingClose] = useState(false);

  useEffect(() => {
    setConfirmingClose(false);
  }, [thread?.id]);

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [thread?.id, messageCount]);

  if (loading && !thread) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
        <ArrowPathIcon className="size-4 animate-spin" aria-hidden="true" />
        جاري تحميل المحادثة…
      </div>
    );
  }

  if (error && !thread) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-lg border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!thread) {
    return (
      <div className="hidden flex-1 flex-col items-center justify-center gap-2 px-6 text-center md:flex">
        <p className="text-sm text-muted-foreground">اختر محادثة لعرض تفاصيلها والرد عليها</p>
      </div>
    );
  }

  const disabled = !capabilities?.canReply;
  const disabledHint =
    thread.status === 'CLOSED'
      ? 'المحادثة مغلقة'
      : capabilities?.reason === 'PROVIDER_UNSUPPORTED'
        ? 'شركة الشحن غير مربوطة برد آلي — تواصل معها من قناتها الرسمية'
        : null;
  const supportPhone =
    capabilities?.reason === 'PROVIDER_UNSUPPORTED' ? capabilities.supportContact?.phone || null : null;

  return (
    <>
      <div
        data-testid="thread-panel"
        className="flex items-center gap-2 border-b border-border/70 px-3.5 py-2.5"
      >
        <button
          type="button"
          data-testid="back-button"
          onClick={onBack}
          aria-label="رجوع إلى القائمة"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted active:scale-[0.97] md:hidden"
        >
          <ChevronRightIcon className="size-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate font-mono text-[13px] font-semibold tabular-nums text-foreground">
              {thread.code || thread.externalId}
            </h2>
            <StatusPill status={thread.status} />
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
            {providerLabel(thread.providerKey)}
            {thread.subject ? ` · ${thread.subject}` : ''}
          </p>
        </div>

        {capabilities?.canClose &&
          (confirmingClose ? (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setConfirmingClose(false);
                  onCloseThread();
                }}
                disabled={closing}
                className="rounded-lg bg-destructive px-2.5 py-1.5 text-[11px] font-medium text-destructive-foreground transition-colors hover:bg-destructive/90 active:scale-[0.97] disabled:opacity-60"
              >
                {closing ? 'جاري الإغلاق…' : 'تأكيد الإغلاق'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingClose(false)}
                className="rounded-lg border border-border/70 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted active:scale-[0.97]"
              >
                إلغاء
              </button>
            </div>
          ) : (
            <button
              type="button"
              data-testid="close-thread"
              onClick={() => setConfirmingClose(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-border/70 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted active:scale-[0.97]"
            >
              <XMarkIcon className="size-3.5" aria-hidden="true" />
              إغلاق
            </button>
          ))}
      </div>

      <OrderContextBar order={thread.order} shipment={thread.shipment} />

      <div
        ref={scrollRef}
        data-testid="message-stream"
        className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain bg-muted/[0.15] p-3.5"
        aria-live="polite"
      >
        {messageCount === 0 ? (
          <div className="flex h-full items-center justify-center text-xs text-muted-foreground">
            لا توجد رسائل في هذه المحادثة
          </div>
        ) : (
          thread.messages.map((message, index) => {
            const previous = thread.messages[index - 1];
            const showDivider = dayKey(previous?.createdAt) !== dayKey(message.createdAt);
            return (
              <div key={message.id} className="space-y-2.5">
                {showDivider && (
                  <div className="flex items-center gap-2 py-1">
                    <span className="h-px flex-1 bg-border/60" />
                    <span className="text-[10px] text-muted-foreground">
                      {dayLabel(message.sentAt || message.createdAt)}
                    </span>
                    <span className="h-px flex-1 bg-border/60" />
                  </div>
                )}
                <MessageBubble message={message} />
              </div>
            );
          })
        )}
      </div>

      {supportPhone && (
        <div
          data-testid="carrier-support-contact"
          className="flex items-center gap-2 border-t border-border/70 px-3.5 py-2 text-xs"
        >
          <span className="text-muted-foreground">دعم الشركة</span>
          <span className="font-mono tabular-nums text-foreground" dir="ltr">
            {supportPhone}
          </span>
          <a
            href={`tel:${supportPhone}`}
            className="ms-auto rounded-lg border border-border/70 px-2.5 py-1 font-medium text-foreground hover:bg-muted active:scale-[0.97]"
          >
            اتصال
          </a>
          <a
            href={`https://wa.me/${toWhatsAppNumber(supportPhone)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-border/70 px-2.5 py-1 font-medium text-foreground hover:bg-muted active:scale-[0.97]"
          >
            واتساب
          </a>
        </div>
      )}

      <ReplyComposer
        disabled={Boolean(disabled)}
        disabledHint={disabledHint}
        sending={sending}
        onSend={onSend}
      />
    </>
  );
}

/** Egyptian local numbers (01xxxxxxxxx) to the international form wa.me expects. */
function toWhatsAppNumber(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  return digits.startsWith('0') ? `2${digits}` : digits;
}
