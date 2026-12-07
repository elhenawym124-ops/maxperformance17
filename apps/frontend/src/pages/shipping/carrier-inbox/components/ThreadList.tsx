import { ArrowPathIcon, ChatBubbleLeftRightIcon } from '@heroicons/react/24/outline';
import type { CarrierThread } from '../types';
import { ThreadRow } from './ThreadRow';

interface ThreadListProps {
  threads: CarrierThread[];
  activeId: string | null;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  onSelect: (threadId: string) => void;
  onLoadMore: () => void;
  onRetry: () => void;
}

function SkeletonRow() {
  return (
    <div className="border-t border-border/60 px-3.5 py-3 first:border-t-0">
      <div className="flex items-center justify-between gap-3">
        <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
        <div className="h-4 w-16 animate-pulse rounded-full bg-muted" />
      </div>
      <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-muted" />
      <div className="mt-2 h-2.5 w-20 animate-pulse rounded bg-muted" />
    </div>
  );
}

export function ThreadList({
  threads,
  activeId,
  loading,
  loadingMore,
  hasMore,
  error,
  onSelect,
  onLoadMore,
  onRetry,
}: ThreadListProps) {
  if (loading) {
    return (
      <div className="flex-1 overflow-hidden" aria-busy="true" aria-label="جاري تحميل المحادثات">
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-sm text-destructive">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
        >
          <ArrowPathIcon className="size-3.5" aria-hidden="true" />
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (threads.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
        <ChatBubbleLeftRightIcon className="size-8 stroke-1 text-muted-foreground/70" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">لا توجد محادثات مطابقة</p>
      </div>
    );
  }

  return (
    <div data-testid="thread-list" className="flex-1 overflow-y-auto overscroll-contain">
      {threads.map((thread) => (
        <ThreadRow
          key={thread.id}
          thread={thread}
          active={thread.id === activeId}
          onSelect={onSelect}
        />
      ))}

      {hasMore && (
        <div className="border-t border-border/60 p-3">
          <button
            type="button"
            onClick={onLoadMore}
            disabled={loadingMore}
            className="w-full rounded-lg border border-border/70 py-2 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.99] disabled:opacity-60"
          >
            {loadingMore ? 'جاري التحميل…' : 'تحميل المزيد'}
          </button>
        </div>
      )}
    </div>
  );
}
