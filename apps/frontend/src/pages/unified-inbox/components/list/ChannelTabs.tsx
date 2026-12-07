import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown } from 'lucide-react';
import {
  CHANNEL_I18N,
  INBOX_CHANNELS,
  type InboxChannel,
  type InboxCounts,
} from '../../types/unifiedInboxViewTypes';
import { CHANNEL_ICONS } from './listUtils';

interface ChannelTabsProps {
  channel: InboxChannel;
  onChannelChange: (channel: InboxChannel) => void;
  counts: InboxCounts;
}

type PlatformLabelKey =
  | 'unifiedInbox.platforms.facebook'
  | 'unifiedInbox.platforms.instagram'
  | 'unifiedInbox.platforms.whatsapp'
  | 'unifiedInbox.platforms.telegram';

/** CHANNEL_I18N values are widened to `string`; narrow back for typed t(). */
const platformLabelKey = (
  key: Exclude<InboxChannel, 'all'>,
): PlatformLabelKey => CHANNEL_I18N[key] as PlatformLabelKey;

/**
 * Compact channel filter (Meta Business Suite-style filter menu) instead of a
 * full chip row: keeps the list header to search + folder tabs + one filter,
 * matching the Facebook inbox anatomy and the platform's own menus.
 */
export const ChannelTabs: React.FC<ChannelTabsProps> = ({
  channel,
  onChannelChange,
  counts,
}) => {
  const { t } = useTranslation() as unknown as {
    t: (key: string, options?: Record<string, unknown>) => string;
  };
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const label = (key: InboxChannel) =>
    key === 'all'
      ? t('unifiedInbox.filters.allPlatforms')
      : t(platformLabelKey(key));
  const CurrentIcon = CHANNEL_ICONS[channel];

  return (
    <div className="mp-list-channel-filter" ref={rootRef}>
      <button
        type="button"
        className="mp-list-channel-filter__btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('unifiedInbox.filters.allPlatforms')}
        title={t('unifiedInbox.filters.allPlatforms')}
        data-active={channel !== 'all'}
        onClick={() => setOpen((previous) => !previous)}
      >
        <CurrentIcon className="mp-list-channel-filter__icon" aria-hidden="true" />
        <span className="mp-list-channel-filter__label">{label(channel)}</span>
        <ChevronDown
          className="mp-list-channel-filter__chevron"
          aria-hidden="true"
        />
      </button>

      {open ? (
        <div className="mp-popover mp-list-channel-menu" role="menu">
          {INBOX_CHANNELS.map((key) => {
            const Icon = CHANNEL_ICONS[key];
            const active = channel === key;
            const count = counts[key];
            return (
              <button
                key={key}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                className="mp-menu-item"
                data-active={active}
                onClick={() => {
                  onChannelChange(key);
                  setOpen(false);
                }}
              >
                <Icon className="mp-list-channel-menu__icon" aria-hidden="true" />
                <span className="mp-list-channel-menu__label">{label(key)}</span>
                {count > 0 ? (
                  <span className="mp-list-channel-menu__count">{count}</span>
                ) : null}
                {active ? (
                  <Check className="mp-list-channel-menu__check" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};

export default ChannelTabs;
