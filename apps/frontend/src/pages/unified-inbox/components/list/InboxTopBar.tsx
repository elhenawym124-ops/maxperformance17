import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  EnvelopeOpenIcon,
  QuestionMarkCircleIcon,
  UserCircleIcon,
} from '@heroicons/react/24/outline';
import type { InboxMode } from '../../types/unifiedInboxViewTypes';

interface InboxTopBarProps {
  mode: InboxMode;
  onModeChange: (mode: InboxMode) => void;
  loading: boolean;
  onRefresh: () => void;
  selectMode: boolean;
  onToggleSelectMode: () => void;
  onMarkAllRead: () => void;
  unreadTotal: number;
  onOpenShortcuts: () => void;
  showProfilePanel: boolean;
  hasSelection: boolean;
  onToggleProfilePanel: () => void;
  onOpenCatchUp: () => void;
}

export const InboxTopBar: React.FC<InboxTopBarProps> = ({
  mode,
  onModeChange,
  loading,
  onRefresh,
  selectMode,
  onToggleSelectMode,
  onMarkAllRead,
  unreadTotal,
  onOpenShortcuts,
  showProfilePanel,
  hasSelection,
  onToggleProfilePanel,
  onOpenCatchUp,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const commentsMode = mode !== 'messages';
  const profileLabel = showProfilePanel
    ? t('unifiedInbox.hideProfile')
    : t('unifiedInbox.showProfile');
  const markAllLabel = t('unifiedInbox.markAllRead');

  return (
    <header className="mp-list-topbar">
      <h1 className="mp-list-topbar__title mp-inbox__topbar-title">
        {t('unifiedInbox.pageTitle')}
      </h1>

      <div
        className="mp-list-topbar__modes"
        role="tablist"
        aria-label={t('unifiedInbox.pageTitle')}
      >
        <button
          type="button"
          role="tab"
          aria-selected={!commentsMode}
          className="mp-list-topbar__mode"
          data-active={!commentsMode}
          onClick={() => {
            if (commentsMode) onModeChange('messages');
          }}
        >
          {t('unifiedInbox.mode.messages')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={commentsMode}
          className="mp-list-topbar__mode"
          data-active={commentsMode}
          onClick={() => {
            if (!commentsMode) onModeChange('fb-comments');
          }}
        >
          {t('unifiedInbox.mode.comments')}
        </button>
      </div>

      <div className="mp-list-topbar__actions mp-inbox__topbar-actions">
        <button
          type="button"
          className="mp-icon-btn mp-list-topbar__btn"
          aria-label="ردود الفائت"
          title="ردود الفائت"
          onClick={onOpenCatchUp}
        >
          <ClockIcon className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-list-topbar__btn mp-list-topbar__btn--low"
          aria-label={markAllLabel}
          title={markAllLabel}
          onClick={onMarkAllRead}
          disabled={unreadTotal === 0}
        >
          <EnvelopeOpenIcon className="h-4 w-4" aria-hidden="true" />
          {unreadTotal > 0 ? (
            <span className="mp-list-topbar__dot" aria-hidden="true" />
          ) : null}
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-list-topbar__btn"
          aria-label={t('unifiedInbox.refresh')}
          title={t('unifiedInbox.refresh')}
          onClick={onRefresh}
        >
          <ArrowPathIcon
            className={`h-4 w-4${loading ? ' mp-list-spin' : ''}`}
            aria-hidden="true"
          />
        </button>

        <button
          type="button"
          className="mp-icon-btn mp-list-topbar__btn"
          aria-label={t('unifiedInbox.select')}
          title={t('unifiedInbox.select')}
          aria-pressed={selectMode}
          data-active={selectMode}
          onClick={onToggleSelectMode}
        >
          <CheckCircleIcon className="h-4 w-4" aria-hidden="true" />
        </button>

        {hasSelection ? (
          <button
            type="button"
            className="mp-icon-btn mp-list-topbar__btn"
            aria-label={profileLabel}
            title={profileLabel}
            aria-pressed={showProfilePanel}
            data-active={showProfilePanel}
            onClick={onToggleProfilePanel}
          >
            <UserCircleIcon className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}

        <button
          type="button"
          className="mp-icon-btn mp-list-topbar__btn mp-list-topbar__btn--low"
          aria-label={t('unifiedInbox.shortcuts.help')}
          title={t('unifiedInbox.shortcuts.help')}
          onClick={onOpenShortcuts}
        >
          <QuestionMarkCircleIcon className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </header>
  );
};

export default InboxTopBar;
