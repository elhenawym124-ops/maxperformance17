import React, { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

const CONTROL =
  'inline-flex h-11 w-11 items-center justify-center text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground';

/** The frameless window's top edge: drags the window, and carries the open conversations beside its controls. */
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
    <header className="app-drag flex h-11 shrink-0 bg-canvas shadow-[inset_0_-1px_0_var(--border)] select-none">
      <div className="flex min-w-0 flex-1">{children}</div>
      {trailing}
      <div className="app-no-drag flex items-center">
        <button type="button" aria-label="تصغير" className={CONTROL} onClick={() => void frame.minimize()}>
          <Minus className="size-4" />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'استعادة' : 'تكبير'}
          className={CONTROL}
          onClick={() => void frame.toggleMaximize().then(setMaximized)}
        >
          {maximized ? <Copy className="size-3.5" /> : <Square className="size-3.5" />}
        </button>
        <button
          type="button"
          aria-label="إغلاق النافذة"
          className={cn(CONTROL, 'hover:bg-destructive hover:text-destructive-foreground')}
          onClick={() => void frame.close()}
        >
          <X className="size-4" />
        </button>
      </div>
    </header>
  );
};

/** A screen's own title, under the window's edge. */
export const PageHeader: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex h-14 shrink-0 items-center gap-2 border-b border-border/70 px-6">{children}</div>
);
