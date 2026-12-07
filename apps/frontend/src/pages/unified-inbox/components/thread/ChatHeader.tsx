import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon, CheckCircleIcon, ChevronDownIcon, ClockIcon, EllipsisHorizontalIcon, ShoppingCartIcon, UserCircleIcon } from '@heroicons/react/24/outline';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';
import {
  MoreMenu,
  STATUS_KEYS,
  SnoozeMenu,
  StatusMenu,
  normalizeStatus,
} from './ChatHeaderMenus';

type ChatMenu = 'status' | 'snooze' | 'more';

const PLATFORM_KEYS = {
  facebook: 'unifiedInbox.platforms.facebook',
  instagram: 'unifiedInbox.platforms.instagram',
  whatsapp: 'unifiedInbox.platforms.whatsapp',
  telegram: 'unifiedInbox.platforms.telegram',
} as const;

const PLATFORM_BADGE: Record<UnifiedConversation['platform'], string> = {
  facebook: 'f',
  instagram: 'IG',
  whatsapp: 'WA',
  telegram: 'TG',
};

export interface ChatHeaderProps {
  conversation: UnifiedConversation;
  status: string;
  onStatusChange: (status: string) => void;
  aiEnabled: boolean;
  onToggleAi: () => void;
  onOpenQuickOrder: () => void;
  onMarkResolved: () => void;
  onSnooze: (until: string) => void;
  onTogglePriority: () => void;
  onCopyLink: () => void;
  onDeleteConversation: () => void;
  onBlockCustomer: () => void;
  onMarkUnread: () => void;
  showProfilePanel: boolean;
  onToggleProfilePanel: () => void;
  onBack: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  conversation,
  status,
  onStatusChange,
  aiEnabled,
  onToggleAi,
  onOpenQuickOrder,
  onMarkResolved,
  onSnooze,
  onTogglePriority,
  onCopyLink,
  onDeleteConversation,
  onBlockCustomer,
  onMarkUnread,
  showProfilePanel,
  onToggleProfilePanel,
  onBack,
}) => {
  const { t } = useTranslation();
  const [openMenu, setOpenMenu] = useState<ChatMenu | null>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const closeMenu = useCallback(() => setOpenMenu(null), []);

  useEffect(() => {
    if (!openMenu) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (!actionsRef.current?.contains(event.target as Node)) closeMenu();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu, closeMenu]);

  const metadata = conversation.metadata || {};
  const rawContext =
    typeof metadata['pageName'] === 'string'
      ? metadata['pageName']
      : typeof metadata['sessionName'] === 'string'
        ? metadata['sessionName']
        : '';
  const statusValue = normalizeStatus(status);
  const platformLabel = String(t(PLATFORM_KEYS[conversation.platform]));
  const strippedContext = rawContext.startsWith(platformLabel)
    ? rawContext.slice(platformLabel.length).replace(/^[\s.:|·-]+/, '')
    : rawContext;
  const contextLabel = strippedContext === platformLabel ? '' : strippedContext;
  const aiTitle = String(
    t(aiEnabled ? 'unifiedInbox.aiToggleOn' : 'unifiedInbox.aiToggleOff'),
  );
  const profileTitle = String(
    t(showProfilePanel ? 'unifiedInbox.hideProfile' : 'unifiedInbox.showProfile'),
  );
  const initial = (conversation.contactName || '?').trim().charAt(0);

  const selectStatus = (value: typeof statusValue) => {
    closeMenu();
    if (value !== statusValue) onStatusChange(value);
  };
  const selectSnooze = (ms: number) => {
    closeMenu();
    onSnooze(new Date(Date.now() + ms).toISOString());
  };
  const toggleMenu = (menu: ChatMenu) =>
    setOpenMenu((current) => (current === menu ? null : menu));

  return (
    <header className="mp-chat-header">
      <button
        type="button"
        className="mp-icon-btn mp-chat-back"
        onClick={onBack}
        title={String(t('unifiedInbox.backToList'))}
        aria-label={String(t('unifiedInbox.backToList'))}
      >
        <ArrowRightIcon className="mp-chat-icon" aria-hidden="true" />
      </button>

      <div className="mp-chat-identity">
        <span className="mp-chat-avatar-wrap">
          <span className="mp-avatar mp-chat-avatar">
            {conversation.contactAvatar ? (
              <img src={conversation.contactAvatar} alt="" />
            ) : (
              <span className="mp-chat-avatar__initial">{initial}</span>
            )}
          </span>
          <span
            className="mp-chat-avatar__badge"
            data-platform={conversation.platform}
            title={platformLabel}
            aria-hidden="true"
          >
            {PLATFORM_BADGE[conversation.platform]}
          </span>
        </span>
        <span className="mp-chat-title">
          <span
            className="mp-chat-title__name"
            title={conversation.contactName}
            translate="no"
          >
            {conversation.contactName}
          </span>
          <span className="mp-chat-title__sub">
            <span
              className="mp-chat-status-dot"
              data-status={statusValue}
              aria-hidden="true"
            />
            <span className="mp-chat-title__platform">{platformLabel}</span>
            {contextLabel ? (
              <span className="mp-chat-title__extra" translate="no">
                {contextLabel}
              </span>
            ) : null}
          </span>
        </span>
      </div>

      <div className="mp-chat-actions" ref={actionsRef}>
        <div className="mp-chat-menu-wrap">
          <button
            type="button"
            className="mp-chip mp-chat-status-chip"
            data-active={openMenu === 'status'}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'status'}
            onClick={() => toggleMenu('status')}
          >
            <span className="mp-chat-status-chip__label">
              {t('unifiedInbox.statusLabel')}
            </span>
            <span
              className="mp-chat-status-chip__value"
              data-status={statusValue}
            >
              {t(STATUS_KEYS[statusValue])}
            </span>
            <ChevronDownIcon className="mp-chat-chevron" aria-hidden="true" />
          </button>
          {openMenu === 'status' ? (
            <StatusMenu status={statusValue} onSelect={selectStatus} />
          ) : null}
        </div>

        <button
          type="button"
          className="mp-icon-btn mp-chat-ai"
          data-active={aiEnabled}
          aria-pressed={aiEnabled}
          title={aiTitle}
          aria-label={aiTitle}
          onClick={onToggleAi}
        >
          <span className="mp-chat-ai__pill">AI</span>
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-chat-action--secondary"
          onClick={onOpenQuickOrder}
          title={String(t('unifiedInbox.quickOrder'))}
          aria-label={String(t('unifiedInbox.quickOrder'))}
        >
          <ShoppingCartIcon className="mp-chat-icon" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-chat-action--secondary"
          onClick={onMarkResolved}
          title={String(t('unifiedInbox.markAsResolved'))}
          aria-label={String(t('unifiedInbox.markAsResolved'))}
        >
          <CheckCircleIcon className="mp-chat-icon" aria-hidden="true" />
        </button>

        <div className="mp-chat-menu-wrap">
          <button
            type="button"
            className="mp-icon-btn mp-chat-action--secondary"
            data-active={openMenu === 'snooze'}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'snooze'}
            onClick={() => toggleMenu('snooze')}
            title={String(t('unifiedInbox.snooze'))}
            aria-label={String(t('unifiedInbox.snooze'))}
          >
            <ClockIcon className="mp-chat-icon" aria-hidden="true" />
          </button>
          {openMenu === 'snooze' ? (
            <SnoozeMenu onSelect={selectSnooze} />
          ) : null}
        </div>

        <div className="mp-chat-menu-wrap">
          <button
            type="button"
            className="mp-icon-btn"
            data-active={openMenu === 'more'}
            aria-haspopup="menu"
            aria-expanded={openMenu === 'more'}
            onClick={() => toggleMenu('more')}
            title={String(t('unifiedInbox.moreActions'))}
            aria-label={String(t('unifiedInbox.moreActions'))}
          >
            <EllipsisHorizontalIcon
              className="mp-chat-icon"
              aria-hidden="true"
            />
          </button>
          {openMenu === 'more' ? (
            <MoreMenu
              conversation={conversation}
              onMarkUnread={onMarkUnread}
              onCopyLink={onCopyLink}
              onTogglePriority={onTogglePriority}
              onMarkResolved={onMarkResolved}
              onBlockCustomer={onBlockCustomer}
              onDeleteConversation={onDeleteConversation}
              onDismiss={closeMenu}
            />
          ) : null}
        </div>

        <button
          type="button"
          className="mp-icon-btn"
          data-active={showProfilePanel}
          aria-pressed={showProfilePanel}
          title={profileTitle}
          aria-label={profileTitle}
          onClick={onToggleProfilePanel}
        >
          <UserCircleIcon className="mp-chat-icon" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export default ChatHeader;
