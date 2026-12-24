import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/services/apiClient';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import { inCompany } from '../utils/companyInbox';

const BACKEND_STATUS_ALIASES: Record<string, string> = {
  done: 'resolved',
  open: 'active',
};

const BACKEND_STATUSES = ['active', 'pending', 'resolved', 'closed'] as const;

type BackendConversationStatus = (typeof BACKEND_STATUSES)[number];

/** Accepts UI status values and normalizes them onto the backend contract. */
export const normalizeConversationStatus = (
  status: string,
): BackendConversationStatus => {
  const normalized = (status ?? '').toLowerCase().trim();
  const mapped = BACKEND_STATUS_ALIASES[normalized] ?? normalized;
  return (BACKEND_STATUSES as readonly string[]).includes(mapped)
    ? (mapped as BackendConversationStatus)
    : 'active';
};

export const useUnifiedInboxActions = (
  selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  setConversations: React.Dispatch<
    React.SetStateAction<UnifiedConversation[]>
  >,
  handleToggleConvStar: (convId: string, isPinned: boolean) => void | Promise<void>,
  onRefresh?: () => void | Promise<void>,
) => {
  const { t } = useTranslation();

  const patchConversation = useCallback(
    (id: string, patch: Partial<UnifiedConversation>) => {
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === id ? { ...conversation, ...patch } : conversation,
        ),
      );
      setSelectedConversation((previous) =>
        previous && previous.id === id ? { ...previous, ...patch } : previous,
      );
    },
    [setConversations, setSelectedConversation],
  );

  const handleStatusChange = useCallback(
    async (status: string) => {
      if (!selectedConversation) return;
      const backendStatus = normalizeConversationStatus(status);
      patchConversation(selectedConversation.id, { status: backendStatus });
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
          { status: backendStatus },
          inCompany(selectedConversation),
        );
      } catch (error) {
        console.error('Error updating conversation status:', error);
      }
    },
    [patchConversation, selectedConversation],
  );

  const handleAssign = useCallback(
    async (userId: string | null, name?: string | null) => {
      if (!selectedConversation) return;
      const assignedTo = userId
        ? { id: userId, name: name ?? '', avatar: null }
        : null;
      patchConversation(selectedConversation.id, { assignedTo });
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
          { assignedTo: userId },
          inCompany(selectedConversation),
        );
      } catch (error) {
        console.error('Error assigning conversation:', error);
      }
    },
    [patchConversation, selectedConversation],
  );

  const handleMarkResolved = useCallback(async () => {
    if (!selectedConversation) return;
    // Keep the thread open; only its status changes.
    patchConversation(selectedConversation.id, { status: 'resolved' });
    try {
      await apiClient.put(
        `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
        { status: 'resolved' },
        inCompany(selectedConversation),
      );
      if (onRefresh) await onRefresh();
    } catch (error) {
      console.error('Error marking conversation as resolved:', error);
    }
  }, [onRefresh, patchConversation, selectedConversation]);

  // Local-only optimistic badge: backend unread-write support lands in Wave 2.
  const handleMarkUnread = useCallback(
    (conversationId?: string) => {
      const targetId = conversationId ?? selectedConversation?.id;
      if (!targetId) return;
      patchConversation(targetId, { unreadCount: 1 });
    },
    [patchConversation, selectedConversation],
  );

  const handleArchiveConversation = useCallback(async () => {
    if (!selectedConversation) return;
    try {
      await apiClient.put(
        `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
        { archived: true },
        inCompany(selectedConversation),
      );
      setConversations((previous) =>
        previous.filter(
          (conversation) => conversation.id !== selectedConversation.id,
        ),
      );
      setSelectedConversation(null);
    } catch (error) {
      console.error('Error archiving conversation:', error);
    }
  }, [selectedConversation, setConversations, setSelectedConversation]);

  const handleBlockCustomer = useCallback(async () => {
    if (!selectedConversation) return;
    if (!window.confirm(String(t('unifiedInbox.blockConfirm')))) return;
    try {
      await apiClient.put(
        `/api/v1/unified-inbox/customer/${selectedConversation.contactId}/block`,
        { blocked: true },
        inCompany(selectedConversation),
      );
      setConversations((previous) =>
        previous.filter(
          (conversation) => conversation.id !== selectedConversation.id,
        ),
      );
      setSelectedConversation(null);
      if (onRefresh) await onRefresh();
    } catch (error) {
      console.error('Error blocking customer:', error);
    }
  }, [onRefresh, selectedConversation, setConversations, setSelectedConversation, t]);

  const handleDeleteConversation = useCallback(async () => {
    if (!selectedConversation) return;
    if (!window.confirm(String(t('unifiedInbox.deleteConfirm')))) return;
    try {
      await apiClient.delete(
        `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
        inCompany(selectedConversation),
      );
      setConversations((previous) =>
        previous.filter(
          (conversation) => conversation.id !== selectedConversation.id,
        ),
      );
      setSelectedConversation(null);
    } catch (error) {
      console.error('Error deleting conversation:', error);
    }
  }, [selectedConversation, setConversations, setSelectedConversation, t]);

  const handleToggleAi = useCallback(async () => {
    if (!selectedConversation) return;
    const nextEnabled = selectedConversation.aiEnabled === false;
    patchConversation(selectedConversation.id, { aiEnabled: nextEnabled });
    try {
      await apiClient.put(
        `/api/v1/unified-inbox/conversations/${selectedConversation.id}`,
        { aiEnabled: nextEnabled },
        inCompany(selectedConversation),
      );
    } catch (error) {
      console.error('Error toggling AI status:', error);
      patchConversation(selectedConversation.id, { aiEnabled: !nextEnabled });
    }
  }, [patchConversation, selectedConversation]);

  const handleTogglePriority = useCallback(() => {
    if (!selectedConversation) return;
    void handleToggleConvStar(
      selectedConversation.id,
      selectedConversation.isPinned,
    );
  }, [handleToggleConvStar, selectedConversation]);

  const handleCopyConversationLink = useCallback(() => {
    if (!selectedConversation) return;
    const { id, companyId } = selectedConversation;
    const link = `${window.location.origin}/unified-inbox?c=${id}${companyId ? `&switchCompany=${companyId}` : ''}`;
    navigator.clipboard.writeText(link).catch(() => {});
  }, [selectedConversation]);

  const handleSnooze = useCallback(
    async (until: Date) => {
      if (!selectedConversation) return;
      try {
        await apiClient.post(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/snooze`,
          { snoozeUntil: until.toISOString() },
          inCompany(selectedConversation),
        );
        setConversations((previous) =>
          previous.filter(
            (conversation) => conversation.id !== selectedConversation.id,
          ),
        );
        setSelectedConversation(null);
      } catch (error) {
        console.error('Error snoozing conversation:', error);
      }
    },
    [selectedConversation, setConversations, setSelectedConversation],
  );

  const handleForwardMessage = useCallback(
    async (forwardMessage: any, targetConversationId: string) => {
      if (!forwardMessage) return;
      try {
        await apiClient.post(
          `/api/v1/unified-inbox/conversations/${targetConversationId}/messages`,
          {
            content: forwardMessage.content,
            type: forwardMessage.type || 'text',
            platform: forwardMessage.platform,
            mediaUrl: forwardMessage.mediaUrl,
            mediaFileName: forwardMessage.mediaFileName,
          },
          // Only conversations of the same company are offered.
          inCompany(selectedConversation),
        );
      } catch (error) {
        console.error('Error forwarding message:', error);
      }
    },
    [selectedConversation],
  );

  return {
    handleStatusChange,
    handleAssign,
    handleMarkResolved,
    handleMarkUnread,
    handleArchiveConversation,
    handleBlockCustomer,
    handleDeleteConversation,
    handleToggleAi,
    handleTogglePriority,
    handleCopyConversationLink,
    handleSnooze,
    handleForwardMessage,
  };
};
