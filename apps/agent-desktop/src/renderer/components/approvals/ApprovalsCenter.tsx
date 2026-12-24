import React, { useEffect, useMemo, useState } from 'react';
import type { AgentRecord, ApprovalRecord } from '@shared/contract';
import { relativeAr, UnifiedApprovalCard } from '@/components/chat';
import { ShellHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { groupCases, toCases } from './cases';
import type { ApprovalCase } from './cases';

type Tab = 'pending' | 'approved' | 'rejected' | 'expired';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'pending', label: 'بانتظارك' },
  { id: 'approved', label: 'معتمدة' },
  { id: 'rejected', label: 'مرفوضة' },
  { id: 'expired', label: 'منتهية' },
];
const FAILED = ['failed', 'blocked'];

export interface ApprovalsCenterProps {
  agents: AgentRecord[];
  waiting: ApprovalCase[];
  busyIds: string[];
  /** The kind of request to open on, picked on the Today screen. */
  initialLabel?: string;
  onDecide: (cases: ApprovalCase[], approved: boolean, reason?: string) => void;
  onAsk: (agent: AgentRecord, text: string) => void;
}

/** Every agent's requests in one list, with the whole of the chosen one beside it. */
export const ApprovalsCenter: React.FC<ApprovalsCenterProps> = ({ agents, waiting, busyIds, initialLabel, onDecide, onAsk }) => {
  const [tab, setTab] = useState<Tab>('pending');
  const [past, setPast] = useState<ApprovalRecord[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosenKey, setChosenKey] = useState<string | null>(() => waiting.find((item) => item.label === initialLabel)?.key ?? null);
  const [marked, setMarked] = useState<string[]>([]);

  useEffect(() => {
    setMarked([]);
    if (tab === 'pending') return;
    let alive = true;
    setPast(null);
    setProblem(null);
    void bridge()
      .approvals.list(tab)
      .then((result) => {
        if (!alive) return;
        if (result.success) setPast(result.approvals);
        else setProblem(result.error);
      });
    return () => {
      alive = false;
    };
  }, [tab]);

  // Past decisions stay one row each: they are a record, not a queue.
  const pastCases = useMemo(
    () => (past ?? []).flatMap((row) => toCases([row], agents)).map((item) => ({ ...item, key: item.drafts[0].id })),
    [agents, past],
  );
  const cases = tab === 'pending' ? waiting : pastCases;
  const groups = useMemo(() => (tab === 'pending' ? groupCases(cases) : [{ label: '', cases }]), [cases, tab]);
  const chosen = cases.find((item) => item.key === chosenKey) ?? groups[0]?.cases[0] ?? null;
  const markedCases = waiting.filter((item) => marked.includes(item.key));
  const isBusy = (item: ApprovalCase) => item.drafts.some((draft) => busyIds.includes(draft.id));

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <ShellHeader>
        <h1 className="text-[15px] font-semibold text-foreground">الموافقات</h1>
        <div role="tablist" aria-label="حالة الطلبات" className="app-no-drag ms-3 flex h-12">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'border-b-2 px-3 text-sm transition-colors cursor-pointer',
                tab === id ? 'border-petrol font-medium text-petrol' : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
              {id === 'pending' && waiting.length > 0 && <span className="ms-1.5 tabular-nums">{waiting.length}</span>}
            </button>
          ))}
        </div>
      </ShellHeader>

      {!chosen ? (
        <p role="status" className="px-5 pt-10 text-[15px] text-muted-foreground">
          {problem ?? (tab !== 'pending' && !past ? 'جارٍ التحميل…' : tab === 'pending' ? 'لا شيء بانتظار قرارك.' : 'لا توجد طلبات هنا.')}
        </p>
      ) : (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto pb-6">
              {groups.map((group) => (
                <section key={group.label} aria-label={group.label || undefined}>
                  {group.label && (
                    <h2 className="px-5 pb-1.5 pt-5 text-[13px] font-medium text-muted-foreground">
                      {group.label} <span className="tabular-nums">{group.cases.length}</span>
                    </h2>
                  )}
                  <ul>
                    {group.cases.map((item) => {
                      const [draft] = item.drafts;
                      const failed = FAILED.includes(draft.status ?? '');
                      return (
                        <li
                          key={item.key}
                          className={cn(
                            'flex items-start gap-3 border-b border-border/60 ps-5 transition-colors',
                            item.key === chosen.key ? 'bg-petrol-tint' : 'hover:bg-surface-hover/60',
                            isBusy(item) && 'opacity-50',
                          )}
                        >
                          {tab === 'pending' && (
                            <input
                              type="checkbox"
                              checked={marked.includes(item.key)}
                              disabled={isBusy(item)}
                              onChange={() =>
                                setMarked((prev) => (prev.includes(item.key) ? prev.filter((key) => key !== item.key) : [...prev, item.key]))
                              }
                              aria-label={`تحديد ${item.subject}`}
                              className="mt-4 size-4 shrink-0 accent-petrol cursor-pointer"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => setChosenKey(item.key)}
                            aria-current={item.key === chosen.key ? 'true' : undefined}
                            className="flex min-w-0 flex-1 items-start gap-3 py-3 pe-5 text-start cursor-pointer"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-medium text-foreground">
                                {tab === 'pending' ? item.subject : `${item.label}: ${item.subject}`}
                              </span>
                              <span className="block truncate text-[13px] text-muted-foreground">
                                {failed && <span className="font-medium text-destructive">فشل التنفيذ. </span>}
                                {item.drafts.length > 1 && <span className="font-medium text-petrol">مكرر {item.drafts.length} مرات. </span>}
                                {item.note}
                              </span>
                            </span>
                            <span className="shrink-0 text-end text-[13px] text-muted-foreground">
                              <span className="block">{item.agent ? agentTitle(item.agent).name : ''}</span>
                              <span className="block">{relativeAr(draft.decidedAt || draft.createdAt || '')}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
            {markedCases.length > 0 && (
              <div className="flex shrink-0 items-center gap-2 border-t border-border/70 px-5 py-3">
                <span className="flex-1 text-sm text-foreground">المحدد: {markedCases.length}</span>
                <Button size="md" variant="ghost" onClick={() => setMarked([])}>
                  إلغاء التحديد
                </Button>
                <Button
                  size="md"
                  variant="destructive"
                  onClick={() => {
                    onDecide(markedCases, false);
                    setMarked([]);
                  }}
                >
                  رفض المحدد
                </Button>
              </div>
            )}
          </div>

          <aside aria-label="تفاصيل الطلب" className="w-[380px] shrink-0 overflow-y-auto border-s border-border/70 max-[1180px]:w-[340px]">
            <UnifiedApprovalCard
              key={chosen.key}
              approval={chosen.drafts[0]}
              copies={chosen.drafts.length - 1}
              busy={isBusy(chosen)}
              onDecide={tab === 'pending' ? (_draft, approved, reason) => onDecide([chosen], approved, reason) : undefined}
            />
            {tab === 'pending' && chosen.agent && (
              <div className="px-4 pb-5">
                <button
                  type="button"
                  onClick={() => chosen.agent && onAsk(chosen.agent, `بخصوص طلبك «${chosen.label}: ${chosen.subject.slice(0, 80)}»: `)}
                  className="text-sm text-petrol underline underline-offset-4 cursor-pointer hover:text-petrol-hover"
                >
                  اسأل {agentTitle(chosen.agent).name} قبل القرار
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </div>
  );
};
