import React from "react";
import SavedReplies from "../../components/conversations/SavedReplies";
import CustomerProfile from "../../components/conversations/CustomerProfile";
import { ChatBubbleLeftRightIcon } from "@heroicons/react/24/outline";
import { useAiReplyAssist } from "@/components/ai-reply/useAiReplyAssist";
import {
  useMessengerChat,
  MessengerConversationsSidebar,
  MessengerChatHeader,
  MessengerMessageList,
  MessengerMessageInput,
  MessengerDeleteModal,
} from "./messenger-chat";

export * from "./messenger-chat";

const MessengerChat: React.FC = () => {
  const {
    filteredConversations,
    selectedConversation,
    messages,
    newMessage,
    setNewMessage,
    loading,
    searchQuery,
    setSearchQuery,
    sending,
    typingUsers,
    messagesEndRef,
    messagesContainerRef,
    fileInputRef,
    showSavedReplies,
    setShowSavedReplies,
    showCustomerProfile,
    setShowCustomerProfile,
    customerProfile,
    showDeleteModal,
    setShowDeleteModal,
    conversationToDelete,
    setConversationToDelete,
    conversationFilter,
    setConversationFilter,
    savedReplies,
    expandedMessages,
    handleToggleAi,
    handleSendMessage,
    handleDeleteConversation,
    handleSelectConversation,
    useSavedReply,
    handleFileUpload,
    toggleMessageExpansion,
    loadMessages,
  } = useMessengerChat();

  const aiReply = useAiReplyAssist({
    threadId: selectedConversation?.id ?? null,
    onDraft: setNewMessage,
    onSent: () => {
      if (selectedConversation?.id) void loadMessages(selectedConversation.id);
    },
  });

  return (
    <div className="flex bg-muted h-[calc(100vh-4rem)] overflow-hidden">
      {/* قائمة المحادثات */}
      <MessengerConversationsSidebar
        conversations={filteredConversations}
        selectedConversation={selectedConversation}
        onSelectConversation={handleSelectConversation}
        loading={loading}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        conversationFilter={conversationFilter}
        onConversationFilterChange={setConversationFilter}
      />

      {/* منطقة المحادثة */}
      <div className="flex-1 flex flex-col min-h-0 bg-white">
        {selectedConversation ? (
          <>
            <MessengerChatHeader
              conversation={selectedConversation}
              onToggleAi={handleToggleAi}
              onOpenCustomerProfile={() => setShowCustomerProfile(true)}
              onOpenSavedReplies={() => setShowSavedReplies(true)}
              onTriggerFileUpload={() => fileInputRef.current?.click()}
              onRequestDelete={() => {
                setConversationToDelete(selectedConversation);
                setShowDeleteModal(true);
              }}
            />

            <MessengerMessageList
              messages={messages}
              expandedMessages={expandedMessages}
              onToggleMessageExpansion={toggleMessageExpansion}
              typingUsers={typingUsers}
              messagesContainerRef={messagesContainerRef}
              messagesEndRef={messagesEndRef}
            />

            <MessengerMessageInput
              newMessage={newMessage}
              onNewMessageChange={setNewMessage}
              onSendMessage={handleSendMessage}
              onOpenSavedReplies={() => setShowSavedReplies(true)}
              onFileUpload={handleFileUpload}
              sending={sending}
              fileInputRef={fileInputRef}
              onAiDraft={() => void aiReply.generateDraft()}
              onAiSend={() => void aiReply.generateAndSend()}
              aiBusy={aiReply.busy}
              aiError={aiReply.error}
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center bg-muted">
            <div className="text-center">
              <ChatBubbleLeftRightIcon className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-muted-foreground">اختر محادثة للبدء</p>
            </div>
          </div>
        )}
      </div>

      {/* مكون الردود المحفوظة */}
      {showSavedReplies && (
        <SavedReplies
          replies={savedReplies}
          onClose={() => setShowSavedReplies(false)}
          onUseReply={useSavedReply}
        />
      )}

      {/* مكون ملف العميل */}
      {showCustomerProfile && customerProfile && selectedConversation && (
        <CustomerProfile
          customerId={selectedConversation.customerId}
          conversationId={selectedConversation.id}
          isOpen={showCustomerProfile}
          onClose={() => setShowCustomerProfile(false)}
        />
      )}

      {/* مودال حذف المحادثة */}
      <MessengerDeleteModal
        isOpen={showDeleteModal}
        conversation={conversationToDelete}
        onClose={() => setShowDeleteModal(false)}
        onConfirmDelete={handleDeleteConversation}
      />
    </div>
  );
};

export default MessengerChat;
