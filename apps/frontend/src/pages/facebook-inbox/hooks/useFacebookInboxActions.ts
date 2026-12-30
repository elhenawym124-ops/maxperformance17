import { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiService } from '@/services/apiService';
import { companyApi } from '@/contexts/RecordCompany';
import type { MyCompany } from '@/hooks/useMyCompanies';
import { useConversationActions } from '@/hooks/inbox/useConversationActions';
import { useTagManagement } from '@/hooks/inbox/useTagManagement';
import type {
  InboxConversation,
  InboxMessage,
  InboxTab,
  ConversationStatus,
} from '@/types/inbox.types';
import { getApiError } from '../types/facebookInboxTypes';
import useFacebookInboxScroll from './useFacebookInboxScroll';
import useFacebookInboxMessageSender from './useFacebookInboxMessageSender';

interface UseFacebookInboxActionsParams {
  channel: string;
  companyId: string | null | undefined;
  openCompanyId?: string | null;
  companies?: MyCompany[];
  getConversationCompanyId?: (id: string) => string | undefined;
  inboxPath: string;
  selectedConversation: InboxConversation | null;
  selectConversation: (conversation: InboxConversation | null) => void;
  activeTab: InboxTab;
  messages: InboxMessage[];
  addMessage: (msg: InboxMessage) => void;
  updateMessage?: (id: string, updater: (prev: InboxMessage) => InboxMessage) => void;
  loadMessages: (conversationId: string, pageNum?: number, targetCompanyId?: string) => void;
  loadMoreMessages: () => void;
  hasMore: boolean;
  loadingMessages: boolean;
  loadConversations: (
    page?: number,
    append?: boolean,
    tab?: InboxTab,
    search?: string,
    channel?: string,
    priorityOnly?: boolean,
  ) => void;
  debouncedSearchQuery: string;
  updateSelectedConversation: (updates: Partial<InboxConversation>) => void;
  updateConversationInList: (id: string, updates: Partial<InboxConversation>) => void;
  debouncedLoadConversations: (tab: InboxTab) => void;
  clearConversationUrlParam: () => void;
  clearSelection: () => void;
  selectedIds: Set<string>;
  replyToMessage: InboxMessage | null;
  setReplyToMessage: (msg: InboxMessage | null) => void;
  setShowTextGallery: (show: boolean) => void;
  setShowImageGallery: (show: boolean) => void;
  setShowProductPicker: (show: boolean) => void;
  setShowBlockModal: (show: boolean) => void;
  setBlockReason: (reason: string) => void;
  blockReason: string;
  setIsBlocked: (blocked: boolean) => void;
  setBlocking: (blocking: boolean) => void;
  blocking: boolean;
  filters: any;
  isConnected: boolean;
  setMessageToForward: (msg: InboxMessage | null) => void;
  setForwardModalOpen: (open: boolean) => void;
  setSnoozeModalOpen: (open: boolean) => void;
  setComposerDraft: (draft: string) => void;
}

export function useFacebookInboxActions({
  channel,
  companyId,
  openCompanyId,
  companies,
  getConversationCompanyId,
  inboxPath,
  selectedConversation,
  selectConversation,
  activeTab,
  messages,
  addMessage,
  updateMessage,
  loadMessages,
  loadMoreMessages,
  hasMore,
  loadingMessages,
  loadConversations,
  debouncedSearchQuery,
  updateSelectedConversation,
  updateConversationInList,
  debouncedLoadConversations,
  clearConversationUrlParam,
  clearSelection,
  selectedIds,
  replyToMessage,
  setReplyToMessage,
  setShowTextGallery,
  setShowImageGallery,
  setShowProductPicker,
  setShowBlockModal,
  setBlockReason,
  blockReason,
  setIsBlocked,
  setBlocking,
  blocking,
  filters,
  isConnected,
  setMessageToForward,
  setForwardModalOpen,
  setSnoozeModalOpen,
  setComposerDraft,
}: UseFacebookInboxActionsParams) {
  const { t } = useTranslation();

  const {
    updateStatus,
    assignConversation,
    markAsDone,
    togglePriority,
    bulkUpdate,
    deleteConversation,
    deleteMessage,
    forwardMessage,
    toggleMessageStar,
    toggleMessageReaction,
    snoozeConversation,
    updating,
  } = useConversationActions();

  const { addTags, updating: updatingTags } = useTagManagement();
  const [copiedLink, setCopiedLink] = useState(false);

  // Sub-hook 1: Scroll & message lookup
  const scrollData = useFacebookInboxScroll({
    selectedConversation,
    messages,
    hasMore,
    loadingMessages,
    loadMoreMessages,
  });

  // Sub-hook 2: Message sending (text, files, gallery, product picker)
  const senderData = useFacebookInboxMessageSender({
    companyId,
    selectedConversation,
    activeTab,
    isConnected,
    replyToMessage,
    setReplyToMessage,
    updateSelectedConversation,
    updateConversationInList,
    addMessage,
    updateMessage,
    loadMessages,
    debouncedLoadConversations,
    setShowTextGallery,
    setShowImageGallery,
    setShowProductPicker,
  });

  // Bulk actions
  const handleBulkMarkDone = useCallback(async () => {
    if (!companyId || selectedIds.size === 0) return;
    if (
      !window.confirm(
        t('conversations.bulkMarkDoneConfirm', { count: selectedIds.size }),
      )
    ) {
      return;
    }

    const ids = Array.from(selectedIds);
    const groups = new Map<string, string[]>();
    let hasCompanyKey = false;
    for (const id of ids) {
      const coId = getConversationCompanyId?.(id);
      if (coId) {
        hasCompanyKey = true;
        const list = groups.get(coId) ?? [];
        list.push(id);
        groups.set(coId, list);
      } else {
        const list = groups.get('__default__') ?? [];
        list.push(id);
        groups.set('__default__', list);
      }
    }

    if (!hasCompanyKey) {
      try {
        await bulkUpdate(ids, 'mark_done', null, companyId);
        debouncedLoadConversations(activeTab);
        clearSelection();
        alert(t('conversations.endConversationsSuccess'));
      } catch {
        alert(t('conversations.operationFailed'));
      }
      return;
    }

    const entries = Array.from(groups.entries());
    const results = await Promise.allSettled(
      entries.map(([key, groupIds]) =>
        key === '__default__'
          ? bulkUpdate(groupIds, 'mark_done', null, companyId)
          : bulkUpdate(groupIds, 'mark_done', null, key, companyApi(key)),
      ),
    );

    let doneCount = 0;
    let failCount = 0;
    const failedNames: string[] = [];
    for (let i = 0; i < results.length; i++) {
      const [key, groupIds] = entries[i];
      if (results[i].status === 'fulfilled') {
        doneCount += groupIds.length;
      } else {
        failCount += groupIds.length;
        const name =
          key === '__default__'
            ? key
            : companies?.find((c) => c.id === key)?.name || key;
        failedNames.push(name);
      }
    }

    debouncedLoadConversations(activeTab);
    if (failCount === 0) {
      clearSelection();
      alert(t('conversations.endConversationsSuccess'));
    } else if (doneCount > 0) {
      clearSelection();
      alert(
        `تم إنهاء ${doneCount} محادثة، وتعذر تحديث ${failCount} محادثة في: ${failedNames.join('، ')}`,
      );
    } else {
      alert(
        `${t('conversations.operationFailed')}: ${failedNames.join('، ')}`,
      );
    }
  }, [
    selectedIds,
    companyId,
    companies,
    getConversationCompanyId,
    bulkUpdate,
    activeTab,
    debouncedLoadConversations,
    clearSelection,
    t,
  ]);

  // Status & Assignment
  const handleStatusChange = useCallback(
    async (status: ConversationStatus) => {
      if (!selectedConversation || !companyId) return;
      try {
        await updateStatus(
          selectedConversation.id,
          status,
          companyId,
          selectedConversation.companyId,
        );
        debouncedLoadConversations(activeTab);
      } catch (error) {
        console.error('Failed to update status:', error);
      }
    },
    [selectedConversation, companyId, updateStatus, activeTab, debouncedLoadConversations],
  );

  const handleAssignment = useCallback(
    async (userId: string | null) => {
      if (!selectedConversation || !companyId) return;
      try {
        await assignConversation(
          selectedConversation.id,
          userId,
          companyId,
          selectedConversation.companyId,
        );
        debouncedLoadConversations(activeTab);
      } catch (error) {
        console.error('Failed to assign conversation:', error);
      }
    },
    [selectedConversation, companyId, assignConversation, activeTab, debouncedLoadConversations],
  );

  const handleMarkDone = useCallback(async () => {
    if (!selectedConversation || !companyId) return;
    try {
      await markAsDone(
        selectedConversation.id,
        companyId,
        selectedConversation.companyId,
      );
      debouncedLoadConversations(activeTab);
    } catch (error) {
      console.error('Failed to mark conversation as done:', error);
    }
  }, [selectedConversation, companyId, markAsDone, activeTab, debouncedLoadConversations]);

  const handleTogglePriority = useCallback(async () => {
    if (!selectedConversation || !companyId) return;
    try {
      await togglePriority(
        selectedConversation.id,
        !selectedConversation.priority,
        companyId,
        selectedConversation.companyId,
      );
      debouncedLoadConversations(activeTab);
    } catch (error) {
      console.error('Failed to toggle priority:', error);
    }
  }, [selectedConversation, companyId, togglePriority, activeTab, debouncedLoadConversations]);

  // AI Active state and toggle (Hierarchical SSOT)
  const aiHierarchy = selectedConversation?.aiStatusHierarchy;
  const isMasterAiDisabled = aiHierarchy
    ? (!aiHierarchy.masterAutoReplyEnabled || aiHierarchy.masterAgentPaused || !aiHierarchy.hasActiveAiKey)
    : false;
  const aiStatusReason = aiHierarchy?.reason;

  const isAiPaused = Boolean(
    selectedConversation?.aiPausedUntil &&
      new Date(selectedConversation.aiPausedUntil).getTime() > Date.now(),
  );
  const isAiActive = selectedConversation
    ? (aiHierarchy ? aiHierarchy.isEffectiveActive : (selectedConversation.aiEnabled !== false && !isAiPaused))
    : true;

  const handleToggleAi = useCallback(async () => {
    if (!selectedConversation) return;

    const isCurrentlyPaused = Boolean(
      selectedConversation.aiPausedUntil &&
        new Date(selectedConversation.aiPausedUntil).getTime() > Date.now(),
    );
    const isCurrentlyActive =
      selectedConversation.aiEnabled !== false && !isCurrentlyPaused;
    const nextAiEnabled = !isCurrentlyActive;

    const convId = selectedConversation.id;
    const targetCo = selectedConversation.companyId;
    const api = companyApi(targetCo);

    updateConversationInList(convId, {
      aiEnabled: nextAiEnabled,
      aiPausedUntil: nextAiEnabled ? null : selectedConversation.aiPausedUntil,
    });

    try {
      if (targetCo) {
        await apiService.updateConversation(
          convId,
          { aiEnabled: nextAiEnabled },
          api,
        );
      } else {
        await apiService.updateConversation(convId, {
          aiEnabled: nextAiEnabled,
        });
      }

      if (isMasterAiDisabled && nextAiEnabled) {
        toast.warning(
          t(
            'facebookInbox.masterAiDisabledWarning',
            'الرد الآلي للإيجنت معطل من الإعدادات الرئيسية. لا يمكن تفعيل الرد الآلي لهذه المحادثة حتى يتم تشغيل الإيجنت من الإعدادات الرئيسية.',
          ),
        );
      } else {
        toast.success(
          nextAiEnabled
            ? t(
                'facebookInbox.aiEnabledSuccess',
                'تم تشغيل الرد الآلي للذكاء الاصطناعي لهذه المحادثة',
              )
            : t(
                'facebookInbox.aiDisabledSuccess',
                'تم إيقاف الذكاء الاصطناعي عن هذه المحادثة (التحكم يدوي)',
              ),
        );
      }
    } catch (err) {
      console.error('Failed to toggle AI status:', err);
      toast.error(
        t('facebookInbox.aiToggleFailed', 'تعذر تغيير حالة الذكاء الاصطناعي'),
      );
      updateConversationInList(selectedConversation.id, {
        aiEnabled: !nextAiEnabled,
        aiPausedUntil: selectedConversation.aiPausedUntil,
      });
    }
  }, [selectedConversation, updateConversationInList, t]);

  const handleTagsChange = useCallback(
    async (tags: string[]) => {
      if (!selectedConversation || !companyId) return;
      try {
        await addTags(selectedConversation.id, tags, companyId);
        debouncedLoadConversations(activeTab);
      } catch (error) {
        console.error('Failed to update tags:', error);
      }
    },
    [selectedConversation, companyId, addTags, activeTab, debouncedLoadConversations],
  );

  const handleDeleteConversation = useCallback(async () => {
    if (!selectedConversation || !companyId) return;

    const confirmed = window.confirm(
      t('conversations.deleteConversationConfirm', {
        name: selectedConversation.customerName,
      }),
    );
    if (!confirmed) return;

    try {
      await deleteConversation(
        selectedConversation.id,
        companyId,
        selectedConversation.companyId,
      );
      selectConversation(null);
      clearConversationUrlParam();
      clearSelection();
      loadConversations(
        1,
        false,
        activeTab,
        debouncedSearchQuery.trim() || undefined,
        channel,
        filters.priorityOnly,
      );
      alert(t('conversations.deleteConversationSuccess'));
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      alert(t('conversations.deleteConversationFailed'));
    }
  }, [
    selectedConversation,
    companyId,
    deleteConversation,
    selectConversation,
    clearConversationUrlParam,
    clearSelection,
    loadConversations,
    activeTab,
    debouncedSearchQuery,
    channel,
    filters.priorityOnly,
    t,
  ]);

  const handleDeleteMessage = useCallback(
    async (messageId: string) => {
      if (!selectedConversation || !companyId) return;
      if (!window.confirm(t('conversations.deleteMessageConfirm'))) return;

      try {
        await deleteMessage(
          selectedConversation.id,
          messageId,
          selectedConversation.companyId,
        );
        loadMessages(selectedConversation.id, 1, selectedConversation.companyId);
        alert(t('conversations.deleteMessageSuccess'));
      } catch {
        alert(t('conversations.deleteMessageFailed'));
      }
    },
    [selectedConversation, companyId, deleteMessage, loadMessages, t],
  );

  const handleForwardRequest = useCallback(
    (message: InboxMessage) => {
      setMessageToForward(message);
      setForwardModalOpen(true);
    },
    [setMessageToForward, setForwardModalOpen],
  );

  const handleForward = useCallback(
    async (_targetConversationId: string) => {
      setForwardModalOpen(false);
      alert(t('conversations.messageForwarded'));
    },
    [setForwardModalOpen, t],
  );

  const handleStarMessage = useCallback(
    async (messageId: string, _isStarred: boolean) => {
      if (!selectedConversation || !companyId) return;
      try {
        await toggleMessageStar(
          selectedConversation.id,
          messageId,
          selectedConversation.companyId,
        );
      } catch (error) {
        console.error('Failed to star message:', error);
      }
    },
    [selectedConversation, companyId, toggleMessageStar],
  );

  const handleMessageReaction = useCallback(
    async (messageId: string, reaction: string | null) => {
      if (!selectedConversation || !companyId) return;
      try {
        await toggleMessageReaction(
          selectedConversation.id,
          messageId,
          reaction ?? '',
          selectedConversation.companyId,
        );
      } catch (error) {
        console.error('Failed to set reaction:', error);
      }
    },
    [selectedConversation, companyId, toggleMessageReaction],
  );

  const handleReplyToMessage = useCallback(
    (message: InboxMessage) => {
      setReplyToMessage(message);
    },
    [setReplyToMessage],
  );

  const handleCancelReply = useCallback(() => {
    setReplyToMessage(null);
  }, [setReplyToMessage]);

  const handleSnoozeConfirm = useCallback(
    async (until: Date) => {
      if (!selectedConversation || !companyId) return;
      try {
        await snoozeConversation(
          selectedConversation.id,
          until,
          companyId,
          selectedConversation.companyId,
        );
        setSnoozeModalOpen(false);
        debouncedLoadConversations(activeTab);
        alert(t('conversations.conversationSnoozed'));
      } catch {
        alert(t('conversations.snoozeFailed'));
      }
    },
    [
      selectedConversation,
      companyId,
      snoozeConversation,
      activeTab,
      debouncedLoadConversations,
      setSnoozeModalOpen,
      t,
    ],
  );

  const handleBlockCustomer = useCallback(async () => {
    if (!selectedConversation?.pageId || !selectedConversation?.customerId) {
      alert(t('conversations.pageOrCustomerUnavailable'));
      return;
    }

    const targetCo = selectedConversation.companyId;
    const api = companyApi(targetCo);
    try {
      setBlocking(true);
      if (targetCo) {
        await apiService.blockCustomerOnPage(
          selectedConversation.customerId,
          selectedConversation.pageId,
          blockReason || undefined,
          api,
        );
      } else {
        await apiService.blockCustomerOnPage(
          selectedConversation.customerId,
          selectedConversation.pageId,
          blockReason || undefined,
        );
      }
      setIsBlocked(true);
      setShowBlockModal(false);
      setBlockReason('');
      alert(t('conversations.blockCustomerSuccess'));
    } catch (error: unknown) {
      alert(getApiError(error).message || t('conversations.blockCustomerFailed'));
    } finally {
      setBlocking(false);
    }
  }, [
    selectedConversation?.companyId,
    selectedConversation?.pageId,
    selectedConversation?.customerId,
    blockReason,
    setBlocking,
    setIsBlocked,
    setShowBlockModal,
    setBlockReason,
    t,
  ]);

  const handleUnblockCustomer = useCallback(async () => {
    if (!selectedConversation?.pageId || !selectedConversation?.customerId) {
      alert(t('conversations.pageOrCustomerUnavailable'));
      return;
    }

    if (!window.confirm(t('conversations.unblockConfirmMessage'))) return;

    const targetCo = selectedConversation.companyId;
    const api = companyApi(targetCo);
    try {
      setBlocking(true);
      if (targetCo) {
        await apiService.unblockCustomerOnPage(
          selectedConversation.customerId,
          selectedConversation.pageId,
          api,
        );
      } else {
        await apiService.unblockCustomerOnPage(
          selectedConversation.customerId,
          selectedConversation.pageId,
        );
      }
      setIsBlocked(false);
      alert(t('conversations.unblockCustomerSuccess'));
    } catch (error: unknown) {
      alert(getApiError(error).message || t('conversations.unblockCustomerFailed'));
    } finally {
      setBlocking(false);
    }
  }, [
    selectedConversation?.companyId,
    selectedConversation?.pageId,
    selectedConversation?.customerId,
    setBlocking,
    setIsBlocked,
    t,
  ]);

  const handleCopyConversationLink = useCallback(
    (conversationId: string, conversationCompanyId?: string) => {
      const co =
        conversationCompanyId ??
        getConversationCompanyId?.(conversationId) ??
        selectedConversation?.companyId;
      const baseCo = openCompanyId ?? companyId;
      const coQuery = co && baseCo && co !== baseCo ? `&co=${encodeURIComponent(co)}` : '';
      const conversationLink = `${window.location.origin}${inboxPath}?conversation=${conversationId}${coQuery}`;
      navigator.clipboard
        .writeText(conversationLink)
        .then(() => {
          setCopiedLink(true);
          setTimeout(() => setCopiedLink(false), 2000);
        })
        .catch((err) => {
          console.error('Failed to copy link:', err);
          alert(`${t('inbox.conversationLink')}:\n${conversationLink}`);
        });
    },
    [inboxPath, openCompanyId, companyId, getConversationCompanyId, selectedConversation?.companyId, t],
  );

  return {
    sending: senderData.sending,
    uploadingFile: senderData.uploadingFile,
    updating,
    updatingTags,
    copiedLink,
    messagesContainerRef: scrollData.messagesContainerRef,
    handleScroll: scrollData.handleScroll,
    repliedMessages: scrollData.repliedMessages,
    messagesById: scrollData.messagesById,
    handleScrollToMessage: scrollData.handleScrollToMessage,
    handleSendMessage: senderData.handleSendMessage,
    handleRetryMessage: senderData.handleRetryMessage,
    handleSendFile: senderData.handleSendFile,
    handleSendFiles: senderData.handleSendFiles,
    handleSelectTextFromGallery: senderData.handleSelectTextFromGallery,
    handleSendQuickReply: senderData.handleSendQuickReply,
    handleSelectImageFromGallery: senderData.handleSelectImageFromGallery,
    handleSelectMultipleImagesFromGallery:
      senderData.handleSelectMultipleImagesFromGallery,
    handleSendProductImages: senderData.handleSendProductImages,
    handleBulkMarkDone,
    handleStatusChange,
    handleAssignment,
    handleMarkDone,
    handleTogglePriority,
    isAiPaused,
    isAiActive,
    isMasterAiDisabled,
    aiStatusReason,
    handleToggleAi,
    handleTagsChange,
    handleDeleteConversation,
    handleDeleteMessage,
    handleForwardRequest,
    handleForward,
    handleStarMessage,
    handleMessageReaction,
    handleReplyToMessage,
    handleCancelReply,
    handleSnoozeConfirm,
    handleBlockCustomer,
    handleUnblockCustomer,
    handleCopyConversationLink,
  };
}

export default useFacebookInboxActions;
