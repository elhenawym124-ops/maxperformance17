import React, { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { NotesPanel } from '@/components/facebook-inbox/NotesPanel/NotesPanel';
import CustomerProfile from '@/components/facebook-inbox/CustomerProfile/CustomerProfile';
import type { InboxConversation, ConversationStatus } from '@/types/inbox.types';
import type { InboxVerticalCapabilities } from '../hooks/useInboxVerticalCapabilities';
import type { VerticalContextData } from '../hooks/useConversationVerticalContext';

interface FacebookContextDrawerProps {
  selectedConversation: InboxConversation;
  openCompanyId?: string | null;
  inboxPath: string;
  showPinnedContextPanel: boolean;
  customWidth?: number | null;
  onResizeWidth?: (width: number | null) => void;
  showNotes: boolean;
  onCloseNotes: () => void;
  showNotesOverlay: boolean;
  showProfileOverlay: boolean;
  onCloseProfilePanel: () => void;
  onTagsChange: (tags: string[]) => void;
  updatingTags: boolean;
  onStatusChange: (status: ConversationStatus) => void;
  onAssign: (userId: string | null) => void;
  disabled: boolean;
  isBlocked: boolean;
  checkingBlockStatus: boolean;
  blocking: boolean;
  showBlockModal: boolean;
  blockReason: string;
  onBlockClick: () => void;
  onUnblockClick: () => void;
  onBlockReasonChange: (reason: string) => void;
  onBlockConfirm: () => void;
  onBlockCancel: () => void;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  onSoundToggle: () => void;
  onNotificationsToggle: () => void;
  onCreateOrder: () => void;
  verticalCapabilities?: InboxVerticalCapabilities;
  verticalContext?: VerticalContextData | null;
  onPrimaryAction?: () => void;
  onOpenServiceOrder?: () => void;
  onOpenTasks?: () => void;
  onInsertSnippet?: (text: string) => void;
}

export const FacebookContextDrawer: React.FC<FacebookContextDrawerProps> = ({
  selectedConversation,
  openCompanyId,
  inboxPath,
  showPinnedContextPanel,
  customWidth = null,
  onResizeWidth,
  showNotes,
  onCloseNotes,
  showNotesOverlay,
  showProfileOverlay,
  onCloseProfilePanel,
  onTagsChange,
  updatingTags,
  onStatusChange,
  onAssign,
  disabled,
  isBlocked,
  checkingBlockStatus,
  blocking,
  showBlockModal,
  blockReason,
  onBlockClick,
  onUnblockClick,
  onBlockReasonChange,
  onBlockConfirm,
  onBlockCancel,
  soundEnabled,
  notificationsEnabled,
  onSoundToggle,
  onNotificationsToggle,
  onCreateOrder,
  verticalCapabilities,
  verticalContext,
  onPrimaryAction,
  onOpenServiceOrder,
  onOpenTasks,
  onInsertSnippet,
}) => {
  const { t } = useTranslation();
  const pinnedRef = useRef<HTMLDivElement | null>(null);

  const handleStartProfileResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!onResizeWidth || !pinnedRef.current) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = pinnedRef.current.getBoundingClientRect().width;
    const isRtl =
      typeof document !== 'undefined' &&
      (document.documentElement.dir === 'rtl' || getComputedStyle(pinnedRef.current).direction === 'rtl');

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMove = (moveEvent: PointerEvent) => {
      const delta = isRtl ? moveEvent.clientX - startX : startX - moveEvent.clientX;
      onResizeWidth(startWidth + delta);
    };
    const onUp = () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCopyConversationLink = (conversationId: string) => {
    const co = selectedConversation.companyId;
    const coQuery =
      co && openCompanyId && co !== openCompanyId
        ? `&co=${encodeURIComponent(co)}`
        : '';
    const conversationLink = `${window.location.origin}${inboxPath}?conversation=${conversationId}${coQuery}`;
    navigator.clipboard
      .writeText(conversationLink)
      .catch((err) => {
        console.error('Failed to copy link:', err);
        alert(t('conversations.conversationLinkAlert', { link: conversationLink }));
      });
  };

  const sharedProfileProps = {
    conversation: selectedConversation,
    onTagsChange,
    updatingTags,
    currentStatus: selectedConversation.status,
    onStatusChange: (status: string) =>
      onStatusChange(status as ConversationStatus),
    currentAssignee: selectedConversation.assignedTo,
    currentAssigneeName: selectedConversation.assignedToName ?? null,
    onAssign,
    disabled,
    onCopyConversationLink: handleCopyConversationLink,
    isBlocked,
    checkingBlockStatus,
    blocking,
    showBlockModal,
    blockReason,
    onBlockClick,
    onUnblockClick,
    onBlockReasonChange,
    onBlockConfirm,
    onBlockCancel,
    soundEnabled,
    notificationsEnabled,
    onSoundToggle,
    onNotificationsToggle,
    onCreateOrder,
    verticalCapabilities,
    verticalContext,
    onPrimaryAction,
    onOpenServiceOrder,
    onOpenTasks,
    onInsertSnippet,
  };

  return (
    <>
      {/* Notes Panel Overlay */}
      {showNotesOverlay && (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/10 backdrop-blur-[1px]"
            onClick={onCloseNotes}
          />
          <div className="absolute inset-y-0 end-0 z-30 w-[85%] sm:max-w-[20rem]">
            <NotesPanel
              className="h-full w-full shadow-2xl"
              customerId={selectedConversation.customerId}
              isOpen={showNotes}
              onClose={onCloseNotes}
            />
          </div>
        </>
      )}

      {/* Pinned Desktop Context Column (with drag-to-resize handle) */}
      {showPinnedContextPanel && (
        <div
          ref={pinnedRef}
          style={customWidth ? { width: `${customWidth}px` } : undefined}
          className="business-inbox-column--profile relative h-full shrink-0"
        >
          {onResizeWidth && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="تغيير عرض عمود العميل"
              title="اسحب لتغيير العرض (ضغطتين لإرجاع الافتراضي)"
              onPointerDown={handleStartProfileResize}
              onDoubleClick={() => onResizeWidth(null)}
              className="hidden md:block absolute inset-y-0 start-0 w-1.5 cursor-col-resize hover:bg-primary/40 active:bg-primary/60 transition-colors z-30"
            />
          )}
          {showNotes ? (
            <NotesPanel
              className="business-inbox-column--context h-full w-full! min-w-0! border-0 bg-card/80 shadow-none"
              customerId={selectedConversation.customerId}
              isOpen
              onClose={onCloseNotes}
            />
          ) : (
            <CustomerProfile
              className="business-inbox-column--context h-full w-full! min-w-0! border-0 bg-card/80 shadow-none"
              compactHeader
              {...sharedProfileProps}
              onSoundToggle={undefined}
              onNotificationsToggle={undefined}
            />
          )}
        </div>
      )}

      {/* Mobile/Tablet/Laptop Profile Overlay */}
      {showProfileOverlay && (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/15 backdrop-blur-[1px]"
            onClick={onCloseProfilePanel}
          />
          <div className="absolute inset-y-0 end-0 z-30 flex w-[min(88vw,320px)] flex-col bg-card shadow-2xl border-s border-border/60">
            <div className="flex items-center justify-between gap-2 border-b border-border/50 bg-card px-3 py-2 shrink-0">
              <span className="truncate text-xs font-bold text-foreground">
                {selectedConversation.customerName}
              </span>
              <button
                type="button"
                onClick={onCloseProfilePanel}
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/60 bg-background text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                title={t('facebookInbox.closeCustomerData')}
                aria-label={t('facebookInbox.closeCustomerData')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
              <CustomerProfile
                className="h-full w-full! min-w-0! border-0 shadow-none"
                compactHeader
                {...sharedProfileProps}
              />
            </div>
          </div>
        </>
      )}
    </>
  );
};

export default FacebookContextDrawer;
