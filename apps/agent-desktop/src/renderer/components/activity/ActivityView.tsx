import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ActivityEntry, CompanyOption } from '@shared/contract';
import { PageHeader } from '@/components/shell/ShellHeader';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';
import { activityDayHeading, activityDayKey, activitySentence, activityTime } from './activityText';

interface ActivityGroup {
  key: string;
  label: string;
  items: ActivityEntry[];
}

export const ActivityView: React.FC<{ companies: CompanyOption[] }> = ({ companies }) => {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seqRef = useRef(0);

  const load = useCallback(async () => {
    const seq = ++seqRef.current;
    try {
      const res = await bridge().activity.list();
      if (seq !== seqRef.current) return;
      if (res.success) {
        setEntries(res.entries);
        setError(null);
      } else {
        setError(res.error || 'تعذر تحميل النشاط');
      }
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(err instanceof Error ? err.message : 'تعذر تحميل النشاط');
    }
  }, []);

  // The other companies' entries are readable only once their list has arrived.
  const companyCount = companies.length;
  useEffect(() => {
    void load();
    const unsubscribe = bridge().activity.onChanged(() => {
      void load();
    });
    return () => {
      seqRef.current += 1;
      unsubscribe();
    };
  }, [load, companyCount]);

  const companyNames = useMemo(() => new Map(companies.map((c) => [c.id, c.name])), [companies]);
  const showCompany = companies.length > 1;

  const groups = useMemo<ActivityGroup[]>(() => {
    if (!entries?.length) return [];
    const now = new Date();
    const out: ActivityGroup[] = [];
    for (const entry of entries) {
      const key = activityDayKey(entry.at);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(entry);
      else out.push({ key, label: activityDayHeading(entry.at, now), items: [entry] });
    }
    return out;
  }, [entries]);

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-surface">
      <PageHeader>
        <h1 className="flex-1 text-lg font-semibold text-foreground">نشاط الوكلاء على هذا الجهاز</h1>
      </PageHeader>

      {error ? (
        <div role="alert" className="space-y-4 px-6 pt-10 text-[15px] text-destructive">
          <p>{error}</p>
          <Button size="md" variant="outline" onClick={() => void load()}>
            إعادة المحاولة
          </Button>
        </div>
      ) : entries === null ? (
        <p role="status" className="px-6 pt-10 text-[15px] text-muted-foreground">
          جارٍ التحميل…
        </p>
      ) : entries.length === 0 ? (
        <p role="status" className="px-6 pt-10 text-[15px] text-muted-foreground">
          لم ينفّذ أي وكيل شيئًا على هذا الجهاز بعد
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          {groups.map((group, index) => (
            <section key={`${group.key}-${index}`}>
              <h2 className="px-6 pt-5 pb-2 text-[13px] font-medium text-muted-foreground">{group.label}</h2>
              <ul>
                {group.items.map((entry) => {
                  const companyName = showCompany ? companyNames.get(entry.companyId) : undefined;
                  return (
                    <li key={entry.id} className="flex items-start gap-4 border-b border-border/70 px-6 py-3">
                      <span dir="ltr" className="shrink-0 pt-0.5 font-mono tabular-nums text-[13px] text-muted-foreground">
                        {activityTime(entry.at)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm text-foreground">{activitySentence(entry)}</span>
                          {entry.action === 'type' && /^[\x20-\x7e]+$/.test(entry.target) && (
                            <span dir="ltr" className="max-w-full truncate font-mono text-[13px] text-muted-foreground">
                              {entry.target}
                            </span>
                          )}
                          {entry.agent && (
                            <span className="min-w-0 break-words text-[13px] font-medium text-foreground">
                              · <bdi>{entry.agent}</bdi>
                            </span>
                          )}
                          {companyName && <span className="text-[13px] text-muted-foreground">· {companyName}</span>}
                        </div>
                        {entry.kind === 'browser' && entry.where && (
                          <p dir="ltr" className="truncate text-end font-mono text-[13px] text-muted-foreground">
                            {entry.where}
                          </p>
                        )}
                        {!entry.ok && (
                          <p className="mt-0.5 text-[13px] text-destructive">
                            لم يكتمل{entry.error ? ` — ${entry.error}` : ''}
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
