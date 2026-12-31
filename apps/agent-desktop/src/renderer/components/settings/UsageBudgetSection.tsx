import React, { useCallback, useEffect, useState } from 'react';
import { Activity, AlertTriangle, CalendarClock, Coins, MessageSquare, RefreshCw, Users } from 'lucide-react';
import type { AgentRecord, AiCreditsSummary } from '@shared/contract';
import { Button } from '@/components/ui/button';
import type { AppState } from '@/hooks/useAppState';
import { agentTitle } from '@/lib/agentPresentation';
import { cn } from '@/lib/cn';

interface UsageBreakdown {
  credits: AiCreditsSummary | null;
  chatSessions: number;
  teamRooms: number;
  teamRuns: number;
  activeSchedules: number;
  topAgents: Array<{ agentId: string; name: string; sessions: number }>;
}

const ALERT_THRESHOLDS = [60, 75, 80, 90, 95];

export const UsageBudgetSection: React.FC<{ app: AppState }> = ({ app }) => {
  const [data, setData] = useState<UsageBreakdown | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const api = window.electronAPI;
    if (!api) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [creditsRes, agentsRes, chatsRes, roomsRes, schedRes] = await Promise.allSettled([
        api.control.getCredits(),
        api.agents.list(),
        api.agents.recentChats(),
        api.team.listRooms(),
        api.schedules.list(),
      ]);

      const credits = creditsRes.status === 'fulfilled' && creditsRes.value.success ? creditsRes.value.credits : null;
      const agents: AgentRecord[] = agentsRes.status === 'fulfilled' && agentsRes.value.success ? agentsRes.value.agents : [];
      const chats = chatsRes.status === 'fulfilled' && chatsRes.value.success ? chatsRes.value.chats : [];
      const rooms = roomsRes.status === 'fulfilled' && roomsRes.value.success ? roomsRes.value.rooms : [];
      const schedules = schedRes.status === 'fulfilled' && schedRes.value.success ? schedRes.value.schedules : [];

      const byAgent = new Map<string, number>();
      for (const c of chats) {
        byAgent.set(c.agentId, (byAgent.get(c.agentId) ?? 0) + 1);
      }
      const topAgents = Array.from(byAgent.entries())
        .map(([agentId, sessions]) => {
          const rec = agents.find((a) => a.id === agentId);
          return { agentId, name: rec ? agentTitle(rec).name : agentId, sessions };
        })
        .sort((a, b) => b.sessions - a.sessions)
        .slice(0, 6);

      setData({
        credits,
        chatSessions: chats.length,
        teamRooms: rooms.length,
        teamRuns: rooms.reduce((sum, r) => sum + (r.runCount || 0), 0),
        activeSchedules: schedules.filter((s) => s.enabled).length,
        topAgents,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const alertPct = app.settings.monthlyBudgetAlertPct ?? 80;
  const credits = data?.credits;
  const dailyLimit = credits?.dailyLimit ?? null;
  const usedToday = credits?.usedToday ?? 0;
  const usedPct = dailyLimit && dailyLimit > 0 ? Math.min(100, Math.round((usedToday / dailyLimit) * 100)) : 0;
  const overThreshold = Boolean(credits?.lowBalance || (dailyLimit && usedPct >= alertPct));

  return (
    <div className="space-y-4" data-testid="usage-budget-section">
      <div className="rounded-xl border border-border/70 bg-surface-subtle/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Coins className="size-4 text-petrol" />
              الاستهلاك وتنبيهات الميزانية
            </h3>
            <p className="mt-0.5 text-[12.5px] text-muted-foreground">
              متابعة رصيد الذكاء الاصطناعي والحد اليومي وتوزيع النشاط بين الشات وغرفة الفريق والمهام المجدولة.
            </p>
          </div>
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}>
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            تحديث
          </Button>
        </div>

        {credits ? (
          <div className="space-y-2.5 rounded-lg border border-border/60 bg-card p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[11.5px] text-muted-foreground">الرصيد المتاح</div>
                <div className="font-mono text-xl font-semibold tabular-nums text-foreground">
                  {credits.balance.toLocaleString('en-US')} <span className="text-xs font-normal text-muted-foreground">{credits.currency}</span>
                </div>
              </div>
              <div className="text-end">
                <div className="text-[11.5px] text-muted-foreground">استهلاك اليوم</div>
                <div className="font-mono text-base font-medium tabular-nums text-foreground">
                  {usedToday.toLocaleString('en-US')}
                  {dailyLimit ? ` / ${dailyLimit.toLocaleString('en-US')}` : ''}
                </div>
              </div>
            </div>

            {dailyLimit && dailyLimit > 0 && (
              <div className="space-y-1">
                <div className="h-2 w-full overflow-hidden rounded-full bg-surface-subtle">
                  <div
                    className={cn('h-full rounded-full transition-all', overThreshold ? 'bg-persimmon' : 'bg-petrol')}
                    style={{ width: `${usedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11.5px] text-muted-foreground">
                  <span className="font-mono tabular-nums">{usedPct}% من الحد اليومي</span>
                  <span className="font-mono tabular-nums">حد التنبيه: {alertPct}%</span>
                </div>
              </div>
            )}

            {overThreshold && (
              <div className="flex items-center gap-2 rounded-lg bg-persimmon/10 px-3 py-2 text-[12px] text-persimmon">
                <AlertTriangle className="size-4 shrink-0" />
                <span>الرصيد منخفض أو اقتربت من حد التنبيه المحدد ({alertPct}%) — راجع المهام المجدولة أو اشحن الرصيد.</span>
              </div>
            )}
          </div>
        ) : (
          <p className="text-[12.5px] text-muted-foreground">
            {loading ? 'جارٍ جلب بيانات الرصيد والاستهلاك…' : 'بيانات الرصيد غير متوفرة حاليًا من الخادم.'}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3">
          <div>
            <div className="text-[13px] font-medium text-foreground">نسبة تنبيه الميزانية</div>
            <p className="text-[11.5px] text-muted-foreground">يظهر تحذير مرئي عند بلوغ هذه النسبة من الحد اليومي.</p>
          </div>
          <div className="flex items-center gap-1.5">
            {ALERT_THRESHOLDS.map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => void app.updateSettings({ monthlyBudgetAlertPct: pct })}
                className={cn(
                  'rounded-md border px-2.5 py-1 font-mono text-[12px] tabular-nums transition-colors cursor-pointer',
                  alertPct === pct
                    ? 'border-petrol bg-petrol-tint font-semibold text-petrol'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )}
              >
                {pct}%
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Per-Channel Activity Breakdown */}
      {data && (
        <div className="grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-border/70 bg-card p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <MessageSquare className="size-3.5 text-petrol" />
              المحادثات الأخيرة
            </div>
            <div className="font-mono text-xl font-semibold tabular-nums text-foreground">{data.chatSessions}</div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Users className="size-3.5 text-petrol" />
              جولات غرفة الفريق
            </div>
            <div className="font-mono text-xl font-semibold tabular-nums text-foreground">
              {data.teamRuns} <span className="text-xs font-normal text-muted-foreground">({data.teamRooms} غرفة)</span>
            </div>
          </div>
          <div className="rounded-xl border border-border/70 bg-card p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <CalendarClock className="size-3.5 text-petrol" />
              مهام مجدولة نشطة
            </div>
            <div className="font-mono text-xl font-semibold tabular-nums text-foreground">{data.activeSchedules}</div>
          </div>
        </div>
      )}

      {/* Top Agents by Session Volume */}
      {data && data.topAgents.length > 0 && (
        <div className="rounded-xl border border-border/70 bg-card p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-foreground">
            <Activity className="size-4 text-petrol" />
            أكثر الوكلاء نشاطًا (حسب المحادثات الأخيرة)
          </div>
          <ul className="space-y-2">
            {data.topAgents.map((item) => {
              const max = data.topAgents[0]?.sessions || 1;
              const pct = Math.max(8, Math.round((item.sessions / max) * 100));
              return (
                <li key={item.agentId} className="space-y-1">
                  <div className="flex items-center justify-between text-[12.5px]">
                    <span className="text-foreground">{item.name}</span>
                    <span className="font-mono tabular-nums text-muted-foreground">{item.sessions} محادثة</span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
                    <div className="h-full rounded-full bg-petrol/80" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
