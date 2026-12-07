import { ClockIcon } from '@heroicons/react/24/outline';
import type { CarrierThread } from '../types';
import { providerLabel, relativeTime } from '../format';
import { StatusPill } from './StatusPill';

interface ThreadRowProps {
  thread: CarrierThread;
  active: boolean;
  onSelect: (threadId: string) => void;
}

export function ThreadRow({ thread, active, onSelect }: ThreadRowProps) {
  const isDemo = thread.providerKey === 'DEMO';

  return (
    <button
      type="button"
      data-testid="thread-row"
      data-thread-id={thread.id}
      onClick={() => onSelect(thread.id)}
      className={`block w-full border-t border-border/60 px-3.5 py-3 text-start transition-colors first:border-t-0 ${
        active ? 'bg-primary/[0.07]' : 'hover:bg-muted/40'
      }`}
      aria-current={active ? 'true' : undefined}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[13px] font-semibold tabular-nums text-foreground">
          {thread.code || thread.externalId}
        </span>
        <StatusPill status={thread.status} />
      </div>

      <p className="mt-1 line-clamp-1 text-[13px] text-foreground/80">
        {thread.subject || 'بدون موضوع'}
      </p>

      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <span
            className={`truncate rounded px-1.5 py-0.5 text-[10px] font-medium ${
              isDemo ? 'bg-warning/15 text-warning' : 'bg-muted text-muted-foreground'
            }`}
          >
            {providerLabel(thread.providerKey)}
          </span>
          <ClockIcon className="size-3 shrink-0" aria-hidden="true" />
          <span className="tabular-nums">{relativeTime(thread.lastMessageAt)}</span>
        </span>

        {thread.unreadCount > 0 && (
          <span className="min-w-5 rounded-full bg-primary px-1.5 text-center text-[10px] font-bold leading-5 text-primary-foreground tabular-nums">
            {thread.unreadCount}
          </span>
        )}
      </div>
    </button>
  );
}
