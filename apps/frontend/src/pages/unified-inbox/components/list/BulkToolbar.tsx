import React from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Clock, X } from 'lucide-react';

interface BulkToolbarProps {
  selectedCount: number;
  onBulkStatus: (status: 'resolved' | 'pending') => void;
  onClear: () => void;
}

/** Compact bulk bar that replaces the folder tabs while select mode is on. */
export const BulkToolbar: React.FC<BulkToolbarProps> = ({
  selectedCount,
  onBulkStatus,
  onClear,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};

  return (
    <div className="mp-list-bulk" role="toolbar" aria-label={t('unifiedInbox.select')}>
      <span className="mp-list-bulk__count" aria-live="polite">
        {t('unifiedInbox.selectedCount', { count: selectedCount })}
      </span>
      <div className="mp-list-bulk__actions">
        <button
          type="button"
          className="mp-list-bulk__btn"
          onClick={() => onBulkStatus('resolved')}
        >
          <CheckCircle2 size={13} aria-hidden="true" />
          <span>{t('unifiedInbox.bulkResolve')}</span>
        </button>
        <button
          type="button"
          className="mp-list-bulk__btn"
          onClick={() => onBulkStatus('pending')}
        >
          <Clock size={13} aria-hidden="true" />
          <span>{t('unifiedInbox.bulkPending')}</span>
        </button>
        <button
          type="button"
          className="mp-list-bulk__btn mp-list-bulk__btn--close"
          aria-label={t('unifiedInbox.clearSelection')}
          title={t('unifiedInbox.clearSelection')}
          onClick={onClear}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
};

export default BulkToolbar;
