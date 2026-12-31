import type { Tone } from './labels';

export const ISSUE_CATEGORY_LABELS: Record<string, string> = {
  COMPLAINT: 'شكوى',
  NOTE: 'ملاحظة',
  MAINTENANCE: 'صيانة',
  OTHER: 'أخرى',
};

export const ISSUE_SEVERITY: Record<string, { label: string; tone: Tone }> = {
  HIGH: { label: 'عالية', tone: 'danger' },
  MEDIUM: { label: 'متوسطة', tone: 'warn' },
  LOW: { label: 'منخفضة', tone: 'neutral' },
};

export const ISSUE_STATUS: Record<string, { label: string; tone: Tone }> = {
  OPEN: { label: 'مفتوحة', tone: 'info' },
  RESOLVED: { label: 'تم الحل', tone: 'success' },
};
