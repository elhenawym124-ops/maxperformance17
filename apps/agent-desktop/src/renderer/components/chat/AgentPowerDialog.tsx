import React, { useEffect, useState } from 'react';
import { Brain, Flame, Gauge, Loader2, Scale, Zap } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface ReasoningOption {
  key: 'none' | 'low' | 'medium' | 'high' | 'max';
  label: string;
  hint: string;
  icon: React.ElementType;
}

export const REASONING_OPTIONS: ReasoningOption[] = [
  { key: 'none', label: 'فوري', hint: 'أسرع استجابة للمهام المباشرة', icon: Zap },
  { key: 'low', label: 'تفكير سريع', hint: 'تحقق موجز قبل التنفيذ', icon: Gauge },
  { key: 'medium', label: 'متزن', hint: 'قرارات متعددة الخطوات', icon: Scale },
  { key: 'high', label: 'استدلال عميق', hint: 'تحليل عميق للقرارات والتقارير المعقدة', icon: Brain },
  { key: 'max', label: 'أقصى استدلال', hint: 'أعمق مراجعة للتدقيق والعمليات الحساسة', icon: Flame },
];

export interface AgentPowerDialogProps {
  open: boolean;
  onClose: () => void;
  agent: AgentRecord;
  agentName: string;
  onSaved: (patch: Partial<AgentRecord>) => void;
}

/** Thinking-depth selector for merchants (platform manages model routing automatically). */
export const AgentPowerDialog: React.FC<AgentPowerDialogProps> = ({ open, onClose, agent, agentName, onSaved }) => {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reasoningEffort, setReasoningEffort] = useState<string>(String(agent.config?.reasoning_effort || 'medium'));
  const [existingConfig, setExistingConfig] = useState<Record<string, unknown>>(agent.config ?? {});
  const [loadedTools, setLoadedTools] = useState<string[]>(agent.allowedTools ?? []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setReasoningEffort(String(agent.config?.reasoning_effort || 'medium'));
    setExistingConfig(agent.config ?? {});
    setLoadedTools(agent.allowedTools ?? []);

    const loader = bridge().agents.profile;
    if (!loader) {
      setLoading(false);
      return;
    }
    void loader(agent.id)
      .then((res) => {
        if (!alive || !res.success) return;
        const p = res.profile;
        if (p.config) {
          setExistingConfig(p.config);
          if (typeof p.config.reasoning_effort === 'string' && p.config.reasoning_effort) {
            setReasoningEffort(p.config.reasoning_effort);
          }
        }
        if (p.allowedTools.length > 0) setLoadedTools(p.allowedTools);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [agent.allowedTools, agent.config, agent.id, open]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const nextConfig: Record<string, unknown> = {
        ...existingConfig,
        reasoning_effort: reasoningEffort,
      };
      const res = await bridge().agents.saveFiles(agent.id, {
        name: agent.name,
        role: agent.role,
        config: nextConfig,
        allowedTools: loadedTools,
        allowedSkills: agent.skills ?? [],
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر حفظ مستوى التفكير');
        return;
      }
      onSaved({ config: nextConfig });
      toast.success(`تم تحديث مستوى التفكير لـ «${agentName}»`);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title={`مستوى التفكير — ${agentName}`} className="max-w-lg">
      <div className="space-y-4 p-4">
        {loading ? (
          <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            جارٍ تحميل الإعدادات…
          </p>
        ) : (
          <div className="space-y-2">
            <span className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
              <Brain className="size-3.5 text-petrol" />
              أسلوب التفكير والاستدلال
            </span>
            <div role="radiogroup" aria-label="مستوى التفكير" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {REASONING_OPTIONS.map((opt, idx) => {
                const Icon = opt.icon;
                const active = reasoningEffort === opt.key;
                const spanFull = idx === REASONING_OPTIONS.length - 1 && REASONING_OPTIONS.length % 2 === 1;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setReasoningEffort(opt.key)}
                    className={cn(
                      'flex items-start gap-2.5 rounded-lg border p-2.5 text-start transition-colors cursor-pointer active:scale-[0.98]',
                      spanFull && 'sm:col-span-2',
                      active
                        ? 'border-petrol bg-petrol-tint/70 text-foreground'
                        : 'border-border/70 bg-card text-foreground hover:bg-surface-hover',
                    )}
                  >
                    <Icon className={cn('mt-0.5 size-4 shrink-0', active ? 'text-petrol' : 'text-muted-foreground')} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] font-medium">{opt.label}</span>
                      <span className="block text-[11px] text-muted-foreground">{opt.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
          <Button type="button" size="md" variant="ghost" onClick={onClose} disabled={saving}>
            إلغاء
          </Button>
          <Button type="button" size="md" disabled={loading || saving} onClick={() => void handleSave()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            {saving ? 'جارٍ الحفظ…' : 'حفظ الإعدادات'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
