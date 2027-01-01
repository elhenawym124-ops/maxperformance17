import React from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, Mail, Phone, ShoppingCart, X } from 'lucide-react';
import '@/styles/unified-inbox-panel.css';
import type {
  CustomerProfile,
  UnifiedConversation,
} from '../../types/unifiedInboxTypes';
import type { CustomerPanelTab } from '../../types/unifiedInboxViewTypes';
import { AssignMenu } from './AssignMenu';
import { CustomerInfoTab } from './CustomerInfoTab';
import { CustomerOrdersTab } from './CustomerOrdersTab';
import { CustomerPanelTabs } from './CustomerPanelTabs';
import { CustomerTimelineTab } from './CustomerTimelineTab';
import { StatusMenu } from './StatusMenu';
import { AgentCoachPanel } from '@/components/agent-eval/AgentCoachPanel';
import {
  Avatar,
  ContactRow,
  PLATFORM_LABEL_KEYS,
  PlatformIcon,
} from './panelHelpers';

export interface CustomerPanelProps {
  conversation: UnifiedConversation;
  profile: CustomerProfile | null;
  loadingProfile: boolean;
  activeTab: CustomerPanelTab;
  onTabChange: (tab: CustomerPanelTab) => void;
  noteText: string;
  setNoteText: (value: string) => void;
  editNote: boolean;
  setEditNote: (value: boolean) => void;
  onSaveNote: () => void;
  onStatusChange: (status: string) => void;
  onAssign: (userId: string | null, name?: string | null) => void;
  onMarkUnread: () => void;
  onBlockCustomer: () => void;
  onClose: () => void;
  onOpenQuickOrder: () => void;
}

const PanelSkeleton: React.FC = () => (
  <div className="mp-panel-skeleton" aria-hidden="true">
    {[0, 1, 2, 3, 4].map((row) => (
      <div className="mp-panel-skeleton-row" key={row}>
        <span className="mp-skeleton mp-panel-skeleton-avatar" />
        <span className="mp-panel-skeleton-lines">
          <span
            className="mp-skeleton mp-panel-skeleton-line"
            style={{ width: row % 2 === 0 ? '72%' : '54%' }}
          />
          <span
            className="mp-skeleton mp-panel-skeleton-line"
            style={{ width: row % 2 === 0 ? '44%' : '64%' }}
          />
        </span>
      </div>
    ))}
  </div>
);

const copyLabelKey = 'companyLinks.copy';

export const CustomerPanel: React.FC<CustomerPanelProps> = ({
  conversation,
  profile,
  loadingProfile,
  activeTab,
  onTabChange,
  noteText,
  setNoteText,
  editNote,
  setEditNote,
  onSaveNote,
  onStatusChange,
  onAssign,
  onMarkUnread,
  onBlockCustomer,
  onClose,
  onOpenQuickOrder,
}) => {
  const { t } = useTranslation() as unknown as {
  t: (key: string, options?: Record<string, unknown>) => string;
};
  const isWhatsApp = conversation.platform === 'whatsapp';
  const displayName =
    profile?.name?.trim() || conversation.contactName || t('unifiedInbox.unknown');
  const avatar = profile?.avatar || conversation.contactAvatar;
  const phone = profile?.phone || conversation.contactPhone || '';
  const rawEmail = profile?.email || conversation.contactEmail || '';
  const email = rawEmail && !rawEmail.endsWith('@example.com') ? rawEmail : '';
  const copyLabel = t(copyLabelKey);
  const ordersCount = profile?.recentOrders?.length ?? 0;
  const timelineCount = profile?.recentConversations?.length ?? 0;

  return (
    <div
      className="mp-panel"
      data-platform={conversation.platform}
      aria-busy={loadingProfile}
    >
      <header className="mp-panel-header">
        <button
          type="button"
          className="mp-icon-btn mp-panel-close"
          onClick={onClose}
          aria-label={t('unifiedInbox.close')}
          title={t('unifiedInbox.close')}
        >
          <X size={16} aria-hidden="true" />
        </button>

        <div className="mp-panel-identity">
          <Avatar
            className="mp-panel-avatar"
            name={displayName}
            src={avatar}
          />
          <h2 className="mp-panel-name" translate="no" title={displayName}>
            {displayName}
          </h2>
          <div className="mp-panel-chips">
            <span
              className="mp-panel-chip mp-panel-chip-static"
              data-platform={conversation.platform}
            >
              <PlatformIcon platform={conversation.platform} size={12} />
              {t(PLATFORM_LABEL_KEYS[conversation.platform])}
            </span>
            {!isWhatsApp ? (
              <>
                <AssignMenu
                  key={conversation.companyId}
                  companyId={conversation.companyId}
                  assignee={conversation.assignedTo}
                  onAssign={onAssign}
                />
                <StatusMenu
                  status={conversation.status}
                  onChange={onStatusChange}
                />
              </>
            ) : null}
          </div>
        </div>

        {phone || email ? (
          <div className="mp-panel-contact-list">
            {phone ? (
              <ContactRow icon={Phone} value={phone} copyLabel={copyLabel} />
            ) : null}
            {email ? (
              <ContactRow icon={Mail} value={email} copyLabel={copyLabel} />
            ) : null}
          </div>
        ) : null}

        <div className="mp-panel-actions">
          <button
            type="button"
            className="mp-panel-quick-order"
            onClick={onOpenQuickOrder}
          >
            <ShoppingCart size={15} aria-hidden="true" />
            <span>{t('unifiedInbox.quickOrder')}</span>
          </button>
          <button
            type="button"
            className="mp-panel-action-btn"
            onClick={onMarkUnread}
            aria-label={t('unifiedInbox.markUnread')}
            title={t('unifiedInbox.markUnread')}
          >
            <Mail size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="mp-panel-action-btn mp-panel-action-btn-danger"
            onClick={onBlockCustomer}
            aria-label={t('unifiedInbox.block')}
            title={t('unifiedInbox.block')}
          >
            <Ban size={16} aria-hidden="true" />
          </button>
        </div>
      </header>

      <CustomerPanelTabs
        activeTab={activeTab}
        onTabChange={onTabChange}
        ordersCount={ordersCount}
        timelineCount={timelineCount}
      />

      <div
        className="mp-panel-content mp-scroll"
        id={`mp-panel-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`mp-panel-tab-${activeTab}`}
      >
        {loadingProfile && activeTab !== 'agent' ? (
          <PanelSkeleton />
        ) : activeTab === 'info' ? (
          <CustomerInfoTab
            profile={profile}
            conversation={conversation}
            noteText={noteText}
            setNoteText={setNoteText}
            editNote={editNote}
            setEditNote={setEditNote}
            onSaveNote={onSaveNote}
          />
        ) : activeTab === 'orders' ? (
          <CustomerOrdersTab
            profile={profile}
            contactId={conversation.contactId}
            companyId={conversation.companyId}
            conversationId={conversation.id}
          />
        ) : activeTab === 'timeline' ? (
          <CustomerTimelineTab profile={profile} />
        ) : (
          <AgentCoachPanel
            key={conversation.id}
            companyId={conversation.companyId}
            conversationId={conversation.id}
            threadId={conversation.id}
            withCommand
          />
        )}
      </div>
    </div>
  );
};

export default CustomerPanel;
