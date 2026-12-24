import React from 'react';
import { useTranslation } from 'react-i18next';

import { ConversationList } from './list/ConversationList';
import { ChatPanel } from './thread/ChatPanel';
import { CustomerPanel } from './panel/CustomerPanel';
import { InboxEmptyState } from './common/InboxEmptyState';

import type { useUnifiedInboxData } from '../hooks/useUnifiedInboxData';
import type { useUnifiedInboxMessages } from '../hooks/useUnifiedInboxMessages';
import type { useUnifiedInboxCustomerProfile } from '../hooks/useUnifiedInboxCustomerProfile';
import type { useUnifiedInboxActions } from '../hooks/useUnifiedInboxActions';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
import type { CustomerPanelTab } from '../types/unifiedInboxViewTypes';

interface InboxStageProps {
  data: ReturnType<typeof useUnifiedInboxData>;
  messages: ReturnType<typeof useUnifiedInboxMessages>;
  profile: ReturnType<typeof useUnifiedInboxCustomerProfile>;
  actions: ReturnType<typeof useUnifiedInboxActions>;
  conversation: UnifiedConversation | null;
  onSelect: (conversation: UnifiedConversation) => void;
  onBackToList: () => void;
  showProfilePanel: boolean;
  onToggleProfilePanel: () => void;
  onCloseProfilePanel: () => void;
  onOpenQuickOrder: () => void;
  onOpenTextGallery: () => void;
  onOpenImageGallery: () => void;
  onForwardMessage: (message: UnifiedMessage) => void;
  onBulkStatus: (status: 'resolved' | 'pending') => void;
  showCompany: boolean;
}

/** Three-pane Facebook-like inbox stage: list, thread, customer properties. */
export const InboxStage: React.FC<InboxStageProps> = ({
  data,
  messages,
  profile,
  actions,
  conversation,
  onSelect,
  onBackToList,
  showProfilePanel,
  onToggleProfilePanel,
  onCloseProfilePanel,
  onOpenQuickOrder,
  onOpenTextGallery,
  onOpenImageGallery,
  onForwardMessage,
  onBulkStatus,
  showCompany,
}) => {
  const { t } = useTranslation() as unknown as {
    t: (key: string, options?: Record<string, unknown>) => string;
  };

  return (
    <div className="mp-inbox__stage">
      <section className="mp-inbox__list-pane" aria-label={t('unifiedInbox.title')}>
        <ConversationList
          conversations={data.conversations}
          selectedId={conversation?.id ?? null}
          onSelect={onSelect}
          loading={data.loading}
          loadingMore={data.loadingMore}
          onScroll={data.handleConversationListScroll}
          folder={data.folder}
          onFolderChange={data.setFolder}
          counts={data.counts}
          channel={data.channel}
          onChannelChange={data.setChannel}
          searchQuery={data.localSearchQuery}
          onSearchChange={data.handleSearchChange}
          selectMode={data.selectMode}
          selectedIds={data.selectedConvIds}
          onToggleSelect={data.toggleSelectConv}
          onBulkStatus={onBulkStatus}
          onClearSelection={data.clearSelection}
          onToggleStar={(id, pinned) =>
            void data.handleToggleConvStar(id, pinned)
          }
          onMarkUnread={(id) => void actions.handleMarkUnread(id)}
          showCompany={showCompany}
          missing={data.missing}
        />
      </section>

      <section className="mp-inbox__chat-pane">
        {conversation ? (
          <ChatPanel
            conversation={conversation}
            status={conversation.status}
            messages={messages.messages}
            loadingMessages={messages.loadingMessages}
            hasMoreMessages={messages.hasMoreMessages}
            loadingOlder={messages.loadingOlder}
            onLoadOlder={() => void messages.loadOlderMessages()}
            newMessage={messages.newMessage}
            setNewMessage={messages.setNewMessage}
            attachments={messages.attachments}
            setAttachments={messages.setAttachments}
            uploadingFile={messages.uploadingFile}
            sending={messages.sending}
            sendError={messages.sendError}
            onDismissSendError={() => messages.setSendError(null)}
            replyToMsg={messages.replyToMsg}
            onCancelReply={messages.handleCancelReply}
            quickReplies={messages.quickReplies}
            showQuickReplies={messages.showQuickReplies}
            setShowQuickReplies={messages.setShowQuickReplies}
            onSelectQuickReply={messages.handleQuickReplySelect}
            onSendMessage={messages.handleSendMessage}
            aiReply={messages.aiReply}
            onFileSelect={messages.handleFileSelect}
            onOpenTextGallery={onOpenTextGallery}
            onOpenImageGallery={onOpenImageGallery}
            onBack={onBackToList}
            aiEnabled={conversation.aiEnabled !== false}
            onToggleAi={() => void actions.handleToggleAi()}
            onOpenQuickOrder={onOpenQuickOrder}
            showProfilePanel={showProfilePanel}
            onToggleProfilePanel={onToggleProfilePanel}
            onMarkResolved={() => void actions.handleMarkResolved()}
            onTogglePriority={actions.handleTogglePriority}
            onCopyLink={actions.handleCopyConversationLink}
            onSnooze={(until) => void actions.handleSnooze(new Date(until))}
            onDeleteConversation={() =>
              void actions.handleDeleteConversation()
            }
            onBlockCustomer={() => void actions.handleBlockCustomer()}
            onMarkUnread={() => void actions.handleMarkUnread()}
            onStatusChange={(status) =>
              void actions.handleStatusChange(status as never)
            }
            onReplyMessage={messages.handleMsgReply}
            onReactMessage={(message, emoji) =>
              void messages.handleMsgReact(message.id, emoji)
            }
            onStarMessage={(message) =>
              void messages.handleMsgStar(message.id)
            }
            onForwardMessage={onForwardMessage}
            onDeleteMessage={(message) =>
              void messages.handleMsgDelete(message.id)
            }
          />
        ) : (
          <InboxEmptyState variant="chat" />
        )}
      </section>

      {conversation && showProfilePanel ? (
        <>
          <button
            type="button"
            className="mp-inbox__profile-backdrop"
            aria-label={t('unifiedInbox.close')}
            onClick={onCloseProfilePanel}
          />
          <aside className="mp-inbox__profile-pane" aria-label={t('unifiedInbox.profile')}>
            <CustomerPanel
              conversation={conversation}
              profile={profile.customerProfile}
              loadingProfile={profile.loadingProfile}
              activeTab={profile.profileActiveTab as CustomerPanelTab}
              onTabChange={(tab) => profile.setProfileActiveTab(tab)}
              noteText={profile.noteText}
              setNoteText={profile.setNoteText}
              editNote={profile.editNote}
              setEditNote={profile.setEditNote}
              onSaveNote={profile.handleSaveNote}
              onStatusChange={(status) =>
                void actions.handleStatusChange(status as never)
              }
              onAssign={(userId, name) =>
                void actions.handleAssign(userId, name)
              }
              onMarkUnread={() => void actions.handleMarkUnread()}
              onBlockCustomer={() => void actions.handleBlockCustomer()}
              onClose={onCloseProfilePanel}
              onOpenQuickOrder={onOpenQuickOrder}
            />
          </aside>
        </>
      ) : null}
    </div>
  );
};

export default InboxStage;
