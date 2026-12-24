import React, { useEffect, useState } from 'react';
import { Bell, Copy, Minus, Moon, Search, Square, Sun, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import type { ThemeMode } from '@/lib/theme';
import { bridge } from '@/lib/desktopTransport';

export interface TitleBarProps {
  agentName: string | null;
  pendingApprovals: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenApprovals: () => void;
}

const CONTROL =
  'inline-flex h-9 w-11 items-center justify-center text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground active:scale-95';

/** Frameless window chrome: agent name, search, approvals, theme and the window controls. */
export const TitleBar: React.FC<TitleBarProps> = ({
  agentName,
  pendingApprovals,
  theme,
  onToggleTheme,
  onOpenSearch,
  onOpenApprovals,
}) => {
  const [maximized, setMaximized] = useState(false);
  const api = bridge();

  useEffect(() => {
    const sync = () => void api.window.isMaximized().then(setMaximized);
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [api]);

  return (
    <header className="app-drag flex h-9 shrink-0 items-center gap-2 border-b border-border/70 bg-surface px-2 select-none">
      <span className="min-w-0 truncate ps-1 text-xs font-semibold text-foreground" dir="auto">
        {agentName || 'MaxP Agent Studio'}
      </span>

      <button
        type="button"
        onClick={onOpenSearch}
        aria-label="بحث وأوامر"
        className="app-no-drag ms-auto inline-flex h-6 items-center gap-2 rounded-md border border-border/70 bg-surface-subtle px-2 text-[11px] text-muted-foreground transition-colors cursor-pointer hover:border-border hover:text-foreground active:scale-[0.97]"
      >
        <Search className="size-3" />
        <span>بحث</span>
        <kbd className="rounded border border-border/70 bg-card px-1 font-mono text-[10px] text-muted-foreground">Ctrl K</kbd>
      </button>

      <button
        type="button"
        onClick={onOpenApprovals}
        aria-label={pendingApprovals > 0 ? `موافقات بانتظارك: ${pendingApprovals}` : 'الموافقات'}
        className="app-no-drag relative inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground active:scale-95"
      >
        <Bell className="size-4" />
        {pendingApprovals > 0 && (
          <span className="absolute -end-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-persimmon-ink px-1 font-mono text-[10px] font-semibold tabular-nums text-on-persimmon">
            {pendingApprovals > 9 ? '9+' : pendingApprovals}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الداكن'}
        className="app-no-drag inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground active:scale-95"
      >
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>

      <div className="app-no-drag flex items-center border-s border-border/70">
        <button type="button" aria-label="تصغير" className={CONTROL} onClick={() => void api.window.minimize()}>
          <Minus className="size-3.5" />
        </button>
        <button
          type="button"
          aria-label={maximized ? 'استعادة' : 'تكبير'}
          className={CONTROL}
          onClick={() => void api.window.toggleMaximize().then(setMaximized)}
        >
          {maximized ? <Copy className="size-3" /> : <Square className="size-3" />}
        </button>
        <button
          type="button"
          aria-label="إغلاق النافذة"
          className={cn(CONTROL, 'hover:bg-destructive hover:text-destructive-foreground')}
          onClick={() => void api.window.close()}
        >
          <X className="size-3.5" />
        </button>
      </div>
    </header>
  );
};
