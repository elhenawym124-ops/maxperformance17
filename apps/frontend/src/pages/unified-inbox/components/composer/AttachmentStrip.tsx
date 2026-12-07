import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  DocumentIcon as FileIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';

export interface ComposerAttachment {
  url: string;
  name: string;
  type: string;
}

interface AttachmentStripProps {
  attachments: ComposerAttachment[];
  uploading: boolean;
  onRemove: (index: number) => void;
}

const IMAGE_NAME_PATTERN = /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i;

const isImageAttachment = (attachment: ComposerAttachment): boolean =>
  attachment.type === 'image' || IMAGE_NAME_PATTERN.test(attachment.url);

export const AttachmentStrip: React.FC<AttachmentStripProps> = ({
  attachments,
  uploading,
  onRemove,
}) => {
  const { t } = useTranslation();

  return (
    <div className="mp-attach" aria-busy={uploading}>
      {attachments.map((attachment, index) => (
        <div className="mp-attach__item" key={`${attachment.url}-${index}`}>
          {isImageAttachment(attachment) ? (
            <img
              className="mp-attach__img"
              src={attachment.url}
              alt={attachment.name}
              loading="lazy"
            />
          ) : (
            <div className="mp-attach__file">
              <FileIcon className="mp-composer__icon-sm" aria-hidden="true" />
              <span className="mp-attach__name">{attachment.name}</span>
            </div>
          )}
          <button
            type="button"
            className="mp-attach__remove"
            aria-label={String(t('unifiedInbox.removeFile'))}
            onClick={() => onRemove(index)}
          >
            <XMarkIcon aria-hidden="true" />
          </button>
        </div>
      ))}

      {uploading ? (
        <div
          className="mp-attach__item mp-attach__uploading"
          role="status"
          aria-label={String(t('unifiedInbox.uploading'))}
        >
          <span className="mp-composer__spinner" aria-hidden="true" />
        </div>
      ) : null}
    </div>
  );
};

export default AttachmentStrip;
