import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  INBOX_FOLDERS,
  type InboxCounts,
  type InboxFolder,
} from '../../types/unifiedInboxViewTypes';

interface FolderTabsProps {
  folder: InboxFolder;
  onFolderChange: (folder: InboxFolder) => void;
  counts: InboxCounts;
}

const FOLDER_LABEL = {
  all: 'unifiedInbox.filters.all',
  unread: 'unifiedInbox.filters.unread',
  unreplied: 'unifiedInbox.tabs.unreplied',
  done: 'unifiedInbox.tabs.done',
  pinned: 'unifiedInbox.folders.pinned',
} as const;

export const FolderTabs: React.FC<FolderTabsProps> = ({
  folder,
  onFolderChange,
  counts,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};

  return (
    <div
      className="mp-list-folders"
      role="tablist"
      aria-label={t('unifiedInbox.pageTitle')}
    >
      {INBOX_FOLDERS.map((key) => {
        const active = folder === key;
        const count = counts[key];
        return (
          <button
            key={key}
            type="button"
            role="tab"
            id={`mp-inbox-folder-${key}`}
            aria-selected={active}
            className="mp-list-folder"
            data-active={active}
            onClick={() => onFolderChange(key)}
          >
            <span>{t(FOLDER_LABEL[key])}</span>
            {count > 0 ? (
              <span className="mp-list-count">{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};

export default FolderTabs;
