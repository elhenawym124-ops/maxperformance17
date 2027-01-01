import React, { useEffect, useState } from 'react';
import { CalendarClock, ClipboardList, KeyRound, Sparkles, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { toast } from 'sonner';

const checkinKey = (scope: string) => `agent-studio:merchant-checkin:v1:${scope}`;

export interface OnboardingCheckInCardProps {
  scope: string;
  recentCount: number;
  onTryPlanMode: () => void;
  onOpenSchedules: () => void;
  onOpenVault?: () => void;
}

/**
 * Hermes `discovery/check-in.tsx` merchant activation card: appears once after the merchant has
 * completed at least 2 conversations, offering 3 high-value next steps + quick sentiment check.
 */
export const OnboardingCheckInCard: React.FC<OnboardingCheckInCardProps> = ({
  scope,
  recentCount,
  onTryPlanMode,
  onOpenSchedules,
  onOpenVault,
}) => {
  const [hidden, setHidden] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(checkinKey(scope)));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      setHidden(Boolean(localStorage.getItem(checkinKey(scope))));
    } catch {
      setHidden(false);
    }
  }, [scope]);

  if (hidden || recentCount < 2) return null;

  const retire = (value: string, toastMsg?: string) => {
    try {
      localStorage.setItem(checkinKey(scope), value);
    } catch {
      // ignore storage errors
    }
    setHidden(true);
    if (toastMsg) toast.success(toastMsg);
  };

  return (
    <section
      aria-label="كيف تسير تجربتك حتى الآن؟"
      data-testid="merchant-checkin-card"
      className="mt-6 rounded-xl border border-petrol/25 bg-petrol-tint/30 p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-petrol">
            <Sparkles className="size-3.5" />
            خطوتك التالية لرفع إنتاجية متجرك
          </div>
          <h2 className="mt-0.5 text-[15px] font-semibold text-foreground">إيه رأيك في تجربتك لحد دلوقتي؟</h2>
        </div>
        <button
          type="button"
          onClick={() => retire('dismissed')}
          aria-label="إخفاء بطاقة المتابعة"
          className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-4" />
        </button>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => {
            onTryPlanMode();
            retire('tried_plan');
          }}
          className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:border-petrol/50 cursor-pointer"
        >
          <ClipboardList className="mt-0.5 size-4 shrink-0 text-petrol" />
          <div>
            <div className="text-[12.5px] font-semibold text-foreground">جرّب وضع التخطيط (/خطة)</div>
            <div className="text-[11.5px] text-muted-foreground">خطة ومهام واضحة قبل أي تنفيذ</div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenSchedules();
            retire('tried_schedules');
          }}
          className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:border-petrol/50 cursor-pointer"
        >
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-petrol" />
          <div>
            <div className="text-[12.5px] font-semibold text-foreground">فعّل أول روتين أسبوعي</div>
            <div className="text-[11.5px] text-muted-foreground">قوالب جاهزة للمبيعات والمخزون</div>
          </div>
        </button>

        {onOpenVault && (
          <button
            type="button"
            onClick={() => {
              onOpenVault();
              retire('tried_vault');
            }}
            className="flex items-start gap-2.5 rounded-lg border border-border/70 bg-card p-3 text-start transition-colors hover:border-petrol/50 cursor-pointer"
          >
            <KeyRound className="mt-0.5 size-4 shrink-0 text-petrol" />
            <div>
              <div className="text-[12.5px] font-semibold text-foreground">جهّز خزنة الإعلانات الآمنة</div>
              <div className="text-[11.5px] text-muted-foreground">دخول تلقائي مشفّر لـ Meta وAmazon</div>
            </div>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-[12px]">
        <span className="text-muted-foreground">تقييمك السريع يساعدنا نحسّن التجربة:</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => retire('positive', 'شكرًا لتقييمك! يسعدنا إن التجربة ماشية ممتاز معاك.')}
            data-testid="checkin-positive"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-foreground hover:border-petrol hover:text-petrol cursor-pointer"
          >
            <ThumbsUp className="size-3" />
            ممتاز
          </button>
          <button
            type="button"
            onClick={() => retire('needs_work', 'تم تسجيل ملاحظتك — يمكنك استخدام «تشخيص النظام» أو «مراجعة مستقلة» في أي وقت.')}
            data-testid="checkin-improve"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-1 text-foreground hover:border-persimmon hover:text-persimmon cursor-pointer"
          >
            <ThumbsDown className="size-3" />
            محتاج تحسين
          </button>
        </div>
      </div>
    </section>
  );
};
