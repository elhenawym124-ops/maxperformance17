import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { XMarkIcon } from '@heroicons/react/24/outline';

interface InboxShortcutsSheetProps {
  onClose: () => void;
}

const ROWS: Array<{ keys: string; i18n: string }> = [
  { keys: '/', i18n: 'unifiedInbox.shortcuts.search' },
  { keys: 'Ctrl / ⌘ + Enter', i18n: 'unifiedInbox.shortcuts.send' },
  { keys: 'J', i18n: 'unifiedInbox.shortcuts.next' },
  { keys: 'K', i18n: 'unifiedInbox.shortcuts.prev' },
  { keys: '?', i18n: 'unifiedInbox.shortcuts.help' },
  { keys: 'Esc', i18n: 'unifiedInbox.shortcuts.close' },
];

export const InboxShortcutsSheet: React.FC<InboxShortcutsSheetProps> = ({
  onClose,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onClose]);

  return (
    <div
      className="mp-inbox-shortcuts-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="mp-inbox-shortcuts"
        role="dialog"
        aria-modal="true"
        aria-labelledby="mp-inbox-shortcuts-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mp-inbox-shortcuts__head">
          <h2 id="mp-inbox-shortcuts-title">
            {t('unifiedInbox.shortcuts.title')}
          </h2>
          <button
            type="button"
            className="mp-icon-btn"
            aria-label={t('unifiedInbox.close')}
            onClick={onClose}
          >
            <XMarkIcon className="h-4 w-4" />
          </button>
        </div>
        <ul className="mp-inbox-shortcuts__list">
          {ROWS.map((row) => (
            <li key={row.keys}>
              <span className="mp-inbox-shortcuts__keys">
                {row.keys.split(' + ').map((key) => (
                  <kbd key={key}>{key}</kbd>
                ))}
              </span>
              <span>{t(row.i18n as never)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

export default InboxShortcutsSheet;
