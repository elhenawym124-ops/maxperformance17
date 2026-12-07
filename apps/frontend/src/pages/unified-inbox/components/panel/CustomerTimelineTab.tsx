import React from 'react';
import { useTranslation } from 'react-i18next';
import { Activity } from 'lucide-react';
import type { CustomerProfile } from '../../types/unifiedInboxTypes';
import { formatUnifiedTime } from '../../utils/unifiedInboxUtils';
import {
  PLATFORM_LABEL_KEYS,
  PlatformIcon,
  conversationStatusLabelKey,
  normalizeConversationStatus,
  platformLabelKey,
  type PanelPlatform,
} from './panelHelpers';

interface CustomerTimelineTabProps {
  profile: CustomerProfile | null;
}

interface TimelineEntry {
  id?: string | null;
  platform?: string | null;
  channel?: string | null;
  status?: string | null;
  lastMessageAt?: string | null;
  lastMessagePreview?: string | null;
}

const resolvePlatform = (entry: TimelineEntry): PanelPlatform => {
  const raw = String(entry.platform ?? entry.channel ?? '').toLowerCase();
  return raw in PLATFORM_LABEL_KEYS ? (raw as PanelPlatform) : 'facebook';
};

export const CustomerTimelineTab: React.FC<CustomerTimelineTabProps> = ({
  profile,
}) => {
  const { t, i18n } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
  i18n: { language: string; dir: (lng?: string) => string };
};
  const entries = (profile?.recentConversations ?? []) as TimelineEntry[];

  if (!entries.length) {
    return (
      <div className="mp-panel-empty">
        <span className="mp-panel-empty-icon" aria-hidden="true">
          <Activity size={20} />
        </span>
        <p>{t('unifiedInbox.noTimelineYet')}</p>
      </div>
    );
  }

  return (
    <div className="mp-panel-timeline">
      {entries.map((entry, index) => {
        const platform = resolvePlatform(entry);
        const status = normalizeConversationStatus(entry.status);
        const timeLabel = formatUnifiedTime(
          entry.lastMessageAt ?? '',
          i18n.language,
          t('unifiedInbox.yesterday'),
        );
        const excerpt = (entry.lastMessagePreview ?? '').trim();
        return (
          <article
            className="mp-panel-timeline-item"
            key={entry.id ?? `${platform}-${index}`}
          >
            <span className="mp-panel-timeline-icon" aria-hidden="true">
              <PlatformIcon platform={platform} size={14} />
            </span>
            <div className="mp-panel-timeline-body">
              <div className="mp-panel-timeline-top">
                <span className="mp-panel-timeline-title">
                  {t(platformLabelKey(platform))}
                </span>
                {timeLabel ? (
                  <span className="mp-panel-timeline-time">{timeLabel}</span>
                ) : null}
              </div>
              {excerpt ? (
                <p className="mp-panel-timeline-text">{excerpt}</p>
              ) : (
                <p className="mp-panel-timeline-text is-empty">
                  {t('unifiedInbox.noMessages')}
                </p>
              )}
              <span
                className="mp-panel-timeline-status"
                data-status={status}
              >
                {t(conversationStatusLabelKey(entry.status))}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
};

export default CustomerTimelineTab;
