import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Trash2 } from 'lucide-react';
import { relativeAr } from '@/components/chat';
import type { TrayNotification } from '@/hooks/useNotifications';
import { cn } from '@/lib/cn';

export interface NotificationsTrayProps {
  items: TrayNotification[];
  unreadCount: number;
  onSelect: (item: TrayNotification) => void;
  onMarkAllRead: () => void;
  onClear: () => void;
}

export const NotificationsTray: React.FC<NotificationsTrayProps> = ({
  items,
  unreadCount,
  onSelect,
  onMarkAllRead,
  onClear,
}) => {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="app-no-drag relative flex items-center">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={unreadCount > 0 ? `الإشعارات (${unreadCount} غير مقروء)` : 'الإشعارات'}
        aria-expanded={open}
        title="الإشعارات"
        className={cn(
          'relative inline-flex h-11 w-10 items-center justify-center text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground',
          open && 'bg-surface-hover text-foreground',
        )}
      >
        <Bell className="size-4" />
        {unreadCount > 0 && (
          <span className="absolute end-1.5 top-2 min-w-[15px] rounded-full bg-persimmon-ink px-1 text-center font-mono text-[10px] font-semibold leading-[15px] tabular-nums text-on-persimmon">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="درج الإشعارات"
          dir="rtl"
          className="absolute end-0 top-11 z-50 flex max-h-[420px] w-[340px] flex-col overflow-hidden rounded-xl border border-border/70 bg-popover shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-border/60 px-3.5 py-2.5">
            <span className="text-[13px] font-semibold text-foreground">
              الإشعارات {unreadCount > 0 && <span className="font-mono text-xs text-petrol tabular-nums">({unreadCount})</span>}
            </span>
            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  title="تحديد الكل كمقروء"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
                >
                  <CheckCheck className="size-3.5" />
                  قراءة الكل
                </button>
              )}
              {items.length > 0 && (
                <button
                  type="button"
                  onClick={onClear}
                  title="مسح الإشعارات"
                  aria-label="مسح الإشعارات"
                  className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-[13px] text-muted-foreground">لا توجد إشعارات جديدة.</p>
            ) : (
              <ul className="divide-y divide-border/50">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full flex-col gap-0.5 px-3.5 py-2.5 text-start transition-colors cursor-pointer hover:bg-surface-hover',
                        !item.read && 'bg-petrol-tint/50',
                      )}
                    >
                      <span className="flex items-center gap-2">
                        {!item.read && <span className="size-1.5 shrink-0 rounded-full bg-petrol" aria-hidden="true" />}
                        <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">{item.title}</span>
                        <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                          {relativeAr(item.at)}
                        </span>
                      </span>
                      {item.body && <span className="line-clamp-2 text-[12px] text-muted-foreground">{item.body}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
