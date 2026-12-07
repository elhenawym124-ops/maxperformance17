import React, { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../../types/unifiedInboxTypes';
import { MessageActionMenu } from './MessageActionMenu';
import { MessageAttachments } from './MessageAttachments';
import { MessageBubble } from './MessageBubble';

export interface MessageRowProps {
  message: UnifiedMessage;
  conversation: UnifiedConversation;
  isFirstInGroup: boolean;
  onReply: (message: UnifiedMessage) => void;
  onReact: (message: UnifiedMessage, emoji: string) => void;
  onStar: (message: UnifiedMessage) => void;
  onForward: (message: UnifiedMessage) => void;
  onDelete: (message: UnifiedMessage) => void;
  onOpenImage: (url: string) => void;
}

const countReactions = (message: UnifiedMessage): Array<[string, number]> => {
  const source =
    (message as unknown as { reactions?: Record<string, string> }).reactions ??
    message.metadata?.['reactions'];
  if (!source || typeof source !== 'object') return [];
  const counts = new Map<string, number>();
  Object.values(source as Record<string, unknown>).forEach((value) => {
    if (typeof value !== 'string' || !value) return;
    counts.set(value, (counts.get(value) || 0) + 1);
  });
  return Array.from(counts.entries());
};

export const MessageRow = React.memo(function MessageRow({
  message,
  conversation,
  isFirstInGroup,
  onReply,
  onReact,
  onStar,
  onForward,
  onDelete,
  onOpenImage,
}: MessageRowProps) {
  const { t } = useTranslation();
  const isOutgoing = !message.isFromCustomer;
  const reactions = useMemo(() => countReactions(message), [message]);
  const initial = (conversation.contactName || '?').trim().charAt(0);

  return (
    <div className="mp-msg-row" data-out={isOutgoing} data-first={isFirstInGroup}>
      {isOutgoing ? null : (
        <span className="mp-msg-avatar-slot">
          {isFirstInGroup ? (
            <span className="mp-avatar mp-msg-avatar">
              {conversation.contactAvatar ? (
                <img src={conversation.contactAvatar} alt="" />
              ) : (
                <span>{initial}</span>
              )}
            </span>
          ) : null}
        </span>
      )}

      <div className="mp-msg-stack">
        <div className="mp-msg-bubble-wrap">
          <MessageActionMenu
            message={message}
            onReply={onReply}
            onReact={onReact}
            onStar={onStar}
            onForward={onForward}
            onDelete={onDelete}
          />
          <MessageBubble message={message}>
            <MessageAttachments
              message={message}
              onOpenImage={onOpenImage}
            />
          </MessageBubble>
        </div>

        {reactions.length > 0 ? (
          <div className="mp-msg-reactions">
            {reactions.map(([emoji, count]) => (
              <button
                key={emoji}
                type="button"
                className="mp-msg-reaction"
                onClick={() => onReact(message, emoji)}
                title={String(t('unifiedInbox.addReaction'))}
                aria-label={String(t('unifiedInbox.addReaction'))}
              >
                <span className="mp-msg-reaction__emoji">{emoji}</span>
                <span className="mp-msg-reaction__count">{count}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
});

export default MessageRow;
