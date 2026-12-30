import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { socketService } from '@/services/socketService';
import {
  requestBrowserNotificationPermission,
  showBrowserNotification as showNativeBrowserNotification,
} from '@/utils/browserNotifications';
import type { InboxConversation, InboxMessage, InboxTab } from '@/types/inbox.types';
import type { LiveSource } from '@/services/companyFeed';
import type { SocketInboxMessage } from '../types/facebookInboxTypes';

interface UseFacebookInboxSocketParams {
  socket: any;
  isConnected: boolean;
  feed?: LiveSource | null;
  shownCompanyIds?: string[];
  openCompanyId?: string | null;
  channel: string;
  selectedConversation: InboxConversation | null;
  activeTab: InboxTab;
  addMessage: (msg: InboxMessage) => void;
  updateMessage: (id: string, updater: (prev: InboxMessage) => InboxMessage) => void;
  updateConversationInList: (id: string, updates: Partial<InboxConversation>) => void;
  markMessagesAsRead: (watermark: number) => void;
  debouncedLoadConversations: (tab: InboxTab) => void;
  loadMessages: (conversationId: string, pageNum?: number, targetCompanyId?: string) => void;
  userId?: string;
}

export function useFacebookInboxSocket({
  socket,
  isConnected,
  feed,
  shownCompanyIds,
  openCompanyId,
  channel,
  selectedConversation,
  activeTab,
  addMessage,
  updateMessage,
  updateConversationInList,
  markMessagesAsRead,
  debouncedLoadConversations,
  loadMessages,
  userId,
}: UseFacebookInboxSocketParams) {
  const shownKey = (shownCompanyIds || []).join(',');
  const { t } = useTranslation();

  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);

  // Grace period on initial mount to avoid flickering disconnect
  const [hasConnectionGracePeriodPassed, setHasConnectionGracePeriodPassed] =
    useState(false);
  useEffect(() => {
    const timer = setTimeout(() => {
      setHasConnectionGracePeriodPassed(true);
    }, 3000);
    return () => clearTimeout(timer);
  }, []);

  const playNotificationSound = useCallback(() => {
    if (!soundEnabled) return;
    socketService.playNotificationSound();
  }, [soundEnabled]);

  const showBrowserNotification = useCallback(
    (title: string, body: string, icon?: string) => {
      if (!notificationsEnabled) return;

      const notificationOptions = {
        title,
        body,
        icon: icon || '/favicon.ico',
        tag: 'new-message',
        requireInteraction: false,
        silent: false,
      };

      const wasShown = showNativeBrowserNotification(notificationOptions);
      if (wasShown) return;

      if ('Notification' in window && Notification.permission !== 'denied') {
        void requestBrowserNotificationPermission().then((permission) => {
          if (permission === 'granted') {
            showNativeBrowserNotification(notificationOptions);
          }
        });
      }
    },
    [notificationsEnabled],
  );

  const activeTabRef = useRef<InboxTab>(activeTab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    const source = feed ?? (isConnected ? socket : null);
    if (!source) return;

    const shownSet = shownKey ? new Set(shownKey.split(',')) : null;
    const isCompanyShown = (cid?: string) => {
      // Many events name only their conversation, which is in the list or it is not.
      if (!cid) return true;
      return shownSet ? shownSet.has(cid) : !openCompanyId || cid === openCompanyId;
    };

    const handleNewMessage = (data: SocketInboxMessage & { companyId?: string }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (data.channel && data.channel !== channel) return;
      if (
        selectedConversation &&
        data.conversationId === selectedConversation.id
      ) {
        addMessage(data);
      }

      if (data.isFromCustomer) {
        // تحديث فوري لنافذة الـ 24 ساعة وحالة المحادثة في الذاكرة لمنع قفل الرد
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
        updateConversationInList(data.conversationId, {
          isWindowExpired: false,
          windowExpiresAt: expiresAt.toISOString(),
          lastInboundAt: now.toISOString(),
          lastMessageIsFromCustomer: true,
          lastMessageTime: now,
          lastMessage: data.content || '',
          unreadCount: (selectedConversation?.id === data.conversationId) ? 0 : 1
        });

        playNotificationSound();
        if (
          !selectedConversation ||
          data.conversationId !== selectedConversation.id
        ) {
          showBrowserNotification(
            t('conversations.newMessageFrom', {
              name: data.customerName || t('conversations.customer'),
            }),
            data.content?.substring(0, 50) || t('conversations.newMessage'),
          );
        }
      }

      debouncedLoadConversations(activeTabRef.current);
    };

    source.on('new_message', handleNewMessage);

    const handleMessagesRead = (data: {
      conversationId: string;
      watermark: number;
      companyId?: string;
    }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (selectedConversation?.id === data.conversationId) {
        markMessagesAsRead(data.watermark);
      }
    };

    source.on('messages_read', handleMessagesRead);

    const handleReactionUpdated = (data: {
      conversationId: string;
      messageId: string;
      reactions: Record<string, string>;
      userId?: string;
      companyId?: string;
    }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (selectedConversation?.id === data.conversationId) {
        updateMessage(data.messageId, (prevMsg) => {
          const prevMeta =
            prevMsg.metadata && typeof prevMsg.metadata === 'object'
              ? { ...prevMsg.metadata }
              : {};
          return {
            ...prevMsg,
            metadata: {
              ...prevMeta,
              reactions: data.reactions,
              myReaction:
                (userId && data.reactions?.[userId]) || prevMeta.myReaction,
            },
          };
        });
      }
    };

    source.on('message_reaction_updated', handleReactionUpdated);

    const handleAiStatusChanged = (data: {
      conversationId: string;
      channel?: string;
      aiEnabled: boolean;
      aiPausedUntil?: string | null;
      aiStatusHierarchy?: any;
      companyId?: string;
    }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (data?.conversationId) {
        updateConversationInList(data.conversationId, {
          aiEnabled: data.aiEnabled,
          aiPausedUntil:
            data.aiPausedUntil ?? (data.aiEnabled ? null : undefined),
          ...(data.aiStatusHierarchy ? { aiStatusHierarchy: data.aiStatusHierarchy } : {}),
        });
      }
    };

    source.on('conversation:ai_status_changed', handleAiStatusChanged);

    const handleGlobalAiStatusChanged = (data?: { companyId?: string }) => {
      if (data?.companyId && !isCompanyShown(data.companyId)) return;
      debouncedLoadConversations(activeTabRef.current);
    };

    source.on('agent:global_ai_status_changed', handleGlobalAiStatusChanged);

    const handleMessageUpdated = (data: {
      id: string;
      conversationId: string;
      deliveryStatus: 'PENDING' | 'SENT' | 'FAILED';
      failureReason?: string | null;
      status?: 'sending' | 'sent' | 'delivered' | 'read' | 'error';
      facebookMessageId?: string | null;
      companyId?: string;
    }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (
        selectedConversation &&
        data.conversationId === selectedConversation.id
      ) {
        updateMessage(data.id, (prevMsg) => ({
          ...prevMsg,
          deliveryStatus: data.deliveryStatus,
          failureReason: data.failureReason || prevMsg.failureReason,
          status:
            data.status ||
            (data.deliveryStatus === 'FAILED'
              ? 'error'
              : data.deliveryStatus === 'SENT'
                ? 'sent'
                : prevMsg.status),
          facebookMessageId: data.facebookMessageId || prevMsg.facebookMessageId,
        }));
      }

      if (data.deliveryStatus === 'FAILED') {
        updateConversationInList(data.conversationId, {
          hasFailedDelivery: true,
          lastMessageDeliveryStatus: 'FAILED',
          lastMessageFailureReason: data.failureReason || null,
        });
        toast.error(
          data.failureReason ||
            t('conversations.facebookDeliveryFailed', 'تعذر إرسال الرسالة إلى فيسبوك (Meta)'),
        );
      } else if (data.deliveryStatus === 'SENT') {
        updateConversationInList(data.conversationId, {
          hasFailedDelivery: false,
          lastMessageDeliveryStatus: 'SENT',
          lastMessageFailureReason: null,
        });
      }
    };

    source.on('message_updated', handleMessageUpdated);

    const handleConversationHistorySynced = (data: {
      conversationId: string;
      saved?: number;
      historyComplete?: boolean;
      hasPreConnectionHistory?: boolean;
      extractedPhone?: string | null;
      companyId?: string;
    }) => {
      if (!isCompanyShown(data.companyId)) return;
      if (!data?.conversationId) return;
      if (selectedConversation?.id === data.conversationId && (data.saved || 0) > 0) {
        loadMessages(data.conversationId, 1, selectedConversation.companyId);
      }
      window.dispatchEvent(
        new CustomEvent('inbox:history-synced', { detail: data }),
      );
    };

    source.on('conversation_history_synced', handleConversationHistorySynced);

    const handlePageRecentSynced = (data: {
      pageId?: string;
      pageName?: string | null;
      syncedConversations?: number;
      companyId?: string;
    }) => {
      if (data?.companyId && !isCompanyShown(data.companyId)) return;
      debouncedLoadConversations(activeTabRef.current);
      if ((data?.syncedConversations || 0) > 0) {
        toast.success(
          `تم جلب أحدث ${data.syncedConversations} محادثة من ${data.pageName || 'صفحة فيسبوك'} تلقائياً`,
        );
      }
    };

    source.on('facebook_page_recent_synced', handlePageRecentSynced);

    const handleAiEscalation = (data: {
      conversationId?: string | null;
      channel?: string;
      message?: string;
      reason?: string;
      companyId?: string;
    }) => {
      if (data?.companyId && !isCompanyShown(data.companyId)) return;
      if (data?.channel && data.channel !== channel) return;
      toast.warning(
        data?.message || 'محادثة تحتاج متابعة بشرية فورية',
      );
      debouncedLoadConversations(activeTabRef.current);
    };

    source.on('ai:escalation', handleAiEscalation);

    return () => {
      source.off('new_message', handleNewMessage);
      source.off('messages_read', handleMessagesRead);
      source.off('message_reaction_updated', handleReactionUpdated);
      source.off('conversation:ai_status_changed', handleAiStatusChanged);
      source.off('agent:global_ai_status_changed', handleGlobalAiStatusChanged);
      source.off('message_updated', handleMessageUpdated);
      source.off('conversation_history_synced', handleConversationHistorySynced);
      source.off('facebook_page_recent_synced', handlePageRecentSynced);
      source.off('ai:escalation', handleAiEscalation);
    };
  }, [
    feed,
    socket,
    isConnected,
    shownKey,
    openCompanyId,
    channel,
    selectedConversation,
    addMessage,
    updateMessage,
    updateConversationInList,
    userId,
    debouncedLoadConversations,
    loadMessages,
    playNotificationSound,
    showBrowserNotification,
    markMessagesAsRead,
    t,
  ]);

  // Handle external order creation event
  useEffect(() => {
    const handleOrderCreated = (event: Event) => {
      const customEvent = event as CustomEvent<{
        order: any;
        orderId: string;
        orderNumber?: string;
        conversationId?: string;
        confirmationMessage?: any;
      }>;
      const detail = customEvent.detail;
      if (!detail) return;

      const orderConvId = detail.conversationId || detail.order?.conversationId;
      if (orderConvId && selectedConversation?.id === orderConvId) {
        if (detail.confirmationMessage) {
          addMessage(detail.confirmationMessage);
        } else {
          loadMessages(orderConvId);
        }
      }

      debouncedLoadConversations(activeTabRef.current);
    };

    window.addEventListener('inbox:order-created', handleOrderCreated);
    return () => {
      window.removeEventListener('inbox:order-created', handleOrderCreated);
    };
  }, [selectedConversation?.id, addMessage, loadMessages, debouncedLoadConversations]);

  return {
    soundEnabled,
    setSoundEnabled,
    notificationsEnabled,
    setNotificationsEnabled,
    hasConnectionGracePeriodPassed,
    playNotificationSound,
    showBrowserNotification,
  };
}

export default useFacebookInboxSocket;
