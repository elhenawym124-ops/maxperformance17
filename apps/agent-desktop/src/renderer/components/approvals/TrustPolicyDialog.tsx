import React, { useEffect, useId, useMemo, useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import type { CreateTrustPolicyInput, TrustPolicyItem } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';
import { FULL_PERMISSIONS_TOOL, getToolPolicyProfile, NEVER_AUTOMATIC_TOOLS } from './policyProfiles';

export { FULL_PERMISSIONS_TOOL, NEVER_AUTOMATIC_TOOLS };

export type TrustPolicyMode = 'single_tool' | 'full_permissions';

const EXPIRY_OPTIONS: Array<{ label: string; days: number | null; minutes?: number | null }> = [
  { label: 'دائم', days: null, minutes: null },
  { label: 'ساعة واحدة', days: null, minutes: 60 },
  { label: '24 ساعة', days: 1, minutes: null },
  { label: '7 أيام', days: 7, minutes: null },
  { label: '30 يومًا', days: 30, minutes: null },
];

export interface TrustPolicyDialogProps {
  open: boolean;
  onClose: () => void;
  tool: string;
  label: string;
  agentId?: string | null;
  agentName?: string;
  companyId?: string;
  initialMode?: TrustPolicyMode;
  saveLabel?: string;
  toastAction?: { label: string; onClick: () => void };
  onSaved?: (policy?: TrustPolicyItem) => void;
}

export const TrustPolicyDialog: React.FC<TrustPolicyDialogProps> = ({
  open,
  onClose,
  tool,
  label,
  agentId,
  agentName,
  companyId,
  initialMode,
  saveLabel,
  toastAction,
  onSaved,
}) => {
  const maxAmountId = useId();
  const maxPercentId = useId();
  const dailyAmountId = useId();
  const dailyLimitId = useId();
  const allowAllId = useId();
  const allowedDomainsId = useId();

  const isStandaloneFull = tool === FULL_PERMISSIONS_TOOL || initialMode === 'full_permissions';
  const [mode, setMode] = useState<TrustPolicyMode>(isStandaloneFull ? 'full_permissions' : 'single_tool');
  const [scope, setScope] = useState<'agent' | 'company'>(agentId ? 'agent' : 'company');
  const [maxValue, setMaxValue] = useState('');
  const [maxPercent, setMaxPercent] = useState('');
  const [dailyAmountLimit, setDailyAmountLimit] = useState('');
  const [dailyLimit, setDailyLimit] = useState('20');
  const [unlimitedDaily, setUnlimitedDaily] = useState(false);
  const [allowAllTools, setAllowAllTools] = useState(false);
  const [allowedDomainsText, setAllowedDomainsText] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number | null>(null);
  const [expiresInMinutes, setExpiresInMinutes] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const singleProfile = useMemo(() => getToolPolicyProfile(tool), [tool]);
  const effectiveTool = mode === 'full_permissions' ? FULL_PERMISSIONS_TOOL : tool;
  const activeProfile = useMemo(() => getToolPolicyProfile(effectiveTool), [effectiveTool]);

  useEffect(() => {
    if (!open) return;
    const nextMode: TrustPolicyMode = tool === FULL_PERMISSIONS_TOOL || initialMode === 'full_permissions'
      ? 'full_permissions'
      : 'single_tool';
    const prof = getToolPolicyProfile(tool);
    setMode(nextMode);
    setScope(agentId ? 'agent' : 'company');
    setMaxPercent(prof.supportsPercent ? '20' : '');
    setMaxValue(
      prof.kind === 'amount'
        ? '1500'
        : prof.kind === 'amount_and_percent' && tool.toLowerCase() === 'discount_create'
          ? '1500'
          : '',
    );
    setDailyAmountLimit('');
    setDailyLimit('20');
    setUnlimitedDaily(nextMode === 'full_permissions');
    setAllowAllTools(false);
    setAllowedDomainsText('');
    setExpiresInDays(null);
    setExpiresInMinutes(null);
    setError('');
  }, [open, tool, agentId, initialMode]);

  const switchMode = (next: TrustPolicyMode) => {
    setMode(next);
    setError('');
    if (next === 'full_permissions') {
      setUnlimitedDaily(true);
    } else {
      setUnlimitedDaily(false);
      if (!dailyLimit.trim()) setDailyLimit('20');
    }
  };

  const parseOptNum = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : null;
  };

  const handleSave = async () => {
    if (!effectiveTool) return;
    setError('');

    const parsedMax = activeProfile.supportsAmount ? parseOptNum(maxValue) : null;
    const parsedPercent = activeProfile.supportsPercent ? parseOptNum(maxPercent) : null;
    const parsedDailyAmount = activeProfile.supportsDailyAmount ? parseOptNum(dailyAmountLimit) : null;

    if (mode === 'single_tool' && activeProfile.requiresCeiling && parsedMax === null && parsedPercent === null && parsedDailyAmount === null) {
      setError('يجب تحديد سقف رقمي واحد على الأقل لهذا الإجراء');
      return;
    }
    if (parsedPercent !== null && (parsedPercent <= 0 || parsedPercent > 100)) {
      setError('الحد الأقصى للنسبة يجب أن يكون بين 1% و 100%');
      return;
    }

    const input: CreateTrustPolicyInput = {
      tool: effectiveTool,
      agentId: scope === 'agent' && agentId ? agentId : null,
    };

    if (mode === 'full_permissions') {
      input.allowAllTools = allowAllTools;
      input.unlimitedDaily = true;
      input.dailyLimit = null;
      if (parsedDailyAmount !== null) input.dailyAmountLimit = parsedDailyAmount;
    } else {
      if (activeProfile.supportsAmount) input.maxValue = parsedMax;
      if (activeProfile.supportsPercent && parsedPercent !== null) input.maxPercent = parsedPercent;
      if (activeProfile.supportsDailyAmount && parsedDailyAmount !== null) input.dailyAmountLimit = parsedDailyAmount;
      if (unlimitedDaily) {
        input.unlimitedDaily = true;
        input.dailyLimit = null;
      } else {
        input.dailyLimit = Math.max(1, Number(dailyLimit) || 20);
      }
    }

    if (activeProfile.supportsDomains) {
      const domains = allowedDomainsText
        .split(/[\s,،]+/)
        .map((d) => d.trim())
        .filter(Boolean);
      if (domains.length > 0) input.allowedDomains = domains;
    }

    if (expiresInMinutes !== null) {
      input.expiresInMinutes = expiresInMinutes;
    } else if (expiresInDays !== null) {
      input.expiresInDays = expiresInDays;
    }

    setSaving(true);
    try {
      const res = await bridge().control.createTrustPolicy(input, companyId);
      if (!res.success) {
        const msg = res.error || 'تعذر حفظ سياسة الاعتماد التلقائي';
        setError(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        mode === 'full_permissions'
          ? 'تم تفعيل كامل الصلاحيات للوكيل'
          : 'تم حفظ سياسة الاعتماد التلقائي',
        toastAction ? { action: toastAction } : undefined,
      );
      onSaved?.(res.policy);
      onClose();
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message : 'تعذر حفظ سياسة الاعتماد التلقائي';
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const canChooseSingle = Boolean(tool && tool !== FULL_PERMISSIONS_TOOL && singleProfile.kind !== 'never');
  const agentScopeLabel = agentName ? `لـ «${agentName}» فقط` : 'لهذا الوكيل فقط';
  const dialogTitle = mode === 'full_permissions' ? 'كامل الصلاحيات للوكيل' : 'سياسة اعتماد تلقائي';

  const singleDescription =
    singleProfile.kind === 'count_only'
      ? `سيُسمح بتنفيذ «${label}» تلقائيًا دون انتظارك بحد يومي محدد. متاح لمالك الشركة والمدير العام فقط.`
      : singleProfile.kind === 'amount_and_percent'
        ? `سيُسمح بتنفيذ «${label}» تلقائيًا ضمن سقف النسبة والمبلغ المحددَين. متاح لمالك الشركة والمدير العام فقط.`
        : `سيُسمح بتنفيذ «${label}» تلقائيًا طالما بقيت المبالغ ضمن السقف المحدد. متاح لمالك الشركة والمدير العام فقط.`;

  const buttonText = saving
    ? 'جارٍ الحفظ…'
    : mode === 'full_permissions'
      ? saveLabel
        ? 'تفعيل كامل الصلاحيات واعتماد الطلب'
        : 'تفعيل كامل الصلاحيات'
      : saveLabel ?? 'تفعيل السياسة';

  return (
    <Dialog open={open} onClose={onClose} title={dialogTitle} className="max-w-md">
      <div className="space-y-3.5 p-4">
        {canChooseSingle && (
          <div role="tablist" aria-label="مستوى الاعتماد التلقائي" className="grid grid-cols-2 gap-1 rounded-lg bg-surface-subtle p-1">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'single_tool'}
              onClick={() => switchMode('single_tool')}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
                mode === 'single_tool' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <ShieldCheck className="size-3.5" />
              هذا الإجراء فقط
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'full_permissions'}
              onClick={() => switchMode('full_permissions')}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer',
                mode === 'full_permissions' ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <ShieldAlert className="size-3.5" />
              كامل الصلاحيات
            </button>
          </div>
        )}

        {mode === 'single_tool' ? (
          <>
            <p className="text-[13px] text-muted-foreground">{singleDescription}</p>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {singleProfile.supportsPercent && (
                <div>
                  <label htmlFor={maxPercentId} className="mb-1 block text-[12px] font-medium text-foreground">
                    الحد الأقصى للنسبة (%)
                  </label>
                  <input
                    id={maxPercentId}
                    type="number"
                    min={1}
                    max={100}
                    placeholder="مثلًا 20"
                    value={maxPercent}
                    onChange={(e) => setMaxPercent(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
                  />
                </div>
              )}

              {singleProfile.supportsAmount && (
                <div>
                  <label htmlFor={maxAmountId} className="mb-1 block text-[12px] font-medium text-foreground">
                    السقف الأقصى للعملية (ج.م)
                  </label>
                  <input
                    id={maxAmountId}
                    type="number"
                    min={1}
                    placeholder={singleProfile.requiresCeiling && !singleProfile.supportsPercent ? 'مثلًا 1500' : 'اختياري'}
                    value={maxValue}
                    onChange={(e) => setMaxValue(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
                  />
                </div>
              )}

              {singleProfile.supportsDailyAmount && (
                <div>
                  <label htmlFor={dailyAmountId} className="mb-1 block text-[12px] font-medium text-foreground">
                    السقف الإجمالي اليومي (ج.م)
                  </label>
                  <input
                    id={dailyAmountId}
                    type="number"
                    min={1}
                    placeholder="اختياري، مثلًا 5000"
                    value={dailyAmountLimit}
                    onChange={(e) => setDailyAmountLimit(e.target.value)}
                    className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
                  />
                </div>
              )}

              <div className={cn(!singleProfile.supportsAmount && !singleProfile.supportsPercent && 'sm:col-span-2')}>
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor={dailyLimitId} className="text-[12px] font-medium text-foreground">
                    الحد اليومي للعمليات
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={unlimitedDaily}
                      onChange={(e) => setUnlimitedDaily(e.target.checked)}
                      className="accent-petrol"
                    />
                    بدون حد يومي
                  </label>
                </div>
                <input
                  id={dailyLimitId}
                  type="number"
                  min={1}
                  disabled={unlimitedDaily}
                  value={unlimitedDaily ? '' : dailyLimit}
                  placeholder={unlimitedDaily ? 'بدون حد يومي' : '20'}
                  onChange={(e) => setDailyLimit(e.target.value)}
                  className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground disabled:opacity-50"
                />
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-persimmon/30 bg-persimmon-tint p-3 text-[13px] leading-relaxed text-persimmon-ink">
              سيُسمح للوكيل بتنفيذ الإجراءات تلقائيًا دون انتظار موافقتك في محادثات المالك والمدير فقط. لا يُطبَّق هذا الوضع على قنوات العملاء أبدًا، ويمكنك إيقافه فورًا من لوحة الوكيل أو من تبويب «تلقائي».
            </div>

            <div>
              <label htmlFor={dailyAmountId} className="mb-1 block text-[12px] font-medium text-foreground">
                سقف إجمالي يومي للماليات (ج.م — اختياري)
              </label>
              <input
                id={dailyAmountId}
                type="number"
                min={1}
                placeholder="اتركه فارغًا لعدم وجود سقف مالي"
                value={dailyAmountLimit}
                onChange={(e) => setDailyAmountLimit(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm tabular-nums text-foreground"
              />
            </div>

            <label
              htmlFor={allowAllId}
              className={cn(
                'flex items-start gap-2.5 rounded-lg border p-2.5 text-[12px] leading-relaxed cursor-pointer',
                allowAllTools ? 'border-destructive/40 bg-destructive/5 text-foreground' : 'border-border/70 bg-surface text-muted-foreground',
              )}
            >
              <input
                id={allowAllId}
                type="checkbox"
                checked={allowAllTools}
                onChange={(e) => setAllowAllTools(e.target.checked)}
                className="mt-0.5 accent-destructive"
              />
              <span>
                <strong className="block font-medium text-foreground">كامل الصلاحيات بلا استثناء</strong>
                يشمل الأدوات عالية الخطورة: الدفع، البث الجماعي، إرسال الإيميلات، وتعديل تعليمات ومهارات الوكيل.
              </span>
            </label>
          </div>
        )}

        {/* Scope & Duration */}
        <div className="space-y-2.5 border-t border-border/60 pt-2.5">
          {agentId && (
            <div>
              <span className="mb-1 block text-[12px] font-medium text-foreground">نطاق التطبيق</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setScope('agent')}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors cursor-pointer',
                    scope === 'agent'
                      ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                      : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                  )}
                >
                  {agentScopeLabel}
                </button>
                <button
                  type="button"
                  onClick={() => setScope('company')}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[12px] transition-colors cursor-pointer',
                    scope === 'company'
                      ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                      : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                  )}
                >
                  لكل الوكلاء
                </button>
              </div>
            </div>
          )}

          {activeProfile.supportsDomains && (
            <div>
              <label htmlFor={allowedDomainsId} className="mb-1 block text-[12px] font-medium text-foreground">
                النطاقات المسموحة للمتصفح (اختياري)
              </label>
              <input
                id={allowedDomainsId}
                type="text"
                dir="ltr"
                placeholder="مثال: maxp.online, business.facebook.com"
                value={allowedDomainsText}
                onChange={(e) => setAllowedDomainsText(e.target.value)}
                className="h-9 w-full rounded-lg border border-border/70 bg-surface px-3 text-sm text-foreground"
              />
            </div>
          )}

          <div>
            <span className="mb-1 block text-[12px] font-medium text-foreground">مدة الصلاحية</span>
            <div className="grid grid-cols-5 gap-1.5">
              {EXPIRY_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => {
                    setExpiresInDays(opt.days);
                    setExpiresInMinutes(opt.minutes ?? null);
                  }}
                  className={cn(
                    'rounded-lg border px-1.5 py-1 text-[11px] transition-colors cursor-pointer',
                    expiresInDays === opt.days && expiresInMinutes === (opt.minutes ?? null)
                      ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                      : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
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
          <Button
            size="md"
            variant={mode === 'full_permissions' && allowAllTools ? 'destructive' : 'default'}
            disabled={saving || !effectiveTool}
            onClick={() => void handleSave()}
          >
            {buttonText}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
