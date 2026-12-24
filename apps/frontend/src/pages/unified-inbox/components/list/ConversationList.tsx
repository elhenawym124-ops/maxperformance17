import React from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Search, X } from 'lucide-react';

import '@/styles/unified-inbox-list.css';

import { BulkToolbar } from './BulkToolbar';
import { ChannelTabs } from './ChannelTabs';
import { ConversationListSkeleton } from './ConversationListSkeleton';
import { ConversationRow } from './ConversationRow';
import { FolderTabs } from './FolderTabs';
import { InboxEmptyState } from '../common/InboxEmptyState';
import type {
  InboxChannel,
  InboxCounts,
  InboxFolder,
} from '../../types/unifiedInboxViewTypes';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';

interface ConversationListProps {
  conversations: UnifiedConversation[];
  selectedId: string | null;
  onSelect: (conversation: UnifiedConversation) => void;
  loading: boolean;
  loadingMore: boolean;
  onScroll: (event: React.UIEvent<HTMLDivElement>) => void;
  folder: InboxFolder;
  onFolderChange: (folder: InboxFolder) => void;
  counts: InboxCounts;
  channel: InboxChannel;
  onChannelChange: (channel: InboxChannel) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  selectMode: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onBulkStatus: (status: 'resolved' | 'pending') => void;
  onClearSelection: () => void;
  onToggleStar: (id: string, pinned: boolean) => void;
  onMarkUnread: (id: string) => void;
  showCompany: boolean;
  /** Companies whose conversations could not be read. */
  missing: string[];
}

export const ConversationList: React.FC<ConversationListProps> = ({
  conversations,
  selectedId,
  onSelect,
  loading,
  loadingMore,
  onScroll,
  folder,
  onFolderChange,
  counts,
  channel,
  onChannelChange,
  searchQuery,
  onSearchChange,
  selectMode,
  selectedIds,
  onToggleSelect,
  onBulkStatus,
  onClearSelection,
  onToggleStar,
  onMarkUnread,
  showCompany,
  missing,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const searching = searchQuery.trim().length > 0;
  const showEmpty = !loading && conversations.length === 0;

  return (
    <div className="mp-list-root">
      <div className="mp-list-head">
        <div className="mp-list-search">
          <Search className="mp-list-search__icon" aria-hidden="true" />
          <input
            id="mp-inbox-search"
            type="text"
            className="mp-list-search__input"
            placeholder={t('unifiedInbox.searchPlaceholder')}
            aria-label={t('unifiedInbox.searchPlaceholder')}
            autoComplete="off"
            spellCheck={false}
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {searchQuery ? (
            <button
              type="button"
              className="mp-list-search__clear"
              aria-label={t('unifiedInbox.clearSearch')}
              title={t('unifiedInbox.clearSearch')}
              onClick={() => onSearchChange('')}
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        {selectMode ? (
          <BulkToolbar
            selectedCount={selectedIds.size}
            onBulkStatus={onBulkStatus}
            onClear={onClearSelection}
          />
        ) : (
          <div className="mp-list-filters">
            <FolderTabs
              folder={folder}
              onFolderChange={onFolderChange}
              counts={counts}
            />
            <ChannelTabs
              channel={channel}
              onChannelChange={onChannelChange}
              counts={counts}
            />
          </div>
        )}
      </div>

      {missing.length > 0 ? (
        <p role="alert" className="mp-list-missing">
          {t('unifiedInbox.companiesMissing', { names: missing.join('، ') })}
        </p>
      ) : null}

      <div
        className="mp-scroll mp-list-body"
        onScroll={onScroll}
        aria-busy={loading}
      >
        {loading ? (
          <ConversationListSkeleton rows={6} />
        ) : showEmpty ? (
          <div className="mp-list-state">
            <InboxEmptyState variant={searching ? 'no-results' : 'list'} />
          </div>
        ) : (
          conversations.map((conversation) => (
            <ConversationRow
              key={conversation.id}
              conversation={conversation}
              active={conversation.id === selectedId}
              selectMode={selectMode}
              selected={selectedIds.has(conversation.id)}
              onSelect={() => onSelect(conversation)}
              onToggleSelect={() => onToggleSelect(conversation.id)}
              onToggleStar={() => onToggleStar(conversation.id, conversation.isPinned)}
              onMarkUnread={() => onMarkUnread(conversation.id)}
              showCompany={showCompany}
            />
          ))
        )}

        {loadingMore ? (
          <div
            className="mp-list-loadmore"
            role="status"
            aria-label={t('unifiedInbox.loading')}
          >
            <Loader2 className="mp-list-spin h-4 w-4" aria-hidden="true" />
          </div>
        ) : null}
      </div>
    </div>
  );
};

export default ConversationList;
