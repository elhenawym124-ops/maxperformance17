import React from 'react';
import { useTranslation } from 'react-i18next';
import { XMarkIcon } from '@heroicons/react/24/outline';
import type { UnifiedMessage } from '../../types/unifiedInboxTypes';

interface ReplyPreviewProps {
  message: UnifiedMessage;
  senderName: string;
  onCancel: () => void;
}

export const ReplyPreview: React.FC<ReplyPreviewProps> = ({
  message,
  senderName,
  onCancel,
}) => {
  const { t } = useTranslation();
  const excerpt =
    message.content?.trim() || String(t('unifiedInbox.mediaAttachment'));

  return (
    <div className="mp-composer-reply">
      <div className="mp-composer-reply__body">
        <span className="mp-composer-reply__label">
          {t('unifiedInbox.replyingTo')}
        </span>
        <span className="mp-composer-reply__sender">{senderName}</span>
        <p className="mp-composer-reply__text">{excerpt}</p>
      </div>
      <button
        type="button"
        className="mp-icon-btn mp-composer-reply__close"
        aria-label={String(t('unifiedInbox.close'))}
        onClick={onCancel}
      >
        <XMarkIcon className="mp-composer__icon-sm" aria-hidden="true" />
      </button>
    </div>
  );
};

export default ReplyPreview;
