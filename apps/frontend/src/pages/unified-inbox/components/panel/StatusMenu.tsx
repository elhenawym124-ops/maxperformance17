import React, { useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown } from 'lucide-react';
import {
  PANEL_STATUSES,
  conversationStatusLabelKey,
  normalizeConversationStatus,
  usePopoverDismiss,
} from './panelHelpers';

interface StatusMenuProps {
  status: string;
  onChange: (status: string) => void;
  disabled?: boolean;
}

export const StatusMenu: React.FC<StatusMenuProps> = ({
  status,
  onChange,
  disabled = false,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = normalizeConversationStatus(status);
  const close = useCallback(() => setOpen(false), []);

  usePopoverDismiss(open, close, rootRef);

  return (
    <div className="mp-status" ref={rootRef}>
      <button
        type="button"
        className="mp-panel-chip mp-status-chip"
        data-status={current}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('unifiedInbox.statusLabel')}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="mp-status-dot" aria-hidden="true" />
        <span className="mp-status-label">
          {t(conversationStatusLabelKey(status))}
        </span>
        <ChevronDown size={12} className="mp-status-chevron" aria-hidden="true" />
      </button>

      {open ? (
        <div
          className="mp-popover mp-status-menu"
          role="menu"
          aria-label={t('unifiedInbox.statusLabel')}
        >
          {PANEL_STATUSES.map((entry) => (
            <button
              key={entry.value}
              type="button"
              role="menuitemradio"
              aria-checked={entry.value === current}
              className="mp-menu-item mp-status-item"
              data-status={entry.value}
              onClick={() => {
                onChange(entry.value);
                close();
              }}
            >
              <span className="mp-status-dot" aria-hidden="true" />
              <span className="mp-status-item-label">{t(entry.labelKey)}</span>
              {entry.value === current ? (
                <Check size={13} aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default StatusMenu;
