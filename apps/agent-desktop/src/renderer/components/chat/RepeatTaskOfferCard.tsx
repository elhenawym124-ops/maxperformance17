import React, { useState } from 'react';
import { CalendarClock, Check, Loader2, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { bridge } from '@/lib/desktopTransport';

const REPEATABLE_PATTERNS = [
  /تقرير|ملخص|مراجعة|فحص|تحليل|جرد/i,
  /مبيعات|أوردرات|طلبات|مخزون|شحنات|مرتجعات|منافسين|حملات|إعلانات|رواتب|حضور/i,
];

const ALREADY_SCHEDULING = /جدول|مجدول|أتمتة|كل\s+يوم\s+الساعة/i;

/** Returns a concise task instruction if the user's finished turn looks worth repeating on a schedule. */
export function detectRepeatableTask(userPrompt: string | null | undefined, agentReply: string | null | undefined): string | null {
  const prompt = (userPrompt ?? '').trim();
  const reply = (agentReply ?? '').trim();
  if (prompt.length < 14 || prompt.length > 400 || reply.length < 40) return null;
  if (ALREADY_SCHEDULING.test(prompt)) return null;
  const matches = REPEATABLE_PATTERNS.every((re) => re.test(prompt));
  return matches ? prompt : null;
}

export interface RepeatTaskOfferCardProps {
  agentId: string;
  instruction: string;
  onOpenSchedules: () => void;
  onDismiss: () => void;
}

/** Dismissible one-time offer card after a repeatable task finishes: schedule daily in one click or dismiss. */
export const RepeatTaskOfferCard: React.FC<RepeatTaskOfferCardProps> = ({
  agentId,
  instruction,
  onOpenSchedules,
  onDismiss,
}) => {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const scheduleDaily = async () => {
    setSaving(true);
    try {
      const res = await bridge().schedules.create({
        scheduleType: 'DAILY',
        agentId,
        targetTime: '09:00',
        instruction,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر إنشاء الجدول');
        return;
      }
      setSaved(true);
      toast.success('تمت جدولة المهمة يوميًا الساعة 9:00 صباحًا');
      setTimeout(onDismiss, 1400);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="اقتراح تكرار المهمة"
      className="flex flex-wrap items-center gap-3 rounded-xl border border-petrol/25 bg-petrol-tint/60 px-3.5 py-2.5 text-[13px]"
    >
      <CalendarClock className="size-4 shrink-0 text-petrol" />
      <p className="min-w-0 flex-1 text-foreground">تحب أكرّرلك المهمة دي تلقائيًا في موعد ثابت؟</p>
      <div className="flex items-center gap-1.5">
        {saved ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-petrol">
            <Check className="size-3.5" />
            تمت الجدولة
          </span>
        ) : (
          <>
            <Button size="sm" disabled={saving} onClick={() => void scheduleDaily()} className="h-7 px-2.5 text-[12px]">
              {saving && <Loader2 className="size-3 animate-spin" />}
              يوميًا 9 ص
            </Button>
            <Button size="sm" variant="outline" onClick={onOpenSchedules} className="h-7 px-2.5 text-[12px]">
              تخصيص
            </Button>
          </>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="تجاهل اقتراح الجدولة"
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
};
