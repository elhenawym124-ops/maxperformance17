import React, { useEffect, useState } from 'react';
import { Code2, Loader2, Plus, Sparkles } from 'lucide-react';
import type { AgentInstructions } from '@shared/contract';
import { Dialog } from '@/components/shell/Dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';

export interface AgentInstructionsDialogProps {
  open: boolean;
  onClose: () => void;
  agentName: string;
  loading: boolean;
  ready: boolean;
  saving: boolean;
  draft: AgentInstructions;
  onChange: (next: AgentInstructions) => void;
  onRetry: () => void;
  onSave: () => void;
}

export type GuidedSectionKey = 'SOUL' | 'PERSONA' | 'MERCHANT_RULES';
export type AdvancedFileKey = keyof AgentInstructions;

export const GUIDED_INSTRUCTION_SECTIONS: Array<{
  key: GuidedSectionKey;
  label: string;
  badge?: string;
  placeholder: string;
  chips: string[];
}> = [
  {
    key: 'SOUL',
    label: 'شخصية الوكيل وأسلوبه',
    placeholder: 'صف شخصية الوكيل وطريقة رده وأسلوب تواصله معك أو مع عملائك…',
    chips: [
      'تحدث بالعامية المصرية المهذبة والواضحة.',
      'ابدأ دائمًا بملخص تنفيذي بالأرقام ثم التوصيات.',
      'اطلب موافقتي قبل أي تعديل أسعار أو ميزانية.',
    ],
  },
  {
    key: 'PERSONA',
    label: 'عن المتجر والعملاء',
    placeholder: 'أضف تفاصيل متجرك، نوع منتجاتك، الجمهور المستهدف، وسياسة الشحن والاستبدال…',
    chips: [
      'العملاء يفضّلون الرد المختصر والواضح بالسعر وتكلفة الشحن.',
      'اذكر سياسة الاستبدال بوضوح عند السؤال عن المقاسات.',
    ],
  },
  {
    key: 'MERCHANT_RULES',
    label: 'قواعد متجرك الخاصة',
    badge: 'محفوظة مع تحديثات القالب',
    placeholder: 'اكتب قواعدك الثابتة (قاعدة في كل سطر) التي لا يجب أن يكسرها الوكيل أبدًا…',
    chips: [
      'لا تعد العميل بخصم أو هدية غير موجودة في النظام.',
      'راجع توفر المخزون فعليًا قبل تأكيد أي طلب.',
      'حوّل الشكاوى الحساسة أو الاسترداد للمدير فورًا.',
    ],
  },
];

export const ADVANCED_INSTRUCTION_TABS: Array<{ key: AdvancedFileKey; label: string }> = [
  { key: 'SOUL', label: 'الهوية (SOUL)' },
  { key: 'PERSONA', label: 'المتجر (PERSONA)' },
  { key: 'MERCHANT_RULES', label: 'قواعد المتجر (MERCHANT_RULES)' },
  { key: 'AGENTS', label: 'التنسيق (AGENTS)' },
  { key: 'TOOLS', label: 'الأدوات (TOOLS)' },
];

/**
 * Merchant-friendly Arabic Instructions Editor:
 * defaults to structured Arabic sections with 1-click guidance chips,
 * while preserving the full raw Markdown 5-file editor under «وضع متقدم».
 */
export const AgentInstructionsDialog: React.FC<AgentInstructionsDialogProps> = ({
  open,
  onClose,
  agentName,
  loading,
  ready,
  saving,
  draft,
  onChange,
  onRetry,
  onSave,
}) => {
  const [mode, setMode] = useState<'guided' | 'advanced'>('guided');
  const [guidedTab, setGuidedTab] = useState<GuidedSectionKey>('SOUL');
  const [advancedTab, setAdvancedTab] = useState<AdvancedFileKey>('SOUL');

  useEffect(() => {
    if (!open) return;
    setMode('guided');
    setGuidedTab('SOUL');
    setAdvancedTab('SOUL');
  }, [open]);

  const activeGuided = GUIDED_INSTRUCTION_SECTIONS.find((s) => s.key === guidedTab) ?? GUIDED_INSTRUCTION_SECTIONS[0];

  const appendChip = (key: GuidedSectionKey, text: string) => {
    const current = (draft[key] ?? '').trim();
    if (current.includes(text)) return;
    const prefix = key === 'MERCHANT_RULES' ? '- ' : '';
    const nextValue = current ? `${current}\n${prefix}${text}` : `${prefix}${text}`;
    onChange({ ...draft, [key]: nextValue });
  };

  return (
    <Dialog open={open} onClose={onClose} title={`تعليمات وتدريب ${agentName}`} className="max-w-2xl">
      <div className="space-y-3 p-4">
        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
          <div role="tablist" aria-label="وضع تحرير التعليمات" className="inline-flex rounded-lg border border-border/70 bg-surface-subtle p-0.5">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'guided'}
              onClick={() => setMode('guided')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer',
                mode === 'guided' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Sparkles className="size-3.5" />
              تعديل مبسّط
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'advanced'}
              onClick={() => setMode('advanced')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer',
                mode === 'advanced' ? 'bg-surface font-medium text-petrol shadow-2xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Code2 className="size-3.5" />
              وضع متقدم (Markdown)
            </button>
          </div>
          {mode === 'guided' && activeGuided.badge && (
            <span className="rounded-full bg-petrol-tint px-2.5 py-0.5 text-[11px] font-medium text-petrol">
              {activeGuided.badge}
            </span>
          )}
        </div>

        {loading ? (
          <p className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            جارٍ تحميل التعليمات…
          </p>
        ) : !ready ? (
          <div role="alert" className="flex flex-col items-center gap-3 py-12 text-sm text-muted-foreground">
            تعذر تحميل ملفات التعليمات
            <Button size="md" variant="outline" onClick={onRetry}>
              إعادة المحاولة
            </Button>
          </div>
        ) : mode === 'guided' ? (
          <div className="space-y-3">
            <div role="tablist" aria-label="أقسام التعليمات" className="flex flex-wrap gap-1.5">
              {GUIDED_INSTRUCTION_SECTIONS.map((sec) => (
                <button
                  key={sec.key}
                  type="button"
                  role="tab"
                  aria-selected={guidedTab === sec.key}
                  onClick={() => setGuidedTab(sec.key)}
                  className={cn(
                    'rounded-lg border px-2.5 py-1.5 text-[12.5px] transition-colors cursor-pointer',
                    guidedTab === sec.key
                      ? 'border-petrol bg-petrol-tint font-medium text-petrol'
                      : 'border-border/70 bg-surface text-muted-foreground hover:text-foreground',
                  )}
                >
                  {sec.label}
                </button>
              ))}
            </div>

            <textarea
              value={draft[activeGuided.key] ?? ''}
              onChange={(e) => onChange({ ...draft, [activeGuided.key]: e.target.value })}
              placeholder={activeGuided.placeholder}
              rows={10}
              dir="auto"
              aria-label={activeGuided.label}
              className="w-full rounded-lg border border-border/70 bg-surface p-3 text-[13.5px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11.5px] text-muted-foreground">إضافة سريعة:</span>
              {activeGuided.chips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => appendChip(activeGuided.key, chip)}
                  className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-subtle px-2.5 py-1 text-[11.5px] text-foreground/90 transition-colors cursor-pointer hover:border-petrol/40 hover:bg-petrol-tint/50 hover:text-petrol"
                >
                  <Plus className="size-3" />
                  {chip}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            <div role="tablist" aria-label="ملفات التعليمات" className="flex flex-wrap gap-1 border-b border-border/70 pb-2">
              {ADVANCED_INSTRUCTION_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={advancedTab === tab.key}
                  onClick={() => setAdvancedTab(tab.key)}
                  className={cn(
                    'rounded-md px-2.5 py-1 text-[12.5px] transition-colors cursor-pointer',
                    advancedTab === tab.key ? 'bg-petrol-tint font-medium text-petrol' : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <textarea
              value={draft[advancedTab] ?? ''}
              onChange={(e) => onChange({ ...draft, [advancedTab]: e.target.value })}
              rows={12}
              dir="auto"
              aria-label={ADVANCED_INSTRUCTION_TABS.find((t) => t.key === advancedTab)?.label}
              className="w-full rounded-lg border border-border/70 bg-surface p-3 text-[13px] leading-relaxed text-foreground focus:border-petrol focus:outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button size="md" variant="ghost" onClick={onClose}>
            إلغاء
          </Button>
          <Button size="md" disabled={!ready || saving} onClick={onSave}>
            {saving ? 'جارٍ الحفظ…' : 'حفظ التعليمات'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
};
