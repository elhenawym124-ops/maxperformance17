import React from "react";
import { useAuth } from "../../../hooks/useAuthSimple";
import { isClosed } from "./ticketFilters";
import {
  type TurboTicketChatPanelProps,
  useTicketChat,
  TurboTicketChatHeader,
  TurboTicketInitialCard,
  TurboMessageList,
  TurboThreadSkeleton,
  TurboTicketRating,
  TurboTicketInputBar,
  TurboTicketOrderSidebar,
  TurboTicketEmptyState,
  TurboTicketImageLightbox,
  TurboTicketDragOverlay,
} from "./chat-panel";

export type { TurboTicketChatPanelProps };

export const TurboTicketChatPanel: React.FC<TurboTicketChatPanelProps> = ({
  ticket,
  loading,
  onRefreshTicket,
  onBackToList,
  onOpenLogs,
}) => {
  const { user } = useAuth();

  const {
    replyText,
    setReplyText,
    replyImage,
    setReplyImage,
    replyImagePreview,
    isDragging,
    sending,
    ratingScore,
    submittingRating,
    copiedCode,
    previewImage,
    setPreviewImage,
    showOrderSidebar,
    setShowOrderSidebar,
    orderSearchQuery,
    setOrderSearchQuery,
    searchingOrder,
    activeOrder,
    messagesEndRef,
    uniqueMessages,
    handlePaste,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleCopyCode,
    handleRate,
    handleSendReply,
    handleSearchOrder,
    isMessageFromStore,
    formatSenderName,
  } = useTicketChat({ ticket, onRefreshTicket, user });

  if (!ticket) {
    return loading ? (
      <main className="flex-1 bg-card p-4">
        <TurboThreadSkeleton />
      </main>
    ) : (
      <TurboTicketEmptyState />
    );
  }

  return (
    <main className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card">
      <TurboTicketChatHeader
        ticket={ticket}
        loading={loading}
        copiedCode={copiedCode}
        showOrderSidebar={showOrderSidebar}
        ratingScore={ratingScore}
        submittingRating={submittingRating}
        activeOrder={activeOrder}
        onBackToList={onBackToList}
        onCopyCode={handleCopyCode}
        onToggleOrderSidebar={() => setShowOrderSidebar((prev) => !prev)}
        onRate={handleRate}
        onOpenLogs={onOpenLogs}
        onRefreshTicket={onRefreshTicket}
      />

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <TurboTicketDragOverlay isDragging={isDragging} />

          <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain p-3 sm:p-4">
            <TurboTicketInitialCard ticket={ticket} user={user} onPreviewImage={setPreviewImage} />

            {uniqueMessages.length > 0 ? (
              <TurboMessageList
                items={uniqueMessages.map((message) => ({
                  message,
                  isStore: isMessageFromStore(message),
                  senderTitle: formatSenderName(message),
                }))}
                onPreviewImage={setPreviewImage}
              />
            ) : loading ? (
              <TurboThreadSkeleton />
            ) : (
              <p className="py-12 text-center text-xs text-muted-foreground">لا توجد ردود بعد</p>
            )}

            {isClosed(ticket) && !loading && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-2 border-t border-border/70 pt-4 text-xs text-muted-foreground">
                <span>{ratingScore ? "تقييمك لخدمة العملاء" : "قيّم خدمة العملاء"}</span>
                <TurboTicketRating score={ratingScore} submitting={submittingRating} onRate={handleRate} />
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <TurboTicketInputBar
            replyText={replyText}
            setReplyText={setReplyText}
            replyImage={replyImage}
            setReplyImage={setReplyImage}
            replyImagePreview={replyImagePreview}
            sending={sending}
            onSendReply={handleSendReply}
            onPaste={handlePaste}
            onPreviewImage={setPreviewImage}
            clearCorner={!showOrderSidebar}
          />
        </div>

        <TurboTicketOrderSidebar
          activeOrder={activeOrder}
          showOrderSidebar={showOrderSidebar}
          onClose={() => setShowOrderSidebar(false)}
          orderSearchQuery={orderSearchQuery}
          setOrderSearchQuery={setOrderSearchQuery}
          searchingOrder={searchingOrder}
          onSearchOrder={handleSearchOrder}
          onCopyCode={handleCopyCode}
        />
      </div>

      <TurboTicketImageLightbox imageUrl={previewImage} onClose={() => setPreviewImage(null)} />
    </main>
  );
};
