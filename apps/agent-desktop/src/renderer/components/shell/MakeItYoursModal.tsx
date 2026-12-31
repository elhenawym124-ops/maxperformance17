import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Globe, Layers, Network, Palette, ShieldCheck, Sparkles } from 'lucide-react';
import type { AppSettings } from '@shared/contract';
import { LayoutModeThumbnails, ThemeThumbnails } from '@/components/settings/AppearanceThumbnails';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { ACCENT_PRESETS } from '@/lib/theme';
import { Dialog } from './Dialog';

export interface MakeItYoursModalProps {
  open: boolean;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<boolean>;
  onClose: () => void;
}

const PILLARS = [
  {
    id: 'chat',
    icon: Globe,
    title: 'المحادثات والمتصفح الحي',
    example: 'شغّل الوكيل وافتح المتصفح المدمج جنبه واستلم التحكم أو أشّر بدبوس على أي عنصر.',
  },
  {
    id: 'approvals',
    icon: ShieldCheck,
    title: 'الموافقات وطابور التوجيه',
    example: 'راجع تعديلات الأسعار والحملات من كروت مكدّسة، وأضف مهام تالية للطابور أثناء العمل.',
  },
  {
    id: 'knowledge',
    icon: Network,
    title: 'المكتبة وخريطة المعرفة',
    example: 'كل الجداول والتقارير والفيديوهات في «المكتبة» وكل القواعد والذاكرة في «خريطة المعرفة».',
  },
  {
    id: 'hud',
    icon: Layers,
    title: 'النافذة العائمة فوق كل البرامج',
    example: 'اضغط Alt+Space في أي وقت وثبّت النافذة فوق Excel أو Meta Ads أو Amazon Seller.',
  },
];

/**
 * 2-step "Make It Yours" interactive onboarding & workspace personalizer (Hermes discovery-inspired).
 */
export const MakeItYoursModal: React.FC<MakeItYoursModalProps> = ({ open, settings, onUpdateSettings, onClose }) => {
  const [step, setStep] = useState<1 | 2>(1);
  const [activePillar, setActivePillar] = useState<string | null>(null);

  const finish = () => {
    void onUpdateSettings({ onboardingCompleted: true });
    setStep(1);
    onClose();
  };

  return (
    <Dialog open={open} onClose={finish} title={step === 1 ? 'مرحبًا بك في MaxP Agent Studio' : 'اجعله بطريقتك'}>
      {step === 1 ? (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-[12px] font-medium text-petrol">
            <Sparkles className="size-4" />
            <span>جولة سريعة في مساحة العمل الجديدة</span>
          </div>
          <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/70 bg-frame-sidebar/60">
            {PILLARS.map(({ id, icon: Icon, title, example }) => {
              const lit = activePillar === id;
              const dimmed = activePillar !== null && !lit;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onMouseEnter={() => setActivePillar(id)}
                    onMouseLeave={() => setActivePillar(null)}
                    onFocus={() => setActivePillar(id)}
                    onBlur={() => setActivePillar(null)}
                    className={cn(
                      'instant-hover flex w-full items-start gap-3 p-3.5 text-start cursor-pointer',
                      lit && 'bg-petrol-tint/60',
                      dimmed && 'opacity-75',
                    )}
                  >
                    <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-frame-stage text-petrol ring-1 ring-border/70">
                      <Icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="block text-[13.5px] font-semibold text-foreground">{title}</span>
                      <span className="block text-[12.5px] leading-relaxed text-muted-foreground">{example}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="flex items-center justify-between pt-1">
            <Button variant="ghost" size="sm" onClick={finish}>
              تخطّي
            </Button>
            <Button size="sm" onClick={() => setStep(2)}>
              <Palette className="size-3.5" />
              <span>اجعله بطريقتك</span>
              <ArrowLeft className="size-3.5" />
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-foreground">الثيم</span>
            <ThemeThumbnails
              value={settings.theme}
              onChange={(theme) => void onUpdateSettings({ theme })}
            />
          </div>
          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-foreground">وضع الواجهة</span>
            <LayoutModeThumbnails
              value={settings.layoutMode ?? 'pro'}
              onChange={(layoutMode) => void onUpdateSettings({ layoutMode })}
            />
          </div>
          <div className="space-y-2">
            <span className="block text-[13px] font-medium text-foreground">لون التمييز</span>
            <div className="flex flex-wrap gap-1.5">
              {ACCENT_PRESETS.map((preset) => {
                const active = (settings.accentColor || 'default') === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => void onUpdateSettings({ accentColor: preset.id === 'default' ? null : preset.id })}
                    className={cn(
                      'instant-hover inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] cursor-pointer',
                      active
                        ? 'border-petrol bg-petrol-tint font-semibold text-foreground'
                        : 'border-border/70 bg-frame-stage text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-3 rounded-full border border-border/60"
                      style={{ backgroundColor: `var(${preset.cssVar})` }}
                    />
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
              <ArrowRight className="size-3.5" />
              رجوع
            </Button>
            <Button size="sm" onClick={finish}>
              ابدأ العمل
            </Button>
          </div>
        </div>
      )}
    </Dialog>
  );
};
