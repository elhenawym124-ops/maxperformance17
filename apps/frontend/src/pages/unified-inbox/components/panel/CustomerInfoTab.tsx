import React from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Mail, Phone, User } from 'lucide-react';
import type {
  CustomerProfile,
  UnifiedConversation,
} from '../../types/unifiedInboxTypes';
import { CustomerNotes } from './CustomerNotes';
import {
  ContactRow,
  formatEgp,
  formatPanelDate,
} from './panelHelpers';

interface CustomerInfoTabProps {
  profile: CustomerProfile | null;
  conversation: UnifiedConversation;
  noteText: string;
  setNoteText: (value: string) => void;
  editNote: boolean;
  setEditNote: (value: boolean) => void;
  onSaveNote: () => void;
}

const copyLabelKey = 'companyLinks.copy';

export const CustomerInfoTab: React.FC<CustomerInfoTabProps> = ({
  profile,
  conversation,
  noteText,
  setNoteText,
  editNote,
  setEditNote,
  onSaveNote,
}) => {
  const { t, i18n } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
  i18n: { language: string; dir: (lng?: string) => string };
};

  if (!profile) {
    return (
      <div className="mp-panel-empty">
        <span className="mp-panel-empty-icon" aria-hidden="true">
          <User size={20} />
        </span>
        <p>{t('unifiedInbox.customer.noData')}</p>
      </div>
    );
  }

  const phone = profile.phone || conversation.contactPhone || '';
  const rawEmail = profile.email || conversation.contactEmail || '';
  const email =
    rawEmail && !rawEmail.endsWith('@example.com') ? rawEmail : '';
  const tags = (profile.tags ?? []).filter((tag) => Boolean(tag));
  const customerSince = formatPanelDate(profile.createdAt, i18n.language);
  const ordersCount = profile.totalOrders ?? 0;
  const copyLabel = t(copyLabelKey);

  return (
    <div className="mp-panel-info">
      <div className="mp-panel-stats">
        <div className="mp-panel-stat">
          <span className="mp-panel-stat-label">
            {t('unifiedInbox.customer.ltv')}
          </span>
          <span className="mp-panel-stat-value">
            {formatEgp(profile.ltv ?? 0, i18n.language)}
          </span>
        </div>
        <div className="mp-panel-stat">
          <span className="mp-panel-stat-label">
            {t('unifiedInbox.customer.orders')}
          </span>
          <span className="mp-panel-stat-value">{ordersCount}</span>
        </div>
      </div>

      <section className="mp-panel-section">
        <h3 className="mp-panel-section-title">
          {t('unifiedInbox.customer.contactInfo')}
        </h3>
        <div className="mp-panel-contact-list">
          {phone ? (
            <ContactRow icon={Phone} value={phone} copyLabel={copyLabel} />
          ) : null}
          {email ? (
            <ContactRow icon={Mail} value={email} copyLabel={copyLabel} />
          ) : null}
          {customerSince ? (
            <div className="mp-panel-contact">
              <Clock
                size={14}
                className="mp-panel-contact-icon"
                aria-hidden="true"
              />
              <span className="mp-panel-contact-text">
                {t('unifiedInbox.customer.customerSince', {
                  date: customerSince,
                })}
              </span>
            </div>
          ) : null}
        </div>
      </section>

      {tags.length > 0 ? (
        <section className="mp-panel-section">
          <h3 className="mp-panel-section-title">
            {t('unifiedInbox.customer.tags')}
          </h3>
          <div className="mp-panel-tags">
            {tags.map((tag, index) => (
              <span className="mp-panel-tag" key={`${tag}-${index}`}>
                {tag}
              </span>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mp-panel-section mp-panel-section-notes">
        <CustomerNotes
          profile={profile}
          editNote={editNote}
          setEditNote={setEditNote}
          noteText={noteText}
          setNoteText={setNoteText}
          onSaveNote={onSaveNote}
        />
      </section>
    </div>
  );
};

export default CustomerInfoTab;
