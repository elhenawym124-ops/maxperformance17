import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  BellSnoozeIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  LinkIcon,
  NoSymbolIcon,
  StarIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';

export type ThreadStatus = 'active' | 'pending' | 'resolved' | 'closed';

export const THREAD_STATUSES: ThreadStatus[] = [
  'active',
  'pending',
  'resolved',
  'closed',
];

export const STATUS_KEYS = {
  active: 'unifiedInbox.status.active',
  pending: 'unifiedInbox.status.pending',
  resolved: 'unifiedInbox.status.resolved',
  closed: 'unifiedInbox.status.closed',
} as const;

const SNOOZE_OPTIONS = [
  { key: 'unifiedInbox.snooze1h', ms: 60 * 60 * 1000 },
  { key: 'unifiedInbox.snooze3h', ms: 3 * 60 * 60 * 1000 },
  { key: 'unifiedInbox.snoozeTomorrow', ms: 24 * 60 * 60 * 1000 },
  { key: 'unifiedInbox.snoozeWeek', ms: 7 * 24 * 60 * 60 * 1000 },
] as const;

export const normalizeStatus = (raw: string): ThreadStatus => {
  const value = String(raw || '').toLowerCase();
  return (THREAD_STATUSES as string[]).includes(value)
    ? (value as ThreadStatus)
    : 'active';
};

interface StatusMenuProps {
  status: ThreadStatus;
  onSelect: (value: ThreadStatus) => void;
}

export const StatusMenu: React.FC<StatusMenuProps> = ({ status, onSelect }) => {
  const { t } = useTranslation();
  return (
    <div
      className="mp-popover mp-chat-popover"
      role="menu"
      aria-label={String(t('unifiedInbox.statusLabel'))}
    >
      {THREAD_STATUSES.map((value) => (
        <button
          key={value}
          type="button"
          role="menuitemradio"
          aria-checked={value === status}
          className="mp-menu-item"
          data-active={value === status}
          onClick={() => onSelect(value)}
        >
          <span
            className="mp-chat-status-dot"
            data-status={value}
            aria-hidden="true"
          />
          <span>{t(STATUS_KEYS[value])}</span>
        </button>
      ))}
    </div>
  );
};

interface SnoozeMenuProps {
  onSelect: (ms: number) => void;
}

export const SnoozeMenu: React.FC<SnoozeMenuProps> = ({ onSelect }) => {
  const { t } = useTranslation();
  return (
    <div
      className="mp-popover mp-chat-popover"
      role="menu"
      aria-label={String(t('unifiedInbox.snooze'))}
    >
      {SNOOZE_OPTIONS.map((option) => (
        <button
          key={option.key}
          type="button"
          className="mp-menu-item"
          role="menuitem"
          onClick={() => onSelect(option.ms)}
        >
          <BellSnoozeIcon className="mp-chat-menu-icon" aria-hidden="true" />
          <span>{t(option.key)}</span>
        </button>
      ))}
    </div>
  );
};

interface MoreMenuProps {
  conversation: UnifiedConversation;
  onMarkUnread: () => void;
  onCopyLink: () => void;
  onTogglePriority: () => void;
  onMarkResolved: () => void;
  onBlockCustomer: () => void;
  onDeleteConversation: () => void;
  onDismiss: () => void;
}

interface MenuAction {
  key: string;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  danger?: boolean;
}

export const MoreMenu: React.FC<MoreMenuProps> = ({
  conversation,
  onMarkUnread,
  onCopyLink,
  onTogglePriority,
  onMarkResolved,
  onBlockCustomer,
  onDeleteConversation,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const actions: Array<MenuAction | null> = [
    {
      key: 'unread',
      label: String(t('unifiedInbox.markUnread')),
      Icon: EnvelopeIcon,
      onSelect: onMarkUnread,
    },
    {
      key: 'copy',
      label: String(t('unifiedInbox.copyLink')),
      Icon: LinkIcon,
      onSelect: onCopyLink,
    },
    {
      key: 'pin',
      label: String(
        t(conversation.isPinned ? 'unifiedInbox.unstar' : 'unifiedInbox.star'),
      ),
      Icon: StarIcon,
      onSelect: onTogglePriority,
    },
    {
      key: 'resolve',
      label: String(t('unifiedInbox.markAsResolved')),
      Icon: CheckCircleIcon,
      onSelect: onMarkResolved,
    },
    null,
    {
      key: 'block',
      label: String(t('unifiedInbox.block')),
      Icon: NoSymbolIcon,
      onSelect: onBlockCustomer,
      danger: true,
    },
    {
      key: 'delete',
      label: String(t('unifiedInbox.deleteConversation')),
      Icon: TrashIcon,
      onSelect: onDeleteConversation,
      danger: true,
    },
  ];

  return (
    <div
      className="mp-popover mp-chat-popover"
      role="menu"
      aria-label={String(t('unifiedInbox.moreActions'))}
    >
      {actions.map((action, index) => {
        if (!action) {
          return (
            <div
              key={`separator-${index}`}
              className="mp-menu-sep"
              role="separator"
            />
          );
        }
        const ActionIcon = action.Icon;
        return (
          <button
            key={action.key}
            type="button"
            className="mp-menu-item"
            role="menuitem"
            data-tone={action.danger ? 'danger' : undefined}
            onClick={() => {
              onDismiss();
              action.onSelect();
            }}
          >
            <ActionIcon className="mp-chat-menu-icon" aria-hidden="true" />
            <span>{action.label}</span>
          </button>
        );
      })}
    </div>
  );
};
