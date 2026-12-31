export type Tone = 'success' | 'warn' | 'danger' | 'info' | 'neutral' | 'accent';

export const SESSION_STATUS: Record<string, { label: string; tone: Tone }> = {
  SCHEDULED: { label: 'مجدولة', tone: 'info' },
  CONFIRMED: { label: 'مؤكدة', tone: 'success' },
  COMPLETED: { label: 'مكتملة', tone: 'success' },
  CANCELLED: { label: 'ملغاة', tone: 'danger' },
  NO_SHOW: { label: 'لم يحضر', tone: 'warn' },
};

export const PAYMENT_STATUS: Record<string, { label: string; tone: Tone }> = {
  COMPLETED: { label: 'مكتملة', tone: 'success' },
  PARTIALLY_REVERSED: { label: 'مستردة جزئيًا', tone: 'warn' },
  REVERSED: { label: 'مستردة', tone: 'danger' },
  PENDING: { label: 'معلقة', tone: 'warn' },
  PAID: { label: 'مدفوع', tone: 'success' },
  PARTIAL: { label: 'جزئي', tone: 'warn' },
  PARTIALLY_PAID: { label: 'مدفوع جزئيًا', tone: 'warn' },
  UNPAID: { label: 'غير مدفوع', tone: 'danger' },
};

export const PAYMENT_METHODS: Record<string, string> = {
  CASH: 'نقدي',
  TRANSFER: 'تحويل',
  WALLET: 'محفظة',
  CARD: 'بطاقة',
  INSTAPAY: 'إنستاباي',
  OTHER: 'أخرى',
};

export const PAYMENT_SOURCES: Record<string, string> = {
  ADMIN: 'إدارة',
  PARENT_WALLET: 'محفظة ولي الأمر',
  GROUP: 'مجموعة',
  INSTALLMENT: 'قسط',
  SYSTEM: 'نظام',
  BACKFILL: 'ترحيل',
  RENEWAL: 'تجديد',
};

export const ROLE_LABELS: Record<string, string> = {
  OWNER: 'المالك',
  COMPANY_ADMIN: 'مدير الشركة',
  SUPER_ADMIN: 'سوبر أدمن',
  MANAGER: 'مدير',
  TEAM_LEADER: 'قائد فريق',
  MODERATOR: 'مشرف',
  AGENT: 'موظف',
  ACCOUNTANT: 'محاسب',
  CASHIER: 'كاشير',
};

export const ATTENDANCE_OPTIONS = [
  { value: 'PRESENT', label: 'حاضر' },
  { value: 'ABSENT', label: 'غائب' },
  { value: 'EXCUSED', label: 'معذور' },
] as const;
