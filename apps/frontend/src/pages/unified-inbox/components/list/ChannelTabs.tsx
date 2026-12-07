import React from 'react';
import { useTranslation } from 'react-i18next';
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

export const ChannelTabs: React.FC<ChannelTabsProps> = ({
  channel,
  onChannelChange,
  counts,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};

  return (
    <div
      className="mp-list-channels"
      role="group"
      aria-label={t('unifiedInbox.filters.allPlatforms')}
    >
      {INBOX_CHANNELS.map((key) => {
        const Icon = CHANNEL_ICONS[key];
        const active = channel === key;
        const count = counts[key];
        const label =
          key === 'all'
            ? t('unifiedInbox.filters.allPlatforms')
            : t(platformLabelKey(key));
        return (
          <button
            key={key}
            type="button"
            className="mp-chip mp-list-channel"
            data-active={active}
            aria-pressed={active}
            onClick={() => onChannelChange(key)}
          >
            <Icon className="mp-list-channel__icon" aria-hidden="true" />
            <span>{label}</span>
            {count > 0 ? (
              <span className="mp-list-channel__count">{count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
};

export default ChannelTabs;
