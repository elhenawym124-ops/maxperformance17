import React from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark, Check, Mail, Star } from 'lucide-react';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';
import {
  CHANNEL_ICONS,
  formatRowTime,
  formatUnreadCount,
  getInitial,
  lastMessageKey,
} from './listUtils';

interface ConversationRowProps {
  conversation: UnifiedConversation;
  active: boolean;
  selectMode: boolean;
  selected: boolean;
  onSelect: () => void;
  onToggleSelect: () => void;
  onToggleStar: () => void;
  onMarkUnread: () => void;
}

const ConversationRowBase: React.FC<ConversationRowProps> = ({
  conversation,
  active,
  selectMode,
  selected,
  onSelect,
  onToggleSelect,
  onToggleStar,
  onMarkUnread,
}) => {
  const { t, i18n } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
  i18n: { language: string; dir: (lng?: string) => string };
};
  const name = conversation.contactName?.trim() || t('unifiedInbox.unknown');
  const unread = conversation.unreadCount > 0;
  const ChannelIcon = CHANNEL_ICONS[conversation.platform];
  const timeLabel = formatRowTime(
    conversation.lastMessageTime,
    i18n.language,
    t('unifiedInbox.yesterday'),
  );
  const preview = conversation.lastMessage || t('unifiedInbox.noMessages');
  const youPrefix = conversation.lastMessageIsFromCustomer
    ? ''
    : t('unifiedInbox.youPrefix');
  const assigneeName = conversation.assignedTo?.name?.trim() || '';
  const showAi = conversation.aiEnabled === true;
  const showOrder = Boolean(conversation.lastOrderNumber);
  const hasBadges = showAi || showOrder || conversation.isPinned || Boolean(assigneeName);
  const pinLabel = conversation.isPinned
    ? t('unifiedInbox.unstar')
    : t('unifiedInbox.star');
  const ariaLabel = unread
    ? `${name} · ${t('unifiedInbox.unreadBadge')}`
    : name;

  const activate = () => {
    if (selectMode) onToggleSelect();
    else onSelect();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activate();
    }
  };

  const stop = (action: () => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    action();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-current={active ? 'true' : undefined}
      aria-pressed={selectMode ? selected : undefined}
      className="mp-list-row"
      data-active={active}
      data-selected={selected}
      data-unread={unread}
      data-select-mode={selectMode}
      onClick={activate}
      onKeyDown={handleKeyDown}
    >
      <div className="mp-list-row__avatar-wrap">
        <span className="mp-avatar mp-list-row__avatar">
          {conversation.contactAvatar ? (
            <img
              src={conversation.contactAvatar}
              alt=""
              loading="lazy"
              translate="no"
            />
          ) : (
            <span className="mp-list-row__initial" translate="no">
              {getInitial(conversation.contactName)}
            </span>
          )}
        </span>
        <span
          className="mp-list-row__platform"
          data-platform={conversation.platform}
          aria-hidden="true"
        >
          <ChannelIcon />
        </span>
        {selectMode ? (
          <span
            className="mp-list-row__check"
            data-checked={selected}
            aria-hidden="true"
          >
            {selected ? <Check size={12} strokeWidth={3} /> : null}
          </span>
        ) : null}
      </div>

      <div className="mp-list-row__main">
        <div className="mp-list-row__line1">
          <span className="mp-list-row__name" translate="no">
            {name}
          </span>
          <span className="mp-list-row__meta">
            <span className="mp-list-row__time">{timeLabel}</span>
            <span className="mp-list-row__actions">
              <button
                type="button"
                className="mp-list-row__action"
                data-active={conversation.isPinned}
                aria-label={pinLabel}
                title={pinLabel}
                onClick={stop(onToggleStar)}
              >
                <Star
                  size={13}
                  fill={conversation.isPinned ? 'currentColor' : 'none'}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                className="mp-list-row__action"
                aria-label={t('unifiedInbox.markUnread')}
                title={t('unifiedInbox.markUnread')}
                onClick={stop(onMarkUnread)}
              >
                <Mail size={13} aria-hidden="true" />
              </button>
            </span>
          </span>
        </div>

        <div className="mp-list-row__line2">
          <span className="mp-list-row__preview" translate="no">
            {youPrefix}
            {preview}
          </span>
          {unread ? (
            <span className="mp-badge mp-list-row__pill">
              {formatUnreadCount(conversation.unreadCount)}
            </span>
          ) : null}
        </div>

        {hasBadges ? (
          <div className="mp-list-row__badges">
            {showAi ? (
              <span className="mp-list-row__badge mp-list-row__badge--ai">AI</span>
            ) : null}
            {showOrder ? (
              <span className="mp-list-row__badge mp-list-row__badge--order">
                {conversation.lastOrderNumber}
              </span>
            ) : null}
            {conversation.isPinned ? (
              <span className="mp-list-row__pin" title={t('unifiedInbox.star')}>
                <Bookmark size={11} fill="currentColor" aria-hidden="true" />
              </span>
            ) : null}
            {assigneeName ? (
              <span
                className="mp-list-row__assignee"
                title={`${t('unifiedInbox.assignedTo')}: ${assigneeName}`}
                translate="no"
              >
                {getInitial(assigneeName)}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};

/**
 * Memoised: parent list re-renders on every keystroke/scroll; only data that
 * paints needs to invalidate a row (callbacks close over immutable ids).
 */
const arePropsEqual = (
  prev: ConversationRowProps,
  next: ConversationRowProps,
): boolean =>
  prev.active === next.active &&
  prev.selected === next.selected &&
  prev.selectMode === next.selectMode &&
  prev.conversation.id === next.conversation.id &&
  lastMessageKey(prev.conversation) === lastMessageKey(next.conversation) &&
  prev.conversation.contactName === next.conversation.contactName &&
  prev.conversation.contactAvatar === next.conversation.contactAvatar &&
  prev.conversation.platform === next.conversation.platform &&
  prev.conversation.unreadCount === next.conversation.unreadCount &&
  prev.conversation.isPinned === next.conversation.isPinned &&
  prev.conversation.aiEnabled === next.conversation.aiEnabled &&
  prev.conversation.lastOrderNumber === next.conversation.lastOrderNumber &&
  prev.conversation.assignedTo?.id === next.conversation.assignedTo?.id &&
  prev.conversation.assignedTo?.name === next.conversation.assignedTo?.name;

export const ConversationRow = React.memo(ConversationRowBase, arePropsEqual);

export default ConversationRow;
