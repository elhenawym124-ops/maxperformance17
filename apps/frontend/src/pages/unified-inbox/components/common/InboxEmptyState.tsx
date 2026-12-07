import React from 'react';
import { useTranslation } from 'react-i18next';
import { Inbox, MessagesSquare, SearchX } from 'lucide-react';

export type InboxEmptyStateVariant = 'chat' | 'list' | 'no-results';

interface InboxEmptyStateProps {
  variant: InboxEmptyStateVariant;
}

const ICONS = {
  chat: MessagesSquare,
  list: Inbox,
  'no-results': SearchX,
} as const;

/**
 * Shared empty surface for the chat pane (shell) and the list pane (B).
 * Copy stays minimal on purpose: one calm line, no marketing.
 */
export const InboxEmptyState: React.FC<InboxEmptyStateProps> = ({ variant }) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const Icon = ICONS[variant];

  return (
    <div className="mp-empty" data-variant={variant}>
      <span className="mp-empty__icon" aria-hidden="true">
        <Icon size={26} strokeWidth={1.5} />
      </span>
      {variant === 'chat' ? (
        <p className="mp-empty__text">{t('unifiedInbox.empty.subheader')}</p>
      ) : (
        <p className="mp-empty__title">
          {variant === 'no-results'
            ? t('unifiedInbox.noSearchResults')
            : t('unifiedInbox.noConversations')}
        </p>
      )}
    </div>
  );
};

export default InboxEmptyState;
