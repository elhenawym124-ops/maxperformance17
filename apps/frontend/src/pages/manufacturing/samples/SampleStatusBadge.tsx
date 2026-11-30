import React from 'react';
import { SampleOrderStatus, SampleMaterialSource } from '../manufacturingApi';

interface SampleStatusBadgeProps {
  status: SampleOrderStatus;
  className?: string;
}

export const SampleStatusBadge: React.FC<SampleStatusBadgeProps> = ({ status, className = '' }) => {
  const configs: Record<SampleOrderStatus, { label: string; bg: string; text: string; border: string }> = {
    DRAFT: {
      label: 'مسودة',
      bg: 'bg-muted',
      text: 'text-zinc-700 dark:text-muted-foreground',
      border: 'border-border',
    },
    IN_PROGRESS: {
      label: 'قيد التنفيذ',
      bg: 'bg-info/10',
      text: 'text-info',
      border: 'border-blue-200 dark:border-blue-800',
    },
    APPROVED: {
      label: 'معتمدة',
      bg: 'bg-success/10',
      text: 'text-emerald-700 dark:text-success',
      border: 'border-success/30',
    },
    REJECTED: {
      label: 'مرفوضة',
      bg: 'bg-destructive/10',
      text: 'text-rose-700 dark:text-destructive',
      border: 'border-destructive/30',
    },
    CONVERTED: {
      label: 'تم التحويل لأمر تشغيل',
      bg: 'bg-primary/10',
      text: 'text-purple-700 dark:text-primary',
      border: 'border-primary/30',
    },
  };

  const config = configs[status] || configs.DRAFT;

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${config.bg} ${config.text} ${config.border} ${className}`}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current me-1.5 opacity-80" />
      {config.label}
    </span>
  );
};

export const MaterialSourceBadge: React.FC<{ source: SampleMaterialSource; className?: string }> = ({
  source,
  className = '',
}) => {
  const isCustomer = source === 'CUSTOMER';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${
        isCustomer
          ? 'bg-warning/10 text-warning border-warning/30'
          : 'bg-indigo-50 dark:bg-primary/40 text-primary dark:text-primary border-primary dark:border-primary'
      } ${className}`}
    >
      {isCustomer ? 'خامة العميل' : 'خامة من عندنا'}
    </span>
  );
};
