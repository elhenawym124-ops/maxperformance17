import React, { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';

/**
 * Tools that cannot be automatically approved from the client.
 * Authoritative list lives on the server in `agentTrustPolicyService.js`.
 */
export const NEVER_AUTOMATIC_TOOLS: ReadonlySet<string> = new Set([
  'payment_execute',
  'facebook_broadcast_24h_manage',
  'manage_agent_skill',
  'update_agent_instructions',
  'update_agent_capabilities',
  'email_send',
]);

export interface TrustPolicyDialogProps {
  open: boolean;
  onClose: () => void;
  tool: string;
  label: string;
  agentId?: string | null;
  companyId?: string;
  saveLabel?: string;
  toastAction?: { label: string; onClick: () => void };
  onSaved?: () => void;
}

export const TrustPolicyDialog: React.FC<TrustPolicyDialogProps> = ({
  open,
  onClose,
  tool,
  label,
  agentId,
  companyId,
  saveLabel,
  toastAction,
  onSaved,
}) => {
  const maxInputId = useId();
  const dailyInputId = useId();
  const [maxValue, setMaxValue] = useState('1500');
  const [dailyLimit, setDailyLimit] = useState('20');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setMaxValue('1500');
    setDailyLimit('20');
    setError('');
  }, [open, tool]);

  const handleSave = async () => {
    if (!tool) return;
    setSaving(true);
    setError('');
    try {
      const parsedMax = maxValue.trim() && Number.isFinite(Number(maxValue)) ? Number(maxValue) : null;
      const res = await bridge().control.createTrustPolicy(
        {
          tool,
          agentId: agentId || null,
          maxValue: parsedMax,
          dailyLimit: Math.max(1, Number(dailyLimit) || 20),
        },
        companyId,
      );
      if (!res.success) {
        const msg = res.error || 'تعذر حفظ سياسة الاعتماد التلقائي';
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success('تم حفظ سياسة الاعتماد التلقائي المشروط', toastAction ? { action: toastAction } : undefined);
      onSaved?.();
      onClose();
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'تعذر حفظ سياسة الاعتماد التلقائي';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="سياسة اعتماد تلقائي مشروط" className="max-w-md">
      <div className="space-y-3 p-4">
        <p className="text-[13px] text-muted-foreground">
          سيُسمح للوكيل بتنفيذ «{label}» تلقائيًا دون انتظارك طالما بقيت القيمة ضمن السقف المحدد. متاح لمالك الشركة والمدير العام فقط.
        </p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label htmlFor={maxInputId} className="mb-1 block text-[12px] font-medium text-foreground">
              السقف الأقصى (مبلغ أو نسبة)
            </label>
            <input
              id={maxInputId}
              type="number"
              value={maxValue}
              onChange={(e) => setMaxValue(e.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
            />
          </div>
          <div>
            <label htmlFor={dailyInputId} className="mb-1 block text-[12px] font-medium text-foreground">
              الحد اليومي للعمليات
            </label>
            <input
              id={dailyInputId}
              type="number"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
            />
          </div>
        </div>
        {error && (
          <p role="alert" className="text-[13px] text-destructive">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <Button size="md" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button size="md" disabled={saving || !tool} onClick={() => void handleSave()}>
            {saving ? 'جارٍ الحفظ…' : saveLabel ?? 'تفعيل السياسة'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
