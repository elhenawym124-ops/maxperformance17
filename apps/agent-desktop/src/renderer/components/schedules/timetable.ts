import type { ScheduleItem } from '@shared/contract';
import { ROLE_LABELS } from '@/lib/agentPresentation';

const TASK_LABELS: Record<string, string> = {
  DAILY_BRIEFING: 'التقرير اليومي',
  DAILY_REPORT: 'التقرير اليومي',
  COMPETITOR: 'متابعة المنافسين',
  MEDIA_BUYER: 'مراجعة الإعلانات',
  AOV_SPECIALIST: 'تقرير متوسط قيمة الطلب',
  STOCK_TARGET_MONITOR: 'تقرير المخزون وهدف الشهر',
  SHIPPING: 'متابعة الشحنات',
  INVENTORY: 'متابعة المخزون',
  SALES: 'متابعة المبيعات',
  GROWTH_DIRECTOR: 'متابعة النمو',
  BROADCAST_WHATSAPP: 'رسائل واتساب الجماعية',
  BROADCAST_MESSENGER: 'رسائل ماسنجر الجماعية',
  'SHIPMENT.DELAYED': 'عند تأخر شحنة',
  'INVENTORY.LOW_STOCK': 'عند انخفاض المخزون',
  'ADS.ROAS_DROP': 'عند هبوط عائد الإعلانات (ROAS)',
  'RETURN.HIGH_VALUE': 'عند مرتجع بقيمة مرتفعة',
  'ORDER.UNCONFIRMED_TIMEOUT': 'عند تأخر تأكيد طلب',
  'COMPETITOR.PRICE_CHANGED': 'عند تغيّر سعر منافس',
};

/** A kind of scheduled work by its Arabic name; one that has none yet is just a scheduled task. */
export const taskLabel = (type: string): string =>
  TASK_LABELS[type.toUpperCase()] ?? ROLE_LABELS[type.toUpperCase()] ?? (/[\u0600-\u06FF]/.test(type) ? type : 'مهمة مجدولة');

const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const DAY_IDS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'] as const;
export const DAY_OPTIONS = DAY_IDS.map((id, index) => ({ id, label: DAYS[index] }));
const dayLabel = (id: string) => DAY_OPTIONS.find((option) => option.id === id.toUpperCase())?.label;
const EVERY = {
  DAILY: ['كل يوم', 'كل يومين', 'أيام', 'يومًا'],
  WEEKLY: ['كل أسبوع', 'كل أسبوعين', 'أسابيع', 'أسبوعًا'],
  MONTHLY: ['كل شهر', 'كل شهرين', 'أشهر', 'شهرًا'],
  HOURS: ['كل ساعة', 'كل ساعتين', 'ساعات', 'ساعة'],
  MINUTES: ['كل دقيقة', 'كل دقيقتين', 'دقائق', 'دقيقة'],
} as const;

/** "كل يوم"، "كل يومين"، "كل 3 أيام"، "كل 11 يومًا". */
function every(unit: keyof typeof EVERY, count = 1): string {
  const [one, two, few, many] = EVERY[unit];
  if (count <= 1) return one;
  if (count === 2) return two;
  return `كل ${count} ${count <= 10 ? few : many}`;
}
const at = (time: string) => `الساعة ${time}`;

function cronAr(expression = ''): string | null {
  const [minute, hour, day, month, weekday, ...rest] = expression.trim().split(/\s+/);
  if (rest.length || !weekday || month !== '*') return null;
  const anyDay = day === '*' && weekday === '*';
  const step = (field: string) => Number(/^\*\/(\d+)$/.exec(field)?.[1] ?? 0);
  if (anyDay && hour === '*' && step(minute)) return every('MINUTES', step(minute));
  if (!/^\d+$/.test(minute)) return null;
  if (anyDay && hour === '*') return every('HOURS');
  if (anyDay && step(hour)) return every('HOURS', step(hour));
  if (!/^\d+$/.test(hour)) return null;
  const time = at(`${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`);
  if (anyDay) return `${every('DAILY')} ${time}`;
  if (day === '*' && /^[0-7](,[0-7])*$/.test(weekday)) return `كل ${weekday.split(',').map((n) => DAYS[Number(n) % 7]).join(' و')} ${time}`;
  if (weekday === '*' && /^\d+$/.test(day)) return `يوم ${day} من كل شهر ${time}`;
  return null;
}

/** When it runs, in words. */
export function timetableAr(item: ScheduleItem): string {
  const time = item.targetTime ? ` ${at(item.targetTime)}` : '';
  switch (item.scheduleType) {
    case 'EVENT':
      return item.threshold != null ? `عند الحدث (الحد: ${item.threshold})` : 'تلقائيًا عند وقوع الحدث';
    case 'ONCE':
      return 'مرة واحدة';
    case 'CRON':
      return cronAr(item.cronExpression) ?? 'موعد خاص';
    case 'INTERVAL': {
      const minutes = item.intervalMinutes || 30;
      return minutes % 60 ? every('MINUTES', minutes) : every('HOURS', minutes / 60);
    }
    case 'WEEKLY': {
      const day = !(item.every && item.every > 1) && item.dayOfWeek ? dayLabel(item.dayOfWeek) : undefined;
      return day ? `كل ${day}${time}` : every(item.scheduleType, item.every) + time;
    }
    default:
      return every(item.scheduleType, item.every) + time;
  }
}

export const isToday = (iso: string | null): boolean => Boolean(iso) && new Date(iso as string).toDateString() === new Date().toDateString();

const CLOCK = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' });
const DAY = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });

/** "اليوم 20:00" or "الجمعة، 25 ديسمبر 09:00", on this computer's clock. */
export function momentAr(iso: string): string {
  const date = new Date(iso);
  return `${isToday(iso) ? 'اليوم' : DAY.format(date)} ${CLOCK.format(date)}`;
}
