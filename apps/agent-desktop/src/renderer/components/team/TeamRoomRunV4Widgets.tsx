import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Gauge,
  GitBranch,
  PauseCircle,
  Play,
  Scale,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { TeamBlackboard, TeamTelemetry, TeamWaveDecision } from '@shared/contract';
import { approvalToolLabel } from '@/components/chat';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

const EFFORT_LABELS: Record<string, string> = {
  fast: 'سريع',
  standard: 'قياسي',
  deep: 'عميق',
};

const WAVE_ACTION_LABELS: Record<TeamWaveDecision['action'], string> = {
  continue: 'استكمال',
  adjust: 'تعديل الموجة',
  adjust_tasks: 'تعديل المهام',
  skip_tasks: 'تخطي مهام',
  spawn_agent: 'إضافة وكيل',
  halt_early: 'إيقاف مبكر',
  peer_verify: 'تحقق من تعارض',
  checkpoint_pause: 'توقف للاعتماد',
};

const DRAFT_STATUS_LABELS: Record<string, string> = {
  approved: 'تم الاعتماد',
  rejected: 'مرفوض',
  failed: 'فشل التنفيذ',
  pending: 'بانتظار الاعتماد',
};

export const DesktopTelemetryStrip: React.FC<{
  telemetry?: TeamTelemetry;
  traceId?: string | null;
}> = ({ telemetry, traceId }) => {
  const effectiveTrace = telemetry?.traceId || traceId || null;
  const totalTokens = Number(telemetry?.totalTokens || 0);
  const budgetTokens = Number(telemetry?.budgetTokens || 0);
  const costUsd = Number(telemetry?.estimatedCostUsd || 0);
  const effort = telemetry?.effort;

  if (!effectiveTrace && totalTokens <= 0 && !effort) return null;

  const pct = budgetTokens > 0 ? Math.min(100, Math.round((totalTokens / budgetTokens) * 100)) : 0;

  const copyTrace = async () => {
    if (!effectiveTrace) return;
    try {
      await navigator.clipboard.writeText(effectiveTrace);
      toast.success('تم نسخ معرّف التتبع');
    } catch {
      // ignore
    }
  };

  return (
    <div
      aria-label="قياس الجهد والميزانية"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/60 pb-2.5 text-[11px] text-muted-foreground"
    >
      {effort && (
        <span className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface-subtle px-2 py-0.5 text-foreground">
          <Gauge className="size-3 text-petrol" />
          <span>{EFFORT_LABELS[effort] || effort}</span>
        </span>
      )}

      {budgetTokens > 0 && (
        <span
          className={cn(
            'inline-flex items-center gap-1.5 font-mono tabular-nums',
            telemetry?.budgetExceeded ? 'text-destructive font-semibold' : 'text-foreground',
          )}
          dir="ltr"
        >
          <Activity className="size-3 text-petrol" />
          <span>
            {totalTokens.toLocaleString('en-US')} / {budgetTokens.toLocaleString('en-US')} ({pct}%)
          </span>
        </span>
      )}

      {costUsd > 0 && (
        <span className="font-mono tabular-nums text-muted-foreground" dir="ltr">
          ${costUsd.toFixed(4)}
        </span>
      )}

      {telemetry?.budgetExceeded && (
        <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
          تم بلوغ سقف الميزانية
        </span>
      )}

      {effectiveTrace && (
        <button
          type="button"
          onClick={() => void copyTrace()}
          title={effectiveTrace}
          className="ms-auto inline-flex items-center gap-1 rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
          dir="ltr"
        >
          <Copy className="size-2.5" />
          <span>{effectiveTrace.slice(0, 18)}</span>
        </button>
      )}
    </div>
  );
};

export const DesktopCheckpointBanner: React.FC<{
  runId: string;
  pendingDraftCount: number;
  remainingTasksCount: number;
  busy?: boolean;
  onResume?: (runId: string) => void;
  onCancelCheckpoint?: (runId: string) => void;
}> = ({ runId, pendingDraftCount, remainingTasksCount, busy, onResume, onCancelCheckpoint }) => (
  <section
    aria-label="توقّف التنفيذ مؤقتًا لاعتماد مسودات الموجة الحالية"
    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3"
  >
    <div className="min-w-0 flex-1 space-y-1">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <PauseCircle className="size-4 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>توقّف التنفيذ مؤقتًا لاعتماد مسودات الموجة الحالية</span>
      </p>
      <p className="text-[11px] text-muted-foreground">
        اعتمد أو ارفض الإجراءات أدناه ثم اضغط «استكمال الموجات المتبقية» ({pendingDraftCount} إجراء بانتظار الاعتماد ·{' '}
        {remainingTasksCount} مهمة متبقية).
      </p>
    </div>
    <div className="flex items-center gap-1.5 shrink-0">
      {onCancelCheckpoint && (
        <Button size="sm" variant="outline" disabled={busy} onClick={() => onCancelCheckpoint(runId)}>
          <X className="size-3.5" />
          إلغاء المتبقي
        </Button>
      )}
      {onResume && (
        <Button size="sm" disabled={busy} onClick={() => onResume(runId)}>
          <Play className="size-3.5" />
          استكمال الموجات المتبقية
        </Button>
      )}
    </div>
  </section>
);

export const DesktopWaveDecisionsList: React.FC<{ decisions?: TeamWaveDecision[] }> = ({ decisions }) => {
  if (!decisions || decisions.length === 0) return null;
  return (
    <section aria-label="قرارات التخطيط التكيّفي" className="space-y-1.5">
      {decisions.map((d, idx) => (
        <div
          key={`${d.action}_${idx}`}
          className={cn(
            'flex flex-wrap items-start gap-2 rounded-lg border px-3 py-2 text-xs',
            d.action === 'halt_early'
              ? 'border-amber-500/40 bg-amber-500/10'
              : d.action === 'peer_verify'
                ? 'border-petrol/40 bg-petrol-tint/20'
                : 'border-border/70 bg-surface-subtle',
          )}
        >
          {d.action === 'peer_verify' ? (
            <Scale className="size-3.5 text-petrol shrink-0 mt-0.5" />
          ) : d.action === 'halt_early' ? (
            <AlertTriangle className="size-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          ) : (
            <GitBranch className="size-3.5 text-petrol shrink-0 mt-0.5" />
          )}
          <span className="rounded bg-card px-1.5 py-0.5 text-[10px] font-medium text-foreground border border-border/70 shrink-0">
            {WAVE_ACTION_LABELS[d.action] || d.action}
          </span>
          {d.reason && <span className="flex-1 min-w-0 leading-relaxed text-foreground">{d.reason}</span>}
        </div>
      ))}
    </section>
  );
};

export const DesktopBlackboardPanel: React.FC<{ blackboard?: TeamBlackboard }> = ({ blackboard }) => {
  const [open, setOpen] = useState(false);
  const entries = blackboard?.entries || [];
  const entities = blackboard?.entities || [];
  const decisions = blackboard?.approvedDecisions || [];
  const blockers = blackboard?.signals?.blockers || [];
  if (entries.length === 0 && entities.length === 0 && decisions.length === 0 && blockers.length === 0) return null;

  return (
    <section aria-label="البيانات المشتركة (Blackboard)" className="rounded-xl border border-border/70 bg-surface overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-xs hover:bg-surface-hover cursor-pointer"
      >
        <span className="flex items-center gap-2 font-semibold text-foreground">
          <Database className="size-3.5 text-petrol shrink-0" />
          <span>البيانات المشتركة (Blackboard)</span>
          <span className="rounded border border-border/70 px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-muted-foreground">
            v{blackboard?.version || 1} · {entries.length}
          </span>
          {blackboard?.signals?.zeroStockDetected && (
            <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
              تم رصد نفاد مخزون
            </span>
          )}
        </span>
        {open ? <ChevronUp className="size-4 text-muted-foreground" /> : <ChevronDown className="size-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="border-t border-border/60 p-3.5 space-y-3 text-xs">
          {blockers.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 space-y-1">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="size-3.5 shrink-0" />
                <span>عوائق مرصودة</span>
              </p>
              <ul className="list-disc ps-5 space-y-0.5 text-[11px] text-foreground">
                {blockers.map((blocker, bIdx) => (
                  <li key={`${blocker}_${bIdx}`}>{blocker}</li>
                ))}
              </ul>
            </div>
          )}

          {entities.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">الكيانات المرصودة</p>
              <div className="flex flex-wrap gap-1.5">
                {entities.map((ent) => (
                  <span key={ent} className="rounded bg-surface-subtle px-2 py-0.5 font-mono text-[10px] text-foreground">
                    {ent}
                  </span>
                ))}
              </div>
            </div>
          )}

          {decisions.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-medium text-muted-foreground">قرارات الاعتماد المُمرَّرة</p>
              <div className="flex flex-wrap gap-1.5">
                {decisions.map((dec) => (
                  <span key={dec.draftId} className="rounded border border-border/70 px-2 py-0.5 text-[10px] text-muted-foreground">
                    {dec.actionType ? approvalToolLabel(dec.actionType, {}) : dec.draftId}:{' '}
                    {DRAFT_STATUS_LABELS[String(dec.status || '').toLowerCase()] || dec.status}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            {entries.map((entry, idx) => (
              <div key={`${entry.agentId}_${idx}`} className="rounded-lg border border-border/60 bg-card p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{entry.agentName}</span>
                  {entry.wave && <span className="font-mono text-[10px] tabular-nums text-muted-foreground">W{entry.wave}</span>}
                </div>
                {entry.metrics && Object.keys(entry.metrics).length > 0 && (
                  <dl className="grid grid-cols-2 gap-1 text-[11px]">
                    {Object.entries(entry.metrics).slice(0, 6).map(([k, v]) => (
                      <div key={k} className="truncate">
                        <dt className="inline text-muted-foreground">{k}: </dt>
                        <dd className="inline font-mono tabular-nums text-foreground">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {entry.keyFacts && entry.keyFacts.length > 0 && (
                  <div className="pt-1 border-t border-border/40 space-y-0.5">
                    <p className="text-[10px] font-medium text-muted-foreground">حقائق رئيسية</p>
                    <ul className="list-disc ps-4 space-y-0.5 text-[11px] text-foreground">
                      {entry.keyFacts.slice(0, 5).map((fact, fIdx) => (
                        <li key={fIdx}>{fact}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
