export interface StatusMeta {
  label: string;
  className: string;
}

export const STATUS_META: Record<string, StatusMeta> = {
  OPEN: { label: 'مفتوحة', className: 'border-primary/25 bg-primary/10 text-primary' },
  PENDING_MERCHANT: {
    label: 'بانتظار رد المتجر',
    className: 'border-warning/30 bg-warning/10 text-warning',
  },
  PENDING_CUSTOMER: {
    label: 'بانتظار رد العميل',
    className: 'border-info/30 bg-info/10 text-info',
  },
  RESOLVED: { label: 'تم الرد', className: 'border-success/30 bg-success/10 text-success' },
  CLOSED: { label: 'مغلقة', className: 'border-border/70 bg-muted text-muted-foreground' },
};

export const STATUS_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'كل الحالات' },
  { value: 'OPEN', label: 'مفتوحة' },
  { value: 'PENDING_MERCHANT', label: 'بانتظار رد المتجر' },
  { value: 'PENDING_CUSTOMER', label: 'بانتظار رد العميل' },
  { value: 'RESOLVED', label: 'تم الرد' },
  { value: 'CLOSED', label: 'مغلقة' },
];

const PROVIDER_LABELS: Record<string, string> = {
  TURBO: 'تربو',
  DEMO: 'تجريبي',
  MANUAL: 'يدوي',
  BOSTA: 'بوسطة',
  BOSTA_DEMO: 'بوسطة تجريبي',
  QP_EXPRESS: 'كيوبى إكسبريس',
  MYLERZ: 'مايلرز',
  ARAMEX: 'أرامكس',
  ARAMEX_DEMO: 'أرامكس تجريبي',
  HASHTAG: 'هاشتاج',
  MEGA: 'ميجا',
  LG_EXPRESS: 'إل جي إكسبريس',
  MAXP_NETWORK: 'شبكة ماكس بي',
};

export function providerLabel(providerKey?: string | null): string {
  if (!providerKey) return 'غير محدد';
  return PROVIDER_LABELS[providerKey] || providerKey;
}

export function statusMeta(status: string): StatusMeta {
  return (
    STATUS_META[status] || {
      label: status,
      className: 'border-border/70 bg-muted text-muted-foreground',
    }
  );
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Short Arabic relative timestamp for list rows. */
export function relativeTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const diff = Date.now() - date.getTime();
  if (diff < MINUTE) return 'الآن';
  if (diff < HOUR) return `منذ ${Math.floor(diff / MINUTE)} د`;
  if (diff < DAY) return `منذ ${Math.floor(diff / HOUR)} س`;

  const days = Math.floor(diff / DAY);
  if (days === 1) return 'أمس';
  if (days < 7) return `منذ ${days} أيام`;

  return date.toLocaleDateString('ar-EG', { day: '2-digit', month: '2-digit' });
}

/** HH:mm clock for message bubbles. */
export function clockTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

/** Day label used as the message-stream divider. */
export function dayLabel(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const today = new Date();
  const isSameDay = date.toDateString() === today.toDateString();
  if (isSameDay) return 'اليوم';
  const yesterday = new Date(today.getTime() - DAY);
  if (date.toDateString() === yesterday.toDateString()) return 'أمس';
  return date.toLocaleDateString('ar-EG', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatAmount(value?: string | number | null, currency = 'EGP'): string {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return '—';
  const formatted = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 2 }).format(numeric);
  return `${formatted} ${currency}`;
}
