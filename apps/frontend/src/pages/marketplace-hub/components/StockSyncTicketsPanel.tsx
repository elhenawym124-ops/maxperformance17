import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { CheckCheck, CheckCircle2, RefreshCw, ShieldAlert } from 'lucide-react';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import {
  InventorySyncPolicy,
  StockScanChannelResult,
  StockTicket,
  marketplaceHubService,
} from '../../../services/marketplaceHubService';

const STATUS_LABELS: Record<StockTicket['status'], string> = {
  UNRESOLVED: 'بانتظار التحديث',
  RESOLVED: 'تم التحديث على القناة',
};

const getServerMessage = (err: unknown, fallback: string): string => {
  const message = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  return typeof message === 'string' && message.trim() ? message : fallback;
};

type PendingResolve = { type: 'one'; id: string } | { type: 'all' } | null;

export const StockSyncTicketsPanel: React.FC = () => {
  const [policy, setPolicy] = useState<InventorySyncPolicy>({
    frequencyMin: 60,
    toleranceQty: 2,
    zeroAction: 'MARK_OUT_OF_STOCK',
    conflictPolicy: 'MANUAL_REVIEW',
  });
  const [tickets, setTickets] = useState<StockTicket[]>([]);
  const [channels, setChannels] = useState<StockScanChannelResult[]>([]);
  const [resolveFailures, setResolveFailures] = useState<Array<{ id: string; message: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [pendingResolve, setPendingResolve] = useState<PendingResolve>(null);

  const loadAll = async () => {
    try {
      const [pol, list] = await Promise.all([
        marketplaceHubService.getInventorySyncPolicy(),
        marketplaceHubService.listStockTickets(),
      ]);
      setPolicy(pol);
      setTickets(list);
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر تحميل سياسات المزامنة والتذاكر'));
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await marketplaceHubService.saveInventorySyncPolicy(policy);
      setPolicy(saved);
      toast.success('تم حفظ هامش التسامح');
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر حفظ السياسة'));
    } finally {
      setBusy(false);
    }
  };

  const handleScan = async () => {
    setBusy(true);
    setResolveFailures([]);
    try {
      const res = await marketplaceHubService.scanStockDiscrepancies();
      setTickets(res.tickets);
      setChannels(res.channels);
      toast.success(`تم فحص ${res.scannedCount} منتج: ${res.ticketsCreatedOrUpdated} تذكرة تحتاج تحديث`);
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر فحص فروق المخزون'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmResolve = async () => {
    if (!pendingResolve || busy) return;
    const target = pendingResolve;
    setBusy(true);
    try {
      if (target.type === 'one') {
        const updated = await marketplaceHubService.resolveStockTicket(target.id);
        setTickets((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
        toast.success('تم تحديث الكمية على القناة');
      } else {
        const res = await marketplaceHubService.resolveAllStockTickets();
        setTickets(res.tickets);
        setResolveFailures(res.failed);
        if (res.failed.length > 0) {
          toast.warning(`تم تحديث ${res.resolvedCount} تذكرة، وتعذر تحديث ${res.failed.length}`);
        } else {
          toast.success(`تم تحديث ${res.resolvedCount} تذكرة على القناة`);
        }
      }
      setPendingResolve(null);
    } catch (err) {
      toast.error(getServerMessage(err, 'تعذر تحديث الكمية على القناة'));
    } finally {
      setBusy(false);
    }
  };

  const unresolvedCount = tickets.filter((t) => t.status === 'UNRESOLVED').length;

  return (
    <div className="space-y-4">
      <form onSubmit={handleSavePolicy} className="space-y-3 rounded-md border border-border/70 bg-background p-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <ShieldAlert className="h-4 w-4 text-primary" />
            <span>مطابقة المخزون مع القنوات</span>
          </div>
          <span className="font-mono text-muted-foreground tabular-nums">
            قيد الانتظار: {unresolvedCount} / {tickets.length}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:max-w-xs">
          <div>
            <label className="mb-1 block text-muted-foreground">هامش التسامح (Tolerance)</label>
            <input
              type="number"
              min={0}
              value={policy.toleranceQty}
              onChange={(e) => setPolicy((p) => ({ ...p, toleranceQty: Number(e.target.value) }))}
              className="w-full rounded border border-border/70 bg-card px-2.5 py-1.5 font-mono tabular-nums"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded bg-primary px-3.5 py-1.5 font-semibold text-primary-foreground"
          >
            <span>حفظ السياسات</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleScan()}
            className="inline-flex items-center gap-1.5 rounded border border-border/70 bg-card px-3.5 py-1.5 font-medium"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>فحص فروق المخزون الآن</span>
          </button>
          {unresolvedCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => setPendingResolve({ type: 'all' })}
              className="inline-flex items-center gap-1.5 rounded border border-primary/50 bg-primary/10 px-3.5 py-1.5 font-semibold text-primary"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span>تحديث الكمية على القناة ({unresolvedCount})</span>
            </button>
          )}
        </div>
      </form>

      {channels.some((c) => c.error) && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          {channels
            .filter((c) => c.error)
            .map((c) => (
              <div key={`${c.platform}-${c.country}`}>
                <span className="font-mono uppercase">{c.platform} ({c.country})</span>: {c.error}
              </div>
            ))}
        </div>
      )}

      {resolveFailures.length > 0 && (
        <div className="space-y-1 rounded-md border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
          {resolveFailures.map((f) => (
            <div key={f.id}>
              <span className="font-mono">{f.id}</span>: {f.message}
            </div>
          ))}
        </div>
      )}

      <div className="overflow-x-auto border-t border-border/70 sm:rounded-md sm:border">
        <table className="w-full whitespace-nowrap text-start text-xs">
          <thead className="border-b border-border/70 bg-muted/30 text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start">SKU</th>
              <th className="px-3 py-2 text-start">القناة</th>
              <th className="px-3 py-2 text-end">MaxP</th>
              <th className="px-3 py-2 text-end">القناة</th>
              <th className="px-3 py-2 text-end">الفرق (Diff)</th>
              <th className="px-3 py-2 text-start">الحالة</th>
              <th className="px-3 py-2 text-end">الإجراء</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {tickets.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-muted-foreground">
                  لا توجد تذاكر تعارض مخزون حالياً.
                </td>
              </tr>
            ) : (
              tickets.map((t) => (
                <tr key={t.id}>
                  <td className="px-3 py-2 font-mono font-medium text-foreground">{t.sku}</td>
                  <td className="px-3 py-2 uppercase">
                    {t.channel}
                    {t.country ? ` (${t.country})` : ''}
                  </td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums">{t.maxpQty}</td>
                  <td className="px-3 py-2 text-end font-mono tabular-nums">{t.channelQty}</td>
                  <td className="px-3 py-2 text-end font-mono font-semibold tabular-nums text-destructive">{t.diff}</td>
                  <td className="px-3 py-2 text-[11px]">{STATUS_LABELS[t.status] ?? t.status}</td>
                  <td className="px-3 py-2 text-end">
                    {t.status === 'UNRESOLVED' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setPendingResolve({ type: 'one', id: t.id })}
                        className="inline-flex items-center gap-1 rounded border border-border/70 bg-card px-2 py-0.5 text-[11px] hover:border-primary/60 disabled:opacity-60"
                      >
                        <CheckCircle2 className="h-3 w-3 text-primary" />
                        <span>تحديث الكمية على القناة</span>
                      </button>
                    ) : (
                      <span className="text-primary">
                        {STATUS_LABELS.RESOLVED}
                        {t.pushedQty !== undefined && t.pushedQty !== null ? ` (${t.pushedQty})` : ''}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={pendingResolve !== null}
        title="تحديث الكمية على القناة"
        content="سيتم تعديل الكمية الفعلية على متجرك لتطابق كمية MaxP الحالية. هل تريد المتابعة؟"
        confirmLabel="تحديث الكمية"
        confirmColor="warning"
        confirmDisabled={busy}
        onConfirm={() => void handleConfirmResolve()}
        onCancel={() => {
          if (!busy) setPendingResolve(null);
        }}
      />
    </div>
  );
};
