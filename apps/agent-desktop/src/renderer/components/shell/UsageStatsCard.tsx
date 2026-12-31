import React, { useEffect, useState } from 'react';
import { Coins, ExternalLink } from 'lucide-react';
import type { AiCreditsSummary } from '@shared/contract';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

export interface UsageStatsCardProps {
  serverUrl: string;
  companyId: string;
}

/**
 * Compact AI credits & daily usage card anchored above the sidebar footer (Hermes usage-stats-card inspired).
 */
export const UsageStatsCard: React.FC<UsageStatsCardProps> = ({ serverUrl, companyId }) => {
  const [credits, setCredits] = useState<AiCreditsSummary | null>(null);

  useEffect(() => {
    let alive = true;
    const getCredits = window.electronAPI?.control?.getCredits;
    if (!getCredits) return;
    void getCredits()
      .then((res) => {
        if (alive && res.success) setCredits(res.credits);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [companyId]);

  if (!credits) return null;

  const pct =
    credits.dailyLimit && credits.dailyLimit > 0
      ? Math.min(100, Math.round((credits.usedToday / credits.dailyLimit) * 100))
      : null;

  return (
    <div className="mx-2 mb-1.5 rounded-xl border border-border/70 bg-frame-stage/80 p-2.5 text-[11.5px]">
      <div className="flex items-center justify-between gap-2">
        <span className={cn('inline-flex items-center gap-1.5 font-medium', credits.lowBalance ? 'text-persimmon-ink' : 'text-foreground')}>
          <Coins className={cn('size-3.5', credits.lowBalance ? 'text-persimmon-ink' : 'text-petrol')} />
          <span>رصيد الذكاء</span>
        </span>
        <span dir="ltr" className="font-mono text-[12px] font-semibold tabular-nums text-foreground">
          {credits.balance.toLocaleString('en-US')}
        </span>
      </div>
      {pct !== null && (
        <div className="mt-1.5 space-y-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn('h-full rounded-full transition-all', pct >= 85 ? 'bg-persimmon' : 'bg-petrol')}
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[10.5px] text-muted-foreground">
            <span>استهلاك اليوم</span>
            <span dir="ltr" className="font-mono tabular-nums">
              {credits.usedToday.toLocaleString('en-US')} / {credits.dailyLimit?.toLocaleString('en-US')}
            </span>
          </div>
        </div>
      )}
      {credits.lowBalance && (
        <button
          type="button"
          onClick={() => void bridge().os.openExternal(`${serverUrl.replace(/\/$/, '')}/settings/billing`)}
          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-persimmon-ink hover:underline cursor-pointer"
        >
          <span>شحن الرصيد</span>
          <ExternalLink className="size-3" />
        </button>
      )}
    </div>
  );
};
