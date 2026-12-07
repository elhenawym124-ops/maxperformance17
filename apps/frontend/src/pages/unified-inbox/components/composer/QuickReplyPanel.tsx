import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MagnifyingGlassIcon } from '@heroicons/react/24/outline';

const SEARCH_THRESHOLD = 8;

interface QuickReplyPanelProps {
  items: any[];
  onSelect: (item: any) => void;
}

const matchesQuery = (item: any, needle: string): boolean => {
  const title = typeof item?.title === 'string' ? item.title : '';
  const content = typeof item?.content === 'string' ? item.content : '';
  return `${title} ${content}`.toLowerCase().includes(needle);
};

export const QuickReplyPanel: React.FC<QuickReplyPanelProps> = ({
  items,
  onSelect,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const showSearch = items.length > SEARCH_THRESHOLD;

  const visibleItems = useMemo(
    () => (needle ? items.filter((item) => matchesQuery(item, needle)) : items),
    [items, needle],
  );

  let emptyText = String(t('unifiedInbox.noQuickReplies'));
  if (needle) emptyText = String(t('common.noResults'));

  return (
    <div
      className="mp-popover mp-quick"
      role="dialog"
      aria-label={String(t('unifiedInbox.quickReplies'))}
    >
      {showSearch ? (
        <div className="mp-quick__search">
          <MagnifyingGlassIcon
            className="mp-composer__icon-sm"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={String(t('common.search'))}
            aria-label={String(t('common.search'))}
          />
        </div>
      ) : null}

      {visibleItems.length === 0 ? (
        <p className="mp-quick__empty">{emptyText}</p>
      ) : (
        <div className="mp-quick__list">
          {visibleItems.map((item, index) => (
            <button
              key={typeof item?.id === 'string' ? item.id : index}
              type="button"
              className="mp-quick__item"
              onClick={() => onSelect(item)}
            >
              <span className="mp-quick__title">
                {item?.title || t('unifiedInbox.untitled')}
              </span>
              {item?.content ? (
                <span className="mp-quick__content">{item.content}</span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default QuickReplyPanel;
