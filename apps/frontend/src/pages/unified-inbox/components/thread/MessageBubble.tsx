import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  CheckIcon,
  ClockIcon,
  ExclamationCircleIcon,
} from '@heroicons/react/24/outline';
import type { UnifiedMessage } from '../../types/unifiedInboxTypes';
import { isMediaOrProxyUrl } from '../../utils/unifiedInboxUtils';

export interface MessageBubbleProps {
  message: UnifiedMessage;
  children?: React.ReactNode;
}

const hasOwnAttachment = (message: UnifiedMessage, text: string): boolean => {
  const candidates = [
    message.mediaUrl,
    ...(message.attachments || []).map((attachment) => attachment?.url),
  ].filter((value): value is string => Boolean(value));
  return candidates.some((value) => value.trim() === text);
};

const resolveText = (message: UnifiedMessage): string => {
  const raw = (message.content || '').trim();
  if (!raw || isMediaOrProxyUrl(raw) || hasOwnAttachment(message, raw)) {
    return '';
  }
  return message.content || '';
};

const formatTime = (timestamp: string, language: string): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(language === 'ar' ? 'ar-EG' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
};

const DeliveryTicks: React.FC<{ status: string }> = ({ status }) => {
  const value = String(status || '').toLowerCase();
  if (value === 'sending') {
    return <ClockIcon className="mp-msg-tick" aria-hidden="true" />;
  }
  if (value === 'failed') {
    return (
      <ExclamationCircleIcon
        className="mp-msg-tick mp-msg-tick--failed"
        aria-hidden="true"
      />
    );
  }
  if (value === 'read') {
    return (
      <span className="mp-msg-tick mp-msg-tick--read" aria-hidden="true">
        <CheckIcon className="mp-msg-tick__check" />
        <CheckIcon className="mp-msg-tick__check mp-msg-tick__check--overlap" />
      </span>
    );
  }
  return (
    <span className="mp-msg-tick" aria-hidden="true">
      <CheckIcon className="mp-msg-tick__check" />
    </span>
  );
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  children,
}) => {
  const { i18n } = useTranslation();
  const isOutgoing = !message.isFromCustomer;
  const text = resolveText(message);
  const quoted = message.quotedMessage as
    | (UnifiedMessage['quotedMessage'] & { sender?: string })
    | null;

  return (
    <div className="mp-msg-bubble" data-out={isOutgoing}>
      {quoted ? (
        <div className="mp-msg-quoted">
          {quoted.sender ? (
            <span className="mp-msg-quoted__sender">{quoted.sender}</span>
          ) : null}
          <span className="mp-msg-quoted__text">{quoted.content}</span>
        </div>
      ) : null}

      {children}

      {text ? <p className="mp-msg-text">{text}</p> : null}

      <div className="mp-msg-meta">
        {message.isAIResponse ? <span className="mp-msg-ai">AI</span> : null}
        <span className="mp-msg-time">
          {formatTime(message.timestamp, i18n.language)}
        </span>
        {isOutgoing ? <DeliveryTicks status={message.status} /> : null}
      </div>
    </div>
  );
};

export default MessageBubble;
