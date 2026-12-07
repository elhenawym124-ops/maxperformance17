import React from 'react';
import { useTranslation } from 'react-i18next';

const startOfDay = (date: Date): number =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

export interface DateDividerProps {
  timestamp: string;
}

export const DateDivider: React.FC<DateDividerProps> = ({ timestamp }) => {
  const { t, i18n } = useTranslation();
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;

  const target = startOfDay(date);
  const today = startOfDay(new Date());
  let label: string;
  if (target === today) {
    label = String(t('unifiedInbox.today'));
  } else if (today - target === 24 * 60 * 60 * 1000) {
    label = String(t('unifiedInbox.yesterday'));
  } else {
    label = new Intl.DateTimeFormat(i18n.language || 'ar', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  }

  return (
    <div className="mp-thread__date">
      <span className="mp-thread__date-pill">{label}</span>
    </div>
  );
};

export default DateDivider;
