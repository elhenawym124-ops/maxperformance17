import React, { useState } from 'react';
import { CalendarClock, Check, FileSpreadsheet, Loader2, PackageSearch, Play, TrendingUp, Truck } from 'lucide-react';
import { toast } from 'sonner';
import type { AgentRecord } from '@shared/contract';
import { Button } from '@/components/ui/button';
import { agentTitle } from '@/lib/agentPresentation';
import { bridge } from '@/lib/desktopTransport';
import { cn } from '@/lib/cn';

export interface ExecutivePlaybook {
  id: string;
  title: string;
  summary: string;
  taskType: string;
  targetTime: string;
  icon: React.ComponentType<{ className?: string }>;
  prompt: string;
}

export const EXECUTIVE_PLAYBOOKS: ExecutivePlaybook[] = [
  {
    id: 'daily-brief-csv',
    title: 'التقرير اليومي الشامل + حفظ CSV',
    summary: 'ملخص الإيرادات والطلبات المعلّقة والنواقص مع حفظ تقرير CSV جاهز لإكسل في مجلد العمل.',
    taskType: 'daily_executive_brief',
    targetTime: '09:00',
    icon: FileSpreadsheet,
    prompt:
      'جهّز التقرير التنفيذي اليومي الشامل للمتجر (مبيعات اليوم، الطلبات المعلّقة، المرتجعات، والمنتجات منخفضة المخزون)، ثم احفظ ملخصًا منظمًا في مجلد العمل المحلي بصيغة CSV باستخدام desktop_workspace_write.',
  },
  {
    id: 'pending-orders-returns',
    title: 'تدقيق الطلبات المعلّقة والمرتجعات',
    summary: 'حصر الأوردرات المتأخرة ومطابقة المرتجعات وتذاكر شركات الشحن مع خطة تحرك فورية.',
    taskType: 'pending_orders_audit',
    targetTime: '11:00',
    icon: Truck,
    prompt:
      'افحص كل الطلبات المعلّقة والمتأخرة في الشحن وطلبات المرتجعات المفتوحة اليوم، وحدّد أكبر أسباب التأخير وقائمة الطلبات التي تحتاج إجراء فوري.',
  },
  {
    id: 'cross-ads-roas',
    title: 'مقارنة إعلانات Meta وTikTok وGoogle',
    summary: 'تحليل الإنفاق والعائد (ROAS) وتكلفة الطلب عبر كل المنصات وتحديد الهدر والفرص.',
    taskType: 'cross_platform_ads_review',
    targetTime: '10:00',
    icon: TrendingUp,
    prompt:
      'اعرض مقارنة شاملة لأداء الإعلانات عبر Meta وTikTok وGoogle (الإنفاق، العائد ROAS، وتكلفة الأوردر)، وحدّد الحملات التي يجب إيقافها أو زيادة ميزانيتها.',
  },
  {
    id: 'low-stock-restock',
    title: 'فحص نواقص المخزون وإعادة التوريد',
    summary: 'رصد المنتجات والمقاسات الموشكة على النفاد وحساب معدل السحب وكميات التوريد المقترحة.',
    taskType: 'low_stock_restock_plan',
    targetTime: '09:30',
    icon: PackageSearch,
    prompt:
      'افحص المخزون المنخفض والمقاسات/الألوان الموشكة على النفاد بناءً على سرعة البيع الأخيرة، وقدّم جدولًا واضحًا بالأولويات وكميات إعادة التوريد المقترحة.',
  },
];

export interface ExecutivePlaybooksProps {
  agent: AgentRecord;
  onRun: (agentId: string, prompt: string) => void;
  compact?: boolean;
}

/** 1-click executive playbooks for the Super Orchestrator agent with instant daily scheduling. */
export const ExecutivePlaybooks: React.FC<ExecutivePlaybooksProps> = ({ agent, onRun, compact = false }) => {
  const { name } = agentTitle(agent);
  const [schedulingId, setSchedulingId] = useState<string | null>(null);
  const [scheduledIds, setScheduledIds] = useState<string[]>([]);

  const scheduleDaily = async (pb: ExecutivePlaybook) => {
    if (schedulingId || scheduledIds.includes(pb.id)) return;
    const creator = bridge().schedules?.create;
    if (!creator) {
      toast.error('تعذر الوصول لخدمة الجدولة الآن');
      return;
    }
    setSchedulingId(pb.id);
    try {
      const res = await creator({
        scheduleType: 'DAILY',
        agentId: agent.id,
        taskType: pb.taskType,
        targetTime: pb.targetTime,
        instruction: pb.prompt,
      });
      if (!res.success) {
        toast.error(res.error || 'تعذر جدولة المهمة');
        return;
      }
      setScheduledIds((prev) => [...prev, pb.id]);
      toast.success(`تمت جدولة «${pb.title}» يوميًا الساعة ${pb.targetTime} مع ${name}`);
    } finally {
      setSchedulingId(null);
    }
  };

  return (
    <section aria-label={`مهام تنفيذية جاهزة — ${name}`} className={compact ? 'pt-7' : 'space-y-2.5'}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-[13px] font-medium text-muted-foreground">مهام تنفيذية جاهزة ({name})</h2>
      </div>
      <div className={cn('grid gap-2', compact ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2')}>
        {EXECUTIVE_PLAYBOOKS.map((pb) => {
          const Icon = pb.icon;
          const isScheduled = scheduledIds.includes(pb.id);
          const isBusy = schedulingId === pb.id;
          return (
            <div
              key={pb.id}
              className="flex flex-col justify-between gap-2.5 rounded-xl border border-border/70 bg-card p-3 transition-colors hover:border-petrol/35"
            >
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg bg-petrol-tint text-petrol">
                  <Icon className="size-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-semibold leading-snug text-foreground">{pb.title}</p>
                  <p className="mt-0.5 text-[12px] leading-snug text-muted-foreground">{pb.summary}</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 pt-0.5">
                <Button size="sm" className="h-7 flex-1 gap-1.5 text-[12px]" onClick={() => onRun(agent.id, pb.prompt)}>
                  <Play className="size-3" />
                  تشغيل الآن
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 px-2.5 text-[11.5px]"
                  disabled={isBusy || isScheduled}
                  onClick={() => void scheduleDaily(pb)}
                  aria-label={`جدولة ${pb.title} يوميًا`}
                >
                  {isBusy ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : isScheduled ? (
                    <Check className="size-3 text-petrol" />
                  ) : (
                    <CalendarClock className="size-3" />
                  )}
                  <span>{isScheduled ? 'مجدول' : 'يوميًا'}</span>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
