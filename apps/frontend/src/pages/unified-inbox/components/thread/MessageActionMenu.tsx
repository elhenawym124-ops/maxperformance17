import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRightIcon,
  ArrowUturnLeftIcon,
  FaceSmileIcon,
  StarIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import { StarIcon as StarSolidIcon } from '@heroicons/react/24/solid';
import type { UnifiedMessage } from '../../types/unifiedInboxTypes';

const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

export interface MessageActionMenuProps {
  message: UnifiedMessage;
  onReply: (message: UnifiedMessage) => void;
  onReact: (message: UnifiedMessage, emoji: string) => void;
  onStar: (message: UnifiedMessage) => void;
  onForward: (message: UnifiedMessage) => void;
  onDelete: (message: UnifiedMessage) => void;
}

export const MessageActionMenu: React.FC<MessageActionMenuProps> = ({
  message,
  onReply,
  onReact,
  onStar,
  onForward,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [pickerOpen, setPickerOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pickerOpen) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  const isStarred = Boolean(
    message.isStarred ?? message.metadata?.['isStarred'],
  );

  return (
    <div
      className="mp-msg-actions"
      ref={containerRef}
      role="toolbar"
      aria-label={String(t('unifiedInbox.messageActions'))}
    >
      <button
        type="button"
        className="mp-msg-action"
        onClick={() => onReply(message)}
        title={String(t('unifiedInbox.reply'))}
        aria-label={String(t('unifiedInbox.reply'))}
      >
        <ArrowUturnLeftIcon className="mp-msg-action__icon" aria-hidden="true" />
      </button>

      <button
        type="button"
        className="mp-msg-action"
        data-active={pickerOpen}
        aria-haspopup="menu"
        aria-expanded={pickerOpen}
        onClick={() => setPickerOpen((current) => !current)}
        title={String(t('unifiedInbox.addReaction'))}
        aria-label={String(t('unifiedInbox.addReaction'))}
      >
        <FaceSmileIcon className="mp-msg-action__icon" aria-hidden="true" />
      </button>

      <button
        type="button"
        className="mp-msg-action"
        data-active={isStarred}
        onClick={() => onStar(message)}
        title={String(
          t(
            isStarred
              ? 'unifiedInbox.unstarMessage'
              : 'unifiedInbox.starMessage',
          ),
        )}
        aria-label={String(
          t(
            isStarred
              ? 'unifiedInbox.unstarMessage'
              : 'unifiedInbox.starMessage',
          ),
        )}
      >
        {isStarred ? (
          <StarSolidIcon className="mp-msg-action__icon" aria-hidden="true" />
        ) : (
          <StarIcon className="mp-msg-action__icon" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        className="mp-msg-action"
        onClick={() => onForward(message)}
        title={String(t('unifiedInbox.forward'))}
        aria-label={String(t('unifiedInbox.forward'))}
      >
        <ArrowRightIcon className="mp-msg-action__icon" aria-hidden="true" />
      </button>

      {message.isFromCustomer ? null : (
        <button
          type="button"
          className="mp-msg-action"
          data-tone="danger"
          onClick={() => onDelete(message)}
          title={String(t('unifiedInbox.deleteMessage'))}
          aria-label={String(t('unifiedInbox.deleteMessage'))}
        >
          <TrashIcon className="mp-msg-action__icon" aria-hidden="true" />
        </button>
      )}

      {pickerOpen ? (
        <div
          className="mp-popover mp-msg-react-popover"
          role="menu"
          aria-label={String(t('unifiedInbox.addReaction'))}
        >
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="mp-msg-react-option"
              role="menuitem"
              onClick={() => {
                setPickerOpen(false);
                onReact(message, emoji);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default MessageActionMenu;
