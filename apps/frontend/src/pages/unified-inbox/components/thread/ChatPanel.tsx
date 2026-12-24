import React from 'react';

import '@/styles/unified-inbox-thread.css';

import { Composer } from '../composer/Composer';
import type { AiReplyAssistState } from '../composer/Composer';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../../types/unifiedInboxTypes';
import { ChatHeader } from './ChatHeader';
import { MessageThread } from './MessageThread';

export interface ChatPanelProps {
  conversation: UnifiedConversation;
  status: string;
  messages: UnifiedMessage[];
  loadingMessages: boolean;
  hasMoreMessages: boolean;
  loadingOlder: boolean;
  onLoadOlder: () => void;
  newMessage: string;
  setNewMessage: (value: string) => void;
  attachments: Array<{ url: string; name: string; type: string }>;
  setAttachments: React.Dispatch<React.SetStateAction<any[]>>;
  uploadingFile: boolean;
  sending: boolean;
  sendError: string | null;
  onDismissSendError: () => void;
  replyToMsg: UnifiedMessage | null;
  onCancelReply: () => void;
  quickReplies: any[];
  showQuickReplies: boolean;
  setShowQuickReplies: (value: boolean) => void;
  onSelectQuickReply: (reply: any) => void;
  onSendMessage: () => void;
  aiReply: AiReplyAssistState;
  onFileSelect: (file: File) => void;
  onOpenTextGallery: () => void;
  onOpenImageGallery: () => void;
  onBack: () => void;
  aiEnabled: boolean;
  onToggleAi: () => void;
  onOpenQuickOrder: () => void;
  showProfilePanel: boolean;
  onToggleProfilePanel: () => void;
  onMarkResolved: () => void;
  onTogglePriority: () => void;
  onCopyLink: () => void;
  onSnooze: (until: string) => void;
  onDeleteConversation: () => void;
  onBlockCustomer: () => void;
  onMarkUnread: () => void;
  onStatusChange: (status: string) => void;
  onReplyMessage: (message: UnifiedMessage) => void;
  onReactMessage: (message: UnifiedMessage, emoji: string) => void;
  onStarMessage: (message: UnifiedMessage) => void;
  onForwardMessage: (message: UnifiedMessage) => void;
  onDeleteMessage: (message: UnifiedMessage) => void;
}

/**
 * Chat pane chassis: header + message thread + composer.
 * All state is owned by the page shell; this component only composes.
 */
export const ChatPanel: React.FC<ChatPanelProps> = ({
  conversation,
  status,
  messages,
  loadingMessages,
  hasMoreMessages,
  loadingOlder,
  onLoadOlder,
  newMessage,
  setNewMessage,
  attachments,
  setAttachments,
  uploadingFile,
  sending,
  sendError,
  onDismissSendError,
  replyToMsg,
  onCancelReply,
  quickReplies,
  showQuickReplies,
  setShowQuickReplies,
  onSelectQuickReply,
  onSendMessage,
  aiReply,
  onFileSelect,
  onOpenTextGallery,
  onOpenImageGallery,
  onBack,
  aiEnabled,
  onToggleAi,
  onOpenQuickOrder,
  showProfilePanel,
  onToggleProfilePanel,
  onMarkResolved,
  onTogglePriority,
  onCopyLink,
  onSnooze,
  onDeleteConversation,
  onBlockCustomer,
  onMarkUnread,
  onStatusChange,
  onReplyMessage,
  onReactMessage,
  onStarMessage,
  onForwardMessage,
  onDeleteMessage,
}) => {
  const removeAttachment = (index: number) =>
    setAttachments((previous) =>
      previous.filter((_attachment, position) => position !== index),
    );

  const toggleQuickReplies = () => setShowQuickReplies(!showQuickReplies);

  return (
    <div className="mp-chat">
      <ChatHeader
        conversation={conversation}
        status={status}
        onStatusChange={onStatusChange}
        aiEnabled={aiEnabled}
        onToggleAi={onToggleAi}
        onOpenQuickOrder={onOpenQuickOrder}
        onMarkResolved={onMarkResolved}
        onSnooze={onSnooze}
        onTogglePriority={onTogglePriority}
        onCopyLink={onCopyLink}
        onDeleteConversation={onDeleteConversation}
        onBlockCustomer={onBlockCustomer}
        onMarkUnread={onMarkUnread}
        showProfilePanel={showProfilePanel}
        onToggleProfilePanel={onToggleProfilePanel}
        onBack={onBack}
      />

      {/* On its own line: the header cuts names short, and this one says whom the reply is from. */}
      {conversation.companyName ? (
        <p className="mp-chat-company" translate="no">
          {conversation.companyName}
        </p>
      ) : null}

      <MessageThread
        messages={messages}
        loading={loadingMessages}
        conversation={conversation}
        hasMoreMessages={hasMoreMessages}
        loadingOlder={loadingOlder}
        onLoadOlder={onLoadOlder}
        onReply={onReplyMessage}
        onReact={onReactMessage}
        onStar={onStarMessage}
        onForward={onForwardMessage}
        onDelete={onDeleteMessage}
      />

      <Composer
        conversation={conversation}
        value={newMessage}
        onChange={setNewMessage}
        onSend={onSendMessage}
        sending={sending}
        uploadingFile={uploadingFile}
        attachments={attachments}
        onRemoveAttachment={removeAttachment}
        onSelectFile={onFileSelect}
        replyToMsg={replyToMsg}
        onCancelReply={onCancelReply}
        quickReplies={quickReplies}
        showQuickReplies={showQuickReplies}
        onToggleQuickReplies={toggleQuickReplies}
        onSelectQuickReply={onSelectQuickReply}
        onOpenTextGallery={onOpenTextGallery}
        onOpenImageGallery={onOpenImageGallery}
        aiReply={aiReply}
        error={sendError}
        onDismissError={onDismissSendError}
      />
    </div>
  );
};

export default ChatPanel;
