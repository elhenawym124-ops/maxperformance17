import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X } from 'lucide-react';

import { companyApi } from '@/contexts/RecordCompany';
import { useWorkScope } from '@/hooks/useWorkCompanies';

interface CatchUpItem {
  id: string;
  channel: string;
  name: string;
  preview: string;
  lastMessageAt: string;
  windowOpen: boolean;
  remainingSec: number | null;
}

interface CatchUpRunItem {
  id: string;
  name: string;
  channel: string;
  status: 'pending' | 'preview' | 'sent' | 'failed' | 'skipped_window' | 'skipped_no_text' | 'skipped_answered';
  text?: string;
  error?: string;
}

interface CatchUpRun {
  id: string;
  mode: 'preview' | 'send';
  status: 'running' | 'done';
  total: number;
  done: number;
  sent: number;
  previewed: number;
  skipped: number;
  failed: number;
  items: CatchUpRunItem[];
  /** The server restarted in the middle of the run. */
  interrupted?: boolean;
}

export interface CatchUpSheetProps {
  open: boolean;
  onClose: () => void;
  onDone?: () => void;
}

const WINDOWS = [1, 6, 12, 24];
const POLL_MS = 1500;
/** Failed polls in a row before giving up: one lost request must not freeze the sheet. */
const MAX_POLL_FAILURES = 5;

const statusLabel: Record<string, string> = {
  pending: '…',
  preview: 'معاينة',
  sent: 'اتبعت',
  failed: 'فشل',
  skipped_window: 'النافذة مقفولة',
  skipped_no_text: 'مفيش نص',
  skipped_answered: 'اترد عليها',
};

const remainingLabel = (seconds: number | null) => {
  if (seconds === null || seconds === undefined) return '';
  if (seconds <= 0) return '';
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours > 0) return `باقي ${hours} س ${minutes} د`;
  return `باقي ${minutes} د`;
};

/**
 * Unreplied catch-up sheet: lists what the agent missed inside the channel
 * window, lets the merchant preview the replies, then send them in a paced run.
 */
export const CatchUpSheet: React.FC<CatchUpSheetProps> = ({ open, onClose, onDone }) => {
  const { mine, scope, openId } = useWorkScope();
  const [picked, setPicked] = useState('');
  const companyId = mine.length ? picked || scope || openId : null;
  const apiClient = companyApi(companyId);
  const [windowHours, setWindowHours] = useState(24);
  const [items, setItems] = useState<CatchUpItem[]>([]);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [run, setRun] = useState<CatchUpRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const loadCandidates = useCallback(async (keepError = false) => {
    setLoading(true);
    if (!keepError) setError(null);
    try {
      const response = await apiClient.get(`/api/v1/unified-inbox/ai-catchup/candidates`, {
        params: { windowHours },
      });
      const rows: CatchUpItem[] = response.data?.data?.items || [];
      setItems(rows);
      setSelected(Object.fromEntries(rows.filter((row) => row.windowOpen).map((row) => [row.id, true])));
    } catch (_) {
      setError('تعذّر تحميل قائمة المحادثات');
    } finally {
      setLoading(false);
    }
  }, [apiClient, windowHours]);

  useEffect(() => {
    if (!open) {
      stopPolling();
      setRun(null);
      return;
    }
    void loadCandidates();
    return () => stopPolling();
  }, [open, loadCandidates, stopPolling]);

  const selectedIds = Object.entries(selected)
    .filter(([, value]) => value)
    .map(([id]) => id);

  const followRun = useCallback(
    (runId: string) => {
      let failures = 0;
      stopPolling();
      pollRef.current = window.setInterval(async () => {
        try {
          const state = await apiClient.get(`/api/v1/unified-inbox/ai-catchup/runs/${runId}`);
          const current: CatchUpRun | undefined = state.data?.data;
          if (!current) return;
          failures = 0;
          setRun(current);
          if (current.status !== 'running') {
            stopPolling();
            if (current.interrupted) setError('الدفعة وقفت في النص، ابدأها تاني للباقي');
            if (current.mode === 'send') onDone?.();
          }
        } catch (_) {
          failures += 1;
          if (failures < MAX_POLL_FAILURES) return;
          stopPolling();
          setRun(null);
          setError('تعذّر متابعة الدفعة');
          void loadCandidates(true);
        }
      }, POLL_MS);
    },
    [apiClient, loadCandidates, onDone, stopPolling],
  );

  const startRun = useCallback(
    async (mode: 'preview' | 'send') => {
      setError(null);
      setStarting(true);
      try {
        const response = await apiClient.post('/api/v1/unified-inbox/ai-catchup/run', {
          windowHours,
          mode,
          ids: selectedIds.length ? selectedIds : undefined,
        });
        if (!response.data?.success) {
          setError('تعذّر بدء الدفعة');
          return;
        }
        followRun(response.data.data.runId);
      } catch (failure) {
        const body = (failure as { response?: { data?: { code?: string; runId?: string } } }).response?.data;
        if (body?.code === 'ALREADY_RUNNING') {
          setError('فيه دفعة شغالة دلوقتي');
          if (body.runId) followRun(body.runId);
        } else {
          setError('تعذّر بدء الدفعة');
        }
      } finally {
        setStarting(false);
      }
    },
    [apiClient, followRun, selectedIds, windowHours],
  );

  if (!open) return null;

  const running = starting || run?.status === 'running';
  const openCount = items.filter((item) => item.windowOpen).length;

  // On the page body: inside a chat header the thread list was painted over it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" role="dialog" aria-modal="true">
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-border/70 bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <h2 className="text-sm font-semibold text-foreground">ردود الفائت</h2>
          <button
            type="button"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-border/70 px-4 py-2">
          {mine.length ? (
            <select
              aria-label="الشركة"
              className="me-2 min-w-0 max-w-48 truncate rounded-md border border-border/70 bg-card px-2 py-1 text-xs font-medium text-foreground disabled:opacity-40"
              value={companyId ?? ''}
              disabled={running}
              onChange={(event) => {
                setRun(null);
                setItems([]);
                setSelected({});
                setPicked(event.target.value);
              }}
            >
              {mine.map(({ id, name }) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          ) : null}
          {WINDOWS.map((hours) => (
            <button
              key={hours}
              type="button"
              className="rounded-md border px-2.5 py-1 text-xs font-medium transition disabled:opacity-40"
              data-active={windowHours === hours}
              style={{
                borderColor: windowHours === hours ? 'var(--color-primary)' : 'var(--color-border)',
                color: windowHours === hours ? 'var(--color-primary)' : 'var(--color-muted-foreground)',
              }}
              disabled={running}
              onClick={() => setWindowHours(hours)}
            >
              {hours} ساعة
            </button>
          ))}
          <span className="ms-auto text-[11px] text-muted-foreground">
            {openCount}/{items.length} داخل النافذة
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
            </div>
          ) : run ? (
            <ul className="divide-y divide-border/60">
              {run.items.map((item) => (
                <li key={item.id} className="px-4 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-foreground">{item.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">
                      {statusLabel[item.status] || item.status}
                    </span>
                  </div>
                  {item.text ? (
                    <p className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">{item.text}</p>
                  ) : null}
                  {item.error ? (
                    <p className="mt-1 text-[11px] text-destructive">{item.error}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : items.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              مفيش محادثات من غير رد في الفترة دي
            </div>
          ) : (
            <ul className="divide-y divide-border/60">
              {items.map((item) => (
                <li key={item.id} className="flex items-start gap-2 px-4 py-2">
                  <input
                    type="checkbox"
                    className="mt-1 size-3.5 shrink-0"
                    checked={Boolean(selected[item.id])}
                    disabled={!item.windowOpen || running}
                    onChange={(event) =>
                      setSelected((previous) => ({ ...previous, [item.id]: event.target.checked }))
                    }
                    aria-label={item.name}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-foreground">{item.name}</span>
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {item.windowOpen ? remainingLabel(item.remainingSec) : 'النافذة مقفولة'}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-muted-foreground">{item.preview}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-4 py-3">
          <span className="text-[11px] text-destructive">{error || ''}</span>
          <div className="flex items-center gap-2">
            {run ? (
              <span className="text-[11px] tabular-nums text-muted-foreground">
                {run.status === 'running'
                  ? `${run.done}/${run.total}`
                  : run.mode === 'send'
                    ? `اتبعت ${run.sent} · فشل ${run.failed}`
                    : null}
              </span>
            ) : null}
            <button
              type="button"
              className="rounded-md border border-border/70 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted/60 disabled:opacity-40"
              disabled={running || loading || selectedIds.length === 0}
              onClick={() => void startRun('preview')}
            >
              معاينة
            </button>
            <button
              type="button"
              className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
              disabled={running || loading || selectedIds.length === 0}
              onClick={() => void startRun('send')}
            >
              {running && run?.mode === 'send' ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  {run.done}/{run.total}
                </span>
              ) : (
                `إرسال (${selectedIds.length})`
              )}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CatchUpSheet;
