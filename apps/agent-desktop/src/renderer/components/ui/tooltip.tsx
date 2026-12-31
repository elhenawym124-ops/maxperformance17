import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';

/**
 * Shared warm-hover state across all `<Tip>` instances (Hermes DESIGN.md §Tooltip timing):
 * first hover waits 200ms so sweeping across icons does not flash a trail; subsequent hovers
 * within 300ms of closing open immediately in the same frame.
 */
let lastClosedAt = 0;

export interface TipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom' | 'start' | 'end';
  children: React.ReactElement;
  className?: string;
}

const SIDE_CLASSES: Record<NonNullable<TipProps['side']>, string> = {
  top: 'bottom-full start-1/2 -translate-x-1/2 rtl:translate-x-1/2 mb-1.5',
  bottom: 'top-full start-1/2 -translate-x-1/2 rtl:translate-x-1/2 mt-1.5',
  start: 'end-full top-1/2 -translate-y-1/2 me-2',
  end: 'start-full top-1/2 -translate-y-1/2 ms-2',
};

/** Instant-warmth themed tooltip replacing slow OS `title=` attributes. */
export const Tip: React.FC<TipProps> = ({ label, shortcut, side = 'top', children, className }) => {
  const [open, setOpen] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clear = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clear, []);

  const show = () => {
    clear();
    const warm = Date.now() - lastClosedAt < 300;
    if (warm) {
      setOpen(true);
      return;
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setOpen(true);
    }, 200);
  };

  const hide = () => {
    clear();
    if (open) lastClosedAt = Date.now();
    setOpen(false);
  };

  return (
    <span
      className={cn('relative inline-flex', className)}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onPointerDown={hide}
    >
      {children}
      {open && label && (
        <span
          role="tooltip"
          className={cn(
            'surface-elevated pointer-events-none absolute z-50 flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[11.5px] font-medium text-foreground',
            SIDE_CLASSES[side],
          )}
        >
          <span>{label}</span>
          {shortcut && (
            <kbd
              dir="ltr"
              className="rounded border border-border/70 bg-muted/60 px-1 py-px font-mono text-[10px] font-normal text-muted-foreground"
            >
              {shortcut}
            </kbd>
          )}
        </span>
      )}
    </span>
  );
};
