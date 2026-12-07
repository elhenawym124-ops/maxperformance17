import type { CarrierMessage } from '../types';
import { clockTime } from '../format';

export function MessageBubble({ message }: { message: CarrierMessage }) {
  const isInbound = message.direction === 'INBOUND';

  return (
    <div className={`flex ${isInbound ? 'justify-start' : 'justify-end'}`}>
      <div
        className={`max-w-[85%] rounded-xl border px-3 py-2 text-[13px] leading-relaxed sm:max-w-[72%] ${
          isInbound
            ? 'rounded-ss-sm border-border/70 bg-card text-foreground'
            : 'rounded-se-sm border-primary/25 bg-primary text-primary-foreground'
        }`}
      >
        <div
          className={`mb-0.5 flex items-center gap-2 text-[10px] ${
            isInbound ? 'text-muted-foreground' : 'text-primary-foreground/75'
          }`}
        >
          <span className="font-medium">
            {message.authorName || (isInbound ? 'شركة الشحن' : 'المتجر')}
          </span>
          <span className="tabular-nums">{clockTime(message.sentAt || message.createdAt)}</span>
        </div>
        <p className="whitespace-pre-wrap break-words">{message.body}</p>
      </div>
    </div>
  );
}
