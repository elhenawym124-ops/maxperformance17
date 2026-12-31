import React, { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

const CONTROL =
  'instant-hover inline-flex h-10 w-10 items-center justify-center text-muted-foreground cursor-pointer hover:bg-surface-hover hover:text-foreground';

/** The frameless window's top edge inside the floating workspace frame: drags the window and hosts tabs + window controls. */
export const ShellHeader: React.FC<{ children?: React.ReactNode; trailing?: React.ReactNode }> = ({ children, trailing }) => {
  const [maximized, setMaximized] = useState(false);
  const { window: frame } = bridge();

  useEffect(() => {
    const sync = () => void frame.isMaximized().then(setMaximized);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [frame]);

  return (
    <header className="app-drag flex h-10 shrink-0 bg-frame-stage/95 shadow-[inset_0_-1px_0_var(--border)] select-none">
      <div className="flex min-w-0 flex-1">{children}</div>
      {trailing}
      <div className="app-no-drag flex items-center">
        <button type="button" aria-label="تصغير" className={CONTROL} onClick={() => void frame.minimize()}>
          <Minus className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'استعادة' : 'تكبير'}
          className={CONTROL}
          onClick={() => void frame.toggleMaximize().then(setMaximized)}
        >
          {maximized ? <Copy className="size-3.5" /> : <Square className="size-3" />}
        </button>
        <button
          type="button"
          aria-label="إغلاق النافذة"
          className={cn(CONTROL, 'hover:bg-destructive hover:text-destructive-foreground')}
          onClick={() => void frame.close()}
        >
          <X className="size-3.5" />
        </button>
      </div>
    </header>
  );
};

/** A screen's own title, under the window's edge. */
export const PageHeader: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-13 shrink-0 items-center gap-2 border-b border-border/70 px-6">{children}</div>
);
