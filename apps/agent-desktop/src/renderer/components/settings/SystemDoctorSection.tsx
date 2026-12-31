import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Copy, Loader2, RefreshCw, Stethoscope, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import type { DiagnosticStatus, SystemDiagnosticReport } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { bridge } from '@/lib/desktopTransport';

const STATUS_META: Record<DiagnosticStatus, { label: string; Icon: React.ElementType; tone: string }> = {
  ok: { label: 'سليم', Icon: CheckCircle2, tone: 'text-petrol bg-petrol-tint/60' },
  warn: { label: 'تنبيه', Icon: AlertTriangle, tone: 'text-persimmon-ink bg-persimmon-tint/70' },
  error: { label: 'عطل', Icon: XCircle, tone: 'text-destructive bg-destructive/10' },
};

export const SystemDoctorSection: React.FC = () => {
  const [report, setReport] = useState<SystemDiagnosticReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runCheck = useCallback(async () => {
    const diag = bridge().diagnostics;
    if (!diag) {
      setLoading(false);
      setError('أداة التشخيص غير متاحة في هذا الوضع');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await diag.run();
      if (!res.success) {
        setError(res.error || 'تعذر إجراء فحص النظام');
      } else {
        setReport(res.report);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const copySummary = async () => {
    if (!report) return;
    const lines = [
      `MaxP Agent Studio Doctor Report`,
      `Version: ${report.appVersion} | Platform: ${report.platform}`,
      `Server: ${report.serverUrl}`,
      `Checked: ${report.checkedAt}`,
      '',
      ...report.checks.map(
        (c) => `[${c.status.toUpperCase()}] ${c.label}: ${c.detail}${c.latencyMs !== undefined ? ` (${c.latencyMs}ms)` : ''}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      toast.success('تم نسخ تقرير التشخيص بدون أي بيانات سرية');
    } catch {
      toast.error('تعذر نسخ التقرير');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-card p-4">
        <div className="flex items-start gap-2.5">
          <Stethoscope className="mt-0.5 size-4 shrink-0 text-petrol" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">فحص صحة التطبيق والخدمات (System Doctor)</h3>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              يتحقق فورًا من اتصال الخادم، التشفير، الذاكرة، محرك المتصفح المدمج، مجلد العمل، وخوادم MCP المحلية.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {report && (
            <Button size="sm" variant="outline" onClick={() => void copySummary()}>
              <Copy className="size-3.5" />
              نسخ التقرير
            </Button>
          )}
          <Button size="sm" onClick={() => void runCheck()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            فحص الآن
          </Button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[13px] text-destructive">
          {error}
        </p>
      )}

      {loading && !report ? (
        <div role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          جارٍ فحص مكونات النظام…
        </div>
      ) : report ? (
        <>
          <ul className="space-y-2" data-testid="system-doctor-list">
            {report.checks.map((check) => {
              const meta = STATUS_META[check.status];
              const Icon = meta.Icon;
              return (
                <li
                  key={check.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-border/70 bg-card px-4 py-3"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <Icon className={cn('mt-0.5 size-4 shrink-0', check.status === 'ok' ? 'text-petrol' : check.status === 'warn' ? 'text-persimmon-ink' : 'text-destructive')} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground">{check.label}</p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground">{check.detail}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {check.latencyMs !== undefined && (
                      <span dir="ltr" className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
                        {check.latencyMs}ms
                      </span>
                    )}
                    <span className={cn('rounded-full px-2 py-0.5 text-[11px] font-medium', meta.tone)}>
                      {meta.label}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="font-mono text-[11.5px] tabular-nums text-muted-foreground">
            الإصدار {report.appVersion} · {report.platform} · {report.serverUrl}
          </p>
        </>
      ) : null}
    </div>
  );
};
