import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { ElectronAPI, Result } from '@shared/bridge';
import type { ScheduleChanges, ScheduleItem } from '@shared/contract';
import { bridge } from '@/lib/desktopTransport';

const RECHECK_MS = 10_000;
/** A run that shows nothing by then is left to the next time the list is opened. */
const GIVE_UP_MS = 10 * 60_000;

export const scheduleKey = (item: ScheduleItem) => `${item.source}:${item.id}`;

/** The timetable, pausing and resuming on it, and waiting for what was started by hand. */
export function useSchedules() {
  const [schedules, setSchedules] = useState<ScheduleItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState<string[]>([]);
  /** What was started by hand: its last run before that, and when to stop waiting for a new one. */
  const [started, setStarted] = useState<Record<string, { lastRunAt: string | null; until: number }>>({});

  const load = useCallback(async () => {
    const result = await bridge().schedules.list();
    if (result.success) {
      setSchedules(result.schedules);
      setStarted((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([key, run]) => {
            const item = result.schedules.find((schedule) => scheduleKey(schedule) === key);
            return item && Date.now() < run.until && (item.running || item.lastRunAt === run.lastRunAt);
          }),
        ),
      );
    }
    setProblem(result.success ? null : result.error);
  }, []);
  useEffect(() => void load(), [load]);

  const waiting = Object.keys(started).length > 0;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void load(), RECHECK_MS);
    return () => clearInterval(timer);
  }, [load, waiting]);

  /** Sends one change, then reads the list again: the server decides the next run, and a task may be gone. */
  const change = useCallback(
    async (item: ScheduleItem, send: (schedules: ElectronAPI['schedules']) => Promise<Result<Record<string, never>>>) => {
      const key = scheduleKey(item);
      setSaving((prev) => [...prev, key]);
      const result = await send(bridge().schedules);
      if (!result.success) toast.error(result.error);
      await load();
      setSaving((prev) => prev.filter((other) => other !== key));
      return result.success;
    },
    [load],
  );
  const setEnabled = (item: ScheduleItem, enabled: boolean) => change(item, (api) => api.setEnabled(item.source, item.id, enabled));
  const update = (item: ScheduleItem, changes: ScheduleChanges) => change(item, (api) => api.update(item.source, item.id, changes));
  const remove = (item: ScheduleItem) => change(item, (api) => api.remove(item.source, item.id));

  const run = useCallback(async (item: ScheduleItem) => {
    const key = scheduleKey(item);
    setStarted((prev) => ({ ...prev, [key]: { lastRunAt: item.lastRunAt, until: Date.now() + GIVE_UP_MS } }));
    const result = await bridge().schedules.run(item.source, item.id);
    if (result.success) return;
    toast.error(result.error);
    setStarted(({ [key]: _failed, ...rest }) => rest);
  }, []);

  return { schedules, problem, load, saving, startedKeys: Object.keys(started), setEnabled, run, update, remove };
}
