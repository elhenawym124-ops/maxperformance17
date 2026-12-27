import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { DocumentIcon, PlayIcon } from '@heroicons/react/24/outline';
import {
  buildProxyImageUrl,
  getInboxMessageMediaUrl,
  getInboxSharedLinkUrl,
} from '@/utils/imageUrl';
import type { UnifiedMessage } from '../../types/unifiedInboxTypes';
import { isMediaOrProxyUrl } from '../../utils/unifiedInboxUtils';

type AttachmentKind = 'image' | 'video' | 'document';

interface ThreadAttachment {
  key: string;
  src: string;
  kind: AttachmentKind;
  name: string;
  index: number;
}

interface CollectedAttachment {
  url: string;
  type?: string;
  name?: string;
  index: number;
}

export interface MessageAttachmentsProps {
  message: UnifiedMessage;
  onOpenImage: (url: string) => void;
}

const IMAGE_PATTERN = /\.(jpe?g|png|gif|webp|bmp|svg)(\?|$)/i;
const VIDEO_PATTERN = /\.(mp4|mov|webm|m4v)(\?|$)/i;

const kindOf = (type: string | undefined, url: string): AttachmentKind => {
  const value = String(type || '').toLowerCase();
  if (value.includes('image') || IMAGE_PATTERN.test(url)) return 'image';
  if (value.includes('video') || VIDEO_PATTERN.test(url)) return 'video';
  return 'document';
};

const sharedLinkOf = ({ type, url }: CollectedAttachment): string => {
  const value = String(type || '').toLowerCase();
  return value === 'fallback' || value === 'file'
    ? getInboxSharedLinkUrl(url, value === 'fallback')
    : '';
};

const collectAttachments = (message: UnifiedMessage): CollectedAttachment[] => {
  if (Array.isArray(message.attachments) && message.attachments.length > 0) {
    return message.attachments
      .map((attachment, index) => ({
        url: attachment?.url || '',
        type: attachment?.type,
        name: attachment?.name,
        index:
          typeof attachment?.attachmentIndex === 'number'
            ? attachment.attachmentIndex
            : index,
      }))
      .filter((attachment) => Boolean(attachment.url));
  }
  if (message.mediaUrl) {
    return [
      {
        url: message.mediaUrl,
        type: message.mediaType || message.type,
        name: message.mediaFileName || undefined,
        index: 0,
      },
    ];
  }
  const content = (message.content || '').trim();
  if (content && isMediaOrProxyUrl(content)) {
    return [{ url: content, type: message.type, index: 0 }];
  }
  return [];
};

export const MessageAttachments: React.FC<MessageAttachmentsProps> = ({
  message,
  onOpenImage,
}) => {
  const { t } = useTranslation();
  const attachments = useMemo<ThreadAttachment[]>(
    () =>
      collectAttachments(message).map((attachment) => {
        const kind = kindOf(attachment.type, attachment.url);
        const src =
          (kind === 'document' && sharedLinkOf(attachment)) ||
          getInboxMessageMediaUrl(message.id, attachment.url, {
            attachmentIndex: attachment.index,
          });
        return {
          key: `${attachment.index}-${src}`,
          src,
          kind,
          name: (attachment.name || '').trim(),
          index: attachment.index,
        };
      }),
    [message],
  );

  if (attachments.length === 0) return null;

  const images = attachments.filter((attachment) => attachment.kind === 'image');
  const files = attachments.filter((attachment) => attachment.kind !== 'image');
  const visibleImages = images.length > 4 ? images.slice(0, 3) : images;
  const hiddenCount = images.length - visibleImages.length;

  const handleImageError = (
    event: React.SyntheticEvent<HTMLImageElement>,
    attachment: ThreadAttachment,
  ) => {
    const target = event.currentTarget;
    if (target.dataset['proxyRetried'] === 'true') return;
    target.dataset['proxyRetried'] = 'true';
    target.src = buildProxyImageUrl(null, {
      messageId: message.id,
      attachmentIndex: attachment.index,
    });
  };

  const single = visibleImages[0];

  return (
    <div className="mp-msg-attachments">
      {single && visibleImages.length === 1 ? (
        <button
          type="button"
          className="mp-msg-img mp-msg-img--single"
          onClick={() => onOpenImage(single.src)}
          aria-label={String(t('unifiedInbox.image'))}
        >
          <img
            src={single.src}
            alt=""
            loading="lazy"
            onError={(event) => handleImageError(event, single)}
          />
        </button>
      ) : null}

      {visibleImages.length > 1 ? (
        <div className="mp-msg-img-grid">
          {visibleImages.map((attachment, position) => (
            <button
              key={attachment.key}
              type="button"
              className="mp-msg-img mp-msg-img--cell"
              onClick={() => onOpenImage(attachment.src)}
              aria-label={String(t('unifiedInbox.image'))}
            >
              <img
                src={attachment.src}
                alt=""
                loading="lazy"
                onError={(event) => handleImageError(event, attachment)}
              />
              {hiddenCount > 0 && position === visibleImages.length - 1 ? (
                <span className="mp-msg-img__more">{`+${hiddenCount}`}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {files.map((attachment) => (
        <a
          key={attachment.key}
          className="mp-msg-file"
          href={attachment.src}
          target="_blank"
          rel="noopener noreferrer"
          title={attachment.name || String(t('unifiedInbox.file'))}
        >
          <span className="mp-msg-file__icon">
            {attachment.kind === 'video' ? (
              <PlayIcon aria-hidden="true" />
            ) : (
              <DocumentIcon aria-hidden="true" />
            )}
          </span>
          <span className="mp-msg-file__body">
            <span className="mp-msg-file__name">
              {attachment.name || t('unifiedInbox.file')}
            </span>
            <span className="mp-msg-file__hint">
              {attachment.kind === 'video'
                ? t('unifiedInbox.mediaAttachment')
                : t('unifiedInbox.file')}
            </span>
          </span>
        </a>
      ))}
    </div>
  );
};

export default MessageAttachments;
