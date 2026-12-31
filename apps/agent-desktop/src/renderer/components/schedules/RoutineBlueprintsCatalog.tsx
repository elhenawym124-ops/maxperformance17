import React, { useMemo, useState } from 'react';
import { Clock, Search, Sparkles, Zap } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface RoutineBlueprint {
  id: string;
  category: 'daily' | 'ads' | 'inventory' | 'quality' | 'pricing';
  title: string;
  description: string;
  mode: 'DAILY' | 'EVENT';
  targetTime?: string;
  threshold?: string;
  preferredRoles: string[];
  instruction: string;
}

const CATEGORY_LABELS: Record<RoutineBlueprint['category'], string> = {
  daily: 'ملخصات يومية',
  ads: 'إعلانات ومبيعات',
  inventory: 'مخزون وشحن',
  quality: 'جودة خدمة العملاء',
  pricing: 'مراقبة المنافسين',
};

export const ROUTINE_BLUEPRINTS: RoutineBlueprint[] = [
  {
    id: 'daily-executive-sales',
    category: 'daily',
    title: 'ملخص مبيعات اليوم التنفيذي (10 مساءً)',
    description: 'تقرير يومي بالمبيعات، عدد الأوردرات المؤكدة، نسبة التحويل، وأعلى 5 منتجات مبيعًا.',
    mode: 'DAILY',
    targetTime: '22:00',
    preferredRoles: ['SUPER_ORCHESTRATOR', 'CEO', 'STORE_MANAGER', 'SALES'],
    instruction:
      'جهّز ملخصًا تنفيذيًا لمبيعات اليوم يتضمن: إجمالي المبيعات، عدد الطلبات المؤكدة والمعلقة، أعلى 5 منتجات، وأهم توصية واحدة لرفع المبيعات غدًا.',
  },
  {
    id: 'morning-stock-alert',
    category: 'inventory',
    title: 'إنذار نفاد المخزون الصباحي (9 صباحًا)',
    description: 'فحص يومي للأصناف التي اقتربت من حد الأمان واقتراح كميات إعادة الطلب.',
    mode: 'DAILY',
    targetTime: '09:00',
    preferredRoles: ['INVENTORY', 'STOCK_MONITOR', 'STORE_MANAGER'],
    instruction:
      'افحص الأصناف الأسرع حركة التي اقترب مخزونها من النفاد (أقل من 5 أيام تغطية)، واعرض جدولًا بالأصناف الحرجة والكمية المقترحة لإعادة التوريد.',
  },
  {
    id: 'daily-meta-roas-audit',
    category: 'ads',
    title: 'مراجعة ROAS وحملات Meta Ads (11 صباحًا)',
    description: 'كشف الحملات ذات التكلفة المرتفعة أو ROAS المنخفض واقتراح تعديل الميزانية أو الإيقاف.',
    mode: 'DAILY',
    targetTime: '11:00',
    preferredRoles: ['MEDIA_BUYER', 'MARKETING', 'GROWTH_DIRECTOR'],
    instruction:
      'راجع أداء الحملات الإعلانية لآخر 48 ساعة، وحدّد الحملات الرابحة للتوسع والحملات المستنزفة للميزانية مع توصية واضحة بالإيقاف أو تعديل الصرف.',
  },
  {
    id: 'delayed-shipments-check',
    category: 'inventory',
    title: 'متابعة الشحنات المتأخرة والمرتجعات (1 ظهرًا)',
    description: 'حصر الشحنات المتأخرة لدى شركات الشحن وتجهيز قائمة متابعة فورية لتقليل المرتجع.',
    mode: 'DAILY',
    targetTime: '13:00',
    preferredRoles: ['SHIPPING', 'STORE_MANAGER'],
    instruction:
      'اعرض كل الشحنات المتأخرة أكثر من 72 ساعة أو التي عليها محاولة توصيل فاشلة، وصنّفها حسب المحافظة مع خطة متابعة سريعة للعملاء.',
  },
  {
    id: 'daily-support-qa',
    category: 'quality',
    title: 'تدقيق ردود خدمة العملاء والأسئلة المعلّقة (8 مساءً)',
    description: 'مراجعة محادثات واتساب وماسنجر واستخراج الأسئلة المتكررة التي تحتاج إضافتها للمعرفة.',
    mode: 'DAILY',
    targetTime: '20:00',
    preferredRoles: ['WHATSAPP_SUPPORT', 'FACEBOOK_SALES_SUPPORT', 'CUSTOMER_SUPPORT'],
    instruction:
      'راجع محادثات العملاء خلال آخر 24 ساعة، وحدّد أكثر 5 أسئلة تكررت أو أي رد يحتاج تحسينًا، واقترح القاعدة أو التحديث المناسب للاعتماد.',
  },
  {
    id: 'competitor-price-drop',
    category: 'pricing',
    title: 'تنبيه تغيّر سعر المنافس بأكثر من 5%',
    description: 'أتمتة لحظية تشتغل تلقائيًا بمجرد تغيّر سعر منافس وتقترح ردًا تسعيريًا أو عرضًا بديلًا.',
    mode: 'EVENT',
    threshold: '5',
    preferredRoles: ['COMPETITOR', 'SALES', 'GROWTH_DIRECTOR'],
    instruction:
      'قارن تغيّر سعر المنافس بمنتجاتنا المشابهة وهامش الربح المتاح، واقترح إما تعديل السعر أو باقة قيمة مضافة للحفاظ على المبيعات.',
  },
];

export interface RoutineBlueprintsCatalogProps {
  onPick: (blueprint: RoutineBlueprint) => void;
}

export const RoutineBlueprintsCatalog: React.FC<RoutineBlueprintsCatalogProps> = ({ onPick }) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | RoutineBlueprint['category']>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ROUTINE_BLUEPRINTS.filter((bp) => {
      if (category !== 'all' && bp.category !== category) return false;
      if (!q) return true;
      return `${bp.title} ${bp.description} ${bp.instruction}`.toLowerCase().includes(q);
    });
  }, [category, query]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-10 pt-4" data-testid="routine-blueprints-catalog">
      <div className="mx-auto max-w-[880px] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Sparkles className="size-4 text-petrol" />
              كتالوج قوالب الروتينات الجاهزة
            </h2>
            <p className="mt-0.5 text-[12px] text-muted-foreground">
              اختر أي قالب جاهز ليُعبَّأ تلقائيًا في منشئ الأتمتة وتفعّله بضغطة زر.
            </p>
          </div>
          <div className="relative w-64 max-w-full">
            <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في القوالب…"
              aria-label="بحث في قوالب الروتينات"
              className="h-8 w-full rounded-lg border border-border/70 bg-card ps-8 pe-3 text-[12.5px] text-foreground placeholder:text-muted-foreground focus:border-petrol focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'daily', 'ads', 'inventory', 'quality', 'pricing'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                'rounded-lg px-2.5 py-1 text-[12px] transition-colors cursor-pointer',
                category === cat
                  ? 'bg-petrol-tint font-medium text-petrol'
                  : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
            >
              {cat === 'all' ? 'الكل' : CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">لا توجد قوالب مطابقة لبحثك.</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {filtered.map((bp) => (
              <button
                key={bp.id}
                type="button"
                onClick={() => onPick(bp)}
                className="flex flex-col items-start gap-2 rounded-xl border border-border/70 bg-card p-4 text-start transition-colors cursor-pointer hover:border-petrol/40 hover:bg-petrol-tint/20 active:scale-[0.99]"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="rounded-md bg-surface-subtle px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    {CATEGORY_LABELS[bp.category]}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-petrol">
                    {bp.mode === 'EVENT' ? (
                      <>
                        <Zap className="size-3" />
                        حدث تلقائي ({bp.threshold}%)
                      </>
                    ) : (
                      <>
                        <Clock className="size-3" />
                        يوميًا {bp.targetTime}
                      </>
                    )}
                  </span>
                </div>
                <p className="text-sm font-semibold text-foreground">{bp.title}</p>
                <p className="text-[12.5px] leading-relaxed text-muted-foreground">{bp.description}</p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
