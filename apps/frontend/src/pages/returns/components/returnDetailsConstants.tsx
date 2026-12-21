import React from 'react';
import {
  CheckCircle2,
  Bot,
  Phone,
  ArrowRightLeft,
  FileText,
  Edit3,
  PlusCircle,
} from 'lucide-react';

// Shared hairline input style for the return details forms.
export const RETURN_FIELD_CLASS =
  'w-full rounded-md border border-border/70 bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary disabled:cursor-not-allowed disabled:opacity-50';

export const ACTION_CONFIG: Record<
  string,
  {
    label: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
    badgeClass: string;
    dotClass: string;
  }
> = {
  REVIEWED: {
    label: 'مراجعة واعتماد المرتجع',
    icon: CheckCircle2,
    badgeClass: 'bg-success/10 text-success border-success/30',
    dotClass: 'bg-success',
  },
  AUTO_CREATED: {
    label: 'إنشاء طلب إرجاع تلقائي',
    icon: Bot,
    badgeClass: 'bg-primary/10 text-primary border-primary/30',
    dotClass: 'bg-primary',
  },
  CONTACT_ATTEMPT: {
    label: 'تسجيل محاولة تواصل',
    icon: Phone,
    badgeClass: 'bg-primary/10 text-primary border-primary/30',
    dotClass: 'bg-primary',
  },
  STATUS_CHANGE: {
    label: 'تغيير حالة المرتجع',
    icon: ArrowRightLeft,
    badgeClass: 'bg-warning/15 text-foreground border-warning/40',
    dotClass: 'bg-warning',
  },
  NOTE_ADDED: {
    label: 'ملاحظة إدارية',
    icon: FileText,
    badgeClass: 'bg-muted text-foreground border-border/70',
    dotClass: 'bg-muted-foreground',
  },
  UPDATED: {
    label: 'تعديل بيانات المرتجع',
    icon: Edit3,
    badgeClass: 'bg-primary/10 text-primary border-primary/30',
    dotClass: 'bg-primary',
  },
  CREATED: {
    label: 'إنشاء طلب إرجاع يدوي',
    icon: PlusCircle,
    badgeClass: 'bg-info/10 text-info border-info/30',
    dotClass: 'bg-info',
  },
};

const NEUTRAL_BADGE = 'bg-muted text-foreground border-border/70';

const ROLE_BADGES: Record<string, { label: string; className: string }> = {
  OWNER: { label: 'مالك الحساب', className: 'bg-warning/15 text-foreground border-warning/40' },
  ADMIN: { label: 'مدير', className: 'bg-primary/10 text-primary border-primary/30' },
  MODERATOR: { label: 'مشرف', className: 'bg-primary/10 text-primary border-primary/30' },
  EMPLOYEE: { label: 'موظف', className: NEUTRAL_BADGE },
};

export const renderRoleBadge = (role?: string) => {
  if (!role) return null;
  const badge = ROLE_BADGES[role.toUpperCase()];
  return (
    <span
      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${badge?.className ?? NEUTRAL_BADGE}`}
    >
      {badge?.label ?? role}
    </span>
  );
};

export const FIELD_LABELS: Record<string, string> = {
  responsibleParty: 'الجهة المسؤولة',
  reason: 'سبب الإرجاع',
  shippingCompany: 'شركة الشحن',
  returnType: 'نوع المرتجع',
  shippingReturnCost: 'تكلفة الشحن الراجع',
  settlementAmount: 'صافي التسوية',
  customerNotes: 'ملاحظات العميل',
  adminNotes: 'ملاحظات الإدارة',
  refundAmount: 'المبلغ المسترد',
};

export const parseResponsibleParty = (party?: string | null) => {
  if (!party) return null;
  switch (party) {
    case 'CUSTOMER':
      return 'العميل';
    case 'SHIPPING':
    case 'SHIPPING_COMPANY':
      return 'شركة الشحن';
    case 'STORE':
      return 'المتجر';
    case 'OTHER':
      return 'أخرى';
    default:
      return party;
  }
};

export const CONTACT_RESULTS_MAP: Record<string, string> = {
  NO_ANSWER: 'لم يرد',
  ANSWERED: 'تم الرد',
  BUSY: 'مشغول',
  WRONG_NUMBER: 'رقم خاطئ',
  CALL_BACK_LATER: 'إعادة اتصال لاحقاً',
};
