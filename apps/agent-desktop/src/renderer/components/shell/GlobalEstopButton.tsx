import React, { useEffect, useState } from 'react';
import { OctagonAlert, Play, ShieldAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Tip } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';

export interface GlobalEstopButtonProps {
  onEngaged?: () => void;
}

/**
 * Hermes-style Global Emergency Stop (ESTOP): one unmistakable switch that halts new automated
 * replies (`control.setPause(true)`) and activates the desktop browser Kill Switch immediately,
 * with a clean 1-click Resume when safe.
 */
export const GlobalEstopButton: React.FC<GlobalEstopButtonProps> = ({ onEngaged }) => {
  const [paused, setPaused] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const api = window.electronAPI?.control;
    if (!api?.getPause) return;
    let alive = true;
    void api
      .getPause()
      .then((res) => {
        if (alive && res.success) {
          setPaused(Boolean(res.paused));
          if (res.pauseReason) setReason(res.pauseReason);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const engageEstop = async () => {
    const api = window.electronAPI;
    if (!api?.control?.setPause) return;
    setBusy(true);
    try {
      const note = reason.trim() || 'إيقاف طارئ شامل (ESTOP) من تطبيق سطح المكتب';
      const [pauseRes] = await Promise.allSettled([
        api.control.setPause(true, note),
        api.browser?.setKillSwitch?.(true),
      ]);
      if (pauseRes.status === 'fulfilled' && pauseRes.value.success) {
        setPaused(true);
        setConfirmOpen(false);
        onEngaged?.();
        toast.warning('تم تفعيل الإيقاف الطارئ (ESTOP) — تم إيقاف الردود التلقائية وأتمتة المتصفح');
      } else {
        toast.error('تعذر تفعيل الإيقاف الطارئ');
      }
    } finally {
      setBusy(false);
    }
  };

  const resumeWork = async () => {
    const api = window.electronAPI;
    if (!api?.control?.setPause) return;
    setBusy(true);
    try {
      const [pauseRes] = await Promise.allSettled([
        api.control.setPause(false),
        api.browser?.setKillSwitch?.(false),
      ]);
      if (pauseRes.status === 'fulfilled' && pauseRes.value.success) {
        setPaused(false);
        setReason('');
        toast.success('تم استئناف عمل الوكلاء والمتصفح بنجاح');
      } else {
        toast.error('تعذر استئناف العمل');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-no-drag relative flex items-center">
      {paused ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void resumeWork()}
          data-testid="global-estop-resume"
          aria-label="استئناف العمل وإلغاء الإيقاف الطارئ"
          className="inline-flex h-7 items-center gap-1.5 rounded-full bg-persimmon px-2.5 text-[11.5px] font-semibold text-white shadow-xs transition-opacity hover:opacity-95 cursor-pointer disabled:opacity-60"
        >
          <ShieldAlert className="size-3.5 animate-pulse motion-reduce:animate-none" />
          <span>إيقاف طارئ مفعّل</span>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-white/20 px-1.5 py-0.5 text-[10.5px]">
            <Play className="size-2.5 fill-current" />
            استئناف
          </span>
        </button>
      ) : (
        <Tip label="إيقاف طارئ شامل (ESTOP) — تجميد الردود التلقائية والمتصفح فورًا" side="bottom">
          <button
            type="button"
            onClick={() => setConfirmOpen((v) => !v)}
            data-testid="global-estop-trigger"
            aria-label="إيقاف طارئ شامل (ESTOP)"
            aria-expanded={confirmOpen}
            className={cn(
              'instant-hover inline-flex h-7 items-center gap-1 rounded-full border border-transparent px-2 text-[11.5px] text-muted-foreground transition-colors cursor-pointer',
              'hover:border-persimmon/35 hover:bg-persimmon/10 hover:text-persimmon',
              confirmOpen && 'border-persimmon/40 bg-persimmon/10 text-persimmon',
            )}
          >
            <OctagonAlert className="size-3.5" />
            <span className="hidden sm:inline">طوارئ</span>
          </button>
        </Tip>
      )}

      {confirmOpen && !paused && (
        <div
          role="dialog"
          aria-label="تأكيد الإيقاف الطارئ"
          data-testid="global-estop-popover"
          className="absolute end-0 top-9 z-50 w-72 rounded-xl border border-persimmon/40 bg-card p-3 shadow-lg space-y-2.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-persimmon">
              <OctagonAlert className="size-4 shrink-0" />
              إيقاف طارئ شامل (ESTOP)
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              aria-label="إغلاق"
              className="rounded p-0.5 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <p className="text-[12px] leading-relaxed text-muted-foreground">
            يوقف فورًا كل الردود التلقائية للوكلاء ويُفعّل قفل أتمتة المتصفح لحين الضغط على «استئناف».
          </p>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="سبب التوقف (اختياري) — يُسجّل في سجل التدقيق"
            aria-label="سبب الإيقاف الطارئ"
            className="h-8 w-full rounded-lg border border-border bg-surface px-2.5 text-[12px] text-foreground outline-none focus:border-persimmon"
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button size="sm" variant="ghost" onClick={() => setConfirmOpen(false)}>
              إلغاء
            </Button>
            <Button
              size="sm"
              disabled={busy}
              data-testid="global-estop-confirm"
              onClick={() => void engageEstop()}
              className="bg-persimmon text-white hover:bg-persimmon/90"
            >
              تفعيل الإيقاف الآن
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};
