import React, { useEffect, useRef, useState } from 'react';
import { Film, Gauge } from 'lucide-react';
import type { AiCreditsSummary } from '@shared/contract';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface CreditsPopoverProps {
  serverUrl: string;
}

/** Compact header popover surfacing remaining AI credits, daily usage, and direct AI Video Studio access. */
export const CreditsPopover: React.FC<CreditsPopoverProps> = ({ serverUrl }) => {
  const [open, setOpen] = useState(false);
  const [credits, setCredits] = useState<AiCreditsSummary | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const getCredits = window.electronAPI?.control?.getCredits;
    if (!getCredits) return;
    let alive = true;
    void getCredits()
      .then((res) => {
        if (alive && res.success) setCredits(res.credits);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!credits) return null;

  const pct =
    credits.dailyLimit && credits.dailyLimit > 0
      ? Math.min(100, Math.round((credits.usedToday / credits.dailyLimit) * 100))
      : null;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="الرصيد والسياق"
        aria-expanded={open}
        title="رصيد الذكاء الاصطناعي"
        className={cn(
          'inline-flex h-8 items-center gap-1 rounded-lg px-2 font-mono text-[11px] tabular-nums transition-colors cursor-pointer hover:bg-surface-hover',
          credits.lowBalance ? 'text-persimmon-ink' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <Gauge className="size-3.5" />
        <span>{credits.balance.toLocaleString('en-US')}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="تفاصيل الرصيد"
          className="absolute end-0 top-9 z-40 w-64 space-y-3 rounded-xl border border-border/70 bg-popover p-3.5 text-[12px] shadow-md"
        >
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">الرصيد المتبقي</span>
            <span className={cn('font-mono font-semibold tabular-nums', credits.lowBalance ? 'text-persimmon-ink' : 'text-foreground')}>
              {credits.balance.toLocaleString('en-US')} {credits.currency}
            </span>
          </div>

          {pct !== null && credits.dailyLimit !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span>استهلاك اليوم</span>
                <span className="font-mono tabular-nums">
                  {credits.usedToday.toLocaleString('en-US')} / {credits.dailyLimit.toLocaleString('en-US')}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-petrol transition-all" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              void bridge().os.openExternal(`${serverUrl.replace(/\/+$/, '')}/advertising/video-studio`);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-surface-subtle py-1.5 text-[12px] font-medium text-foreground hover:bg-surface-hover cursor-pointer"
          >
            <Film className="size-3.5 text-petrol" />
            فتح استوديو الفيديو AI
          </button>
        </div>
      )}
    </div>
  );
};
