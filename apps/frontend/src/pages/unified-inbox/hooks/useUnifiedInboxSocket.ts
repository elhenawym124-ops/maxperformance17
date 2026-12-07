import { useEffect, useRef } from 'react';
import { socketService } from '@/services/socketService';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
const toIsoString = (value: unknown): string => {
  if (typeof value === 'string' && value) return value;
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value ?? ''));
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
};
const resolveConversationId = (payload: any): string | null => {
  if (!payload) return null;
  if (typeof payload === 'string') return payload;
  const id =
    payload.id ?? payload.conversationId ?? payload.metadata?.['conversationId'];
  return typeof id === 'string' && id ? id : null;
};
const buildConversationPatch = (payload: any): Partial<UnifiedConversation> => {
  const patch: Partial<UnifiedConversation> = {};
  if (typeof payload?.unreadCount === 'number') patch.unreadCount = payload.unreadCount;
  if (typeof payload?.status === 'string') patch.status = payload.status.toLowerCase();
  if (typeof payload?.isPinned === 'boolean') patch.isPinned = payload.isPinned;
  if (typeof payload?.isMuted === 'boolean') patch.isMuted = payload.isMuted;
  if (typeof payload?.aiEnabled === 'boolean') patch.aiEnabled = payload.aiEnabled;
  if (payload?.assignedTo !== undefined) patch.assignedTo = payload.assignedTo;
  if (typeof payload?.lastMessage === 'string') patch.lastMessage = payload.lastMessage;
  if (payload?.lastMessageTime) patch.lastMessageTime = toIsoString(payload.lastMessageTime);
  if (typeof payload?.lastMessageIsFromCustomer === 'boolean') {
    patch.lastMessageIsFromCustomer = payload.lastMessageIsFromCustomer;
  }
  return patch;
};
const normalizeSocketMessage = (message: any): UnifiedMessage | null => {
  if (!message) return null;
  const id = message.id ?? message.messageId;
  if (!id) return null;
  return {
    id: String(id),
    platform: typeof message.platform === 'string' ? message.platform : '',
    messageId: message.messageId,
    content: message.content ?? '',
    type: message.type ?? 'text',
    isFromCustomer: message.isFromCustomer === true,
    timestamp: toIsoString(message.timestamp),
    status: message.status ?? 'sent',
    mediaUrl: message.mediaUrl ?? message.fileUrl ?? null,
    mediaType: message.mediaType ?? null,
    mediaFileName: message.mediaFileName ?? message.fileName ?? null,
    quotedMessage: null,
    sender: message.isFromCustomer === true ? 'customer' : 'agent',
    interactiveData: null,
    isAIResponse: message.isAIResponse === true,
  };
};
const appendMessage = (
  previous: UnifiedMessage[],
  message: UnifiedMessage,
): UnifiedMessage[] => {
  const duplicate = previous.some(
    (existing) =>
      existing.id === message.id ||
      (message.messageId && existing.messageId === message.messageId),
  );
  return duplicate ? previous : [...previous, message];
};
const normalizeNewConversation = (
  payload: any,
): UnifiedConversation | null => {
  const id = payload?.id;
  if (typeof id !== 'string' || !id) return null;
  const platform =
    payload.platform === 'facebook' ||
    payload.platform === 'instagram' ||
    payload.platform === 'whatsapp' ||
    payload.platform === 'telegram'
      ? payload.platform
      : 'facebook';
  return {
    id,
    platform,
    contactName: payload.contactName ?? payload.customerName ?? '',
    contactAvatar: payload.contactAvatar ?? payload.customerAvatar ?? null,
    contactId: payload.contactId ?? payload.customerId ?? '',
    contactEmail: payload.contactEmail ?? payload.customerEmail ?? null,
    contactPhone: payload.contactPhone ?? payload.customerPhone ?? null,
    lastMessage: payload.lastMessage ?? '',
    lastMessageType: payload.lastMessageType ?? 'text',
    lastMessageTime: toIsoString(payload.lastMessageTime),
    lastMessageIsFromCustomer: payload.lastMessageIsFromCustomer !== false,
    unreadCount: typeof payload.unreadCount === 'number' ? payload.unreadCount : 0,
    status: payload.status ?? 'active',
    assignedTo: payload.assignedTo ?? null,
    isPinned: payload.isPinned === true,
    isMuted: payload.isMuted === true,
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    metadata: payload.metadata ?? {},
    aiEnabled: payload.aiEnabled,
  };
};
export const useUnifiedInboxSocket = (
  selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  setConversations: React.Dispatch<
    React.SetStateAction<UnifiedConversation[]>
  >,
  setMessages: React.Dispatch<React.SetStateAction<UnifiedMessage[]>>,
  scrollToBottom: () => void,
) => {
  const selectedConversationRef = useRef(selectedConversation);
  selectedConversationRef.current = selectedConversation;
  useEffect(() => {
    socketService.connect();
    const handleNewMessage = (message: any) => {
      const conversationId = resolveConversationId(message);
      const normalized = normalizeSocketMessage(message);
      if (!conversationId || !normalized) return;
      const isFromCustomer = normalized.isFromCustomer;
      const isOpen = selectedConversationRef.current?.id === conversationId;
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId
            ? {
                ...conversation,
                lastMessage: normalized.content || conversation.lastMessage,
                lastMessageTime: normalized.timestamp,
                lastMessageIsFromCustomer: isFromCustomer,
                unreadCount:
                  isFromCustomer && !isOpen
                    ? conversation.unreadCount + 1
                    : conversation.unreadCount,
              }
            : conversation,
        ),
      );
      if (isOpen) {
        setMessages((previous) => appendMessage(previous, normalized));
        setTimeout(() => scrollToBottom(), 50);
      }
    };
    socketService.onMessage(handleNewMessage);
    const handleNewConversation = (payload: any) => {
      const conversation = normalizeNewConversation(payload);
      if (!conversation) return;
      setConversations((previous) =>
        previous.some((row) => row.id === conversation.id)
          ? previous
          : [conversation, ...previous],
      );
    };
    socketService.onNewConversation(handleNewConversation);
    const handleMessagesRead = (payload: any) => {
      const conversationId = resolveConversationId(payload);
      if (!conversationId) return;
      if (selectedConversationRef.current?.id !== conversationId) return;
      const watermark =
        typeof payload?.watermark === 'number' ? payload.watermark : null;
      setMessages((previous) =>
        previous.map((message) => {
          if (message.isFromCustomer) return message;
          if (watermark && new Date(message.timestamp).getTime() > watermark) {
            return message;
          }
          return { ...message, status: 'read' };
        }),
      );
    };
    socketService.on('messages_read', handleMessagesRead);
    const handleConversationUpdated = (payload: any) => {
      const conversationId = resolveConversationId(payload);
      if (!conversationId) return;
      const patch = buildConversationPatch(payload);
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId
            ? { ...conversation, ...patch }
            : conversation,
        ),
      );
      setSelectedConversation((previous) =>
        previous && previous.id === conversationId
          ? { ...previous, ...patch }
          : previous,
      );
    };
    socketService.on('conversation:updated', handleConversationUpdated);
    const handleConversationRead = (payload: any) => {
      const conversationId = resolveConversationId(payload);
      if (!conversationId) return;
      setConversations((previous) =>
        previous.map((conversation) =>
          conversation.id === conversationId
            ? { ...conversation, unreadCount: 0 }
            : conversation,
        ),
      );
      setSelectedConversation((previous) =>
        previous && previous.id === conversationId
          ? { ...previous, unreadCount: 0 }
          : previous,
      );
    };
    socketService.on('conversation:read', handleConversationRead);
    const handleWhatsAppMessage = (payload: any) => {
      const sessionId = payload?.sessionId;
      const message = payload?.message;
      if (!sessionId || !message?.remoteJid) return;
      setConversations((previous) => {
        const match = previous.find(
          (conversation) =>
            conversation.platform === 'whatsapp' &&
            conversation.metadata?.['sessionId'] === sessionId &&
            conversation.metadata?.['jid'] === message.remoteJid,
        );
        if (!match) return previous;
        const isOpen = selectedConversationRef.current?.id === match.id;
        return previous.map((conversation) =>
          conversation.id === match.id
            ? {
                ...conversation,
                lastMessage: message.content || conversation.lastMessage,
                lastMessageTime: toIsoString(message.timestamp),
                unreadCount:
                  message.fromMe || isOpen
                    ? conversation.unreadCount
                    : conversation.unreadCount + 1,
                lastMessageIsFromCustomer: !message.fromMe,
              }
            : conversation,
        );
      });
      if (
        selectedConversationRef.current?.platform !== 'whatsapp' ||
        selectedConversationRef.current.metadata?.['sessionId'] !== sessionId ||
        selectedConversationRef.current.metadata?.['jid'] !== message.remoteJid
      ) {
        return;
      }
      const normalized = normalizeSocketMessage({
        ...message,
        platform: 'whatsapp',
        isFromCustomer: !message.fromMe,
        mediaUrl: message.mediaUrl ?? null,
        mediaType: message.mediaType ?? null,
        mediaFileName: message.mediaFileName ?? null,
      });
      if (!normalized) return;
      setMessages((previous) => appendMessage(previous, normalized));
      setTimeout(() => scrollToBottom(), 50);
    };
    socketService.on('whatsapp:message:new', handleWhatsAppMessage);
    socketService.on('whatsapp:message:sent', handleWhatsAppMessage);
    const handleAiStatusChanged = (data: {
      conversationId: string;
      aiEnabled: boolean;
    }) => {
      if (!data?.conversationId) return;
      const matches = (conversation: UnifiedConversation) =>
        conversation.id === data.conversationId ||
        conversation.metadata?.['conversationId'] === data.conversationId;
      setConversations((previous) =>
        previous.map((conversation) =>
          matches(conversation)
            ? { ...conversation, aiEnabled: data.aiEnabled }
            : conversation,
        ),
      );
      setSelectedConversation((previous) =>
        previous && matches(previous)
          ? { ...previous, aiEnabled: data.aiEnabled }
          : previous,
      );
    };
    socketService.on('conversation:ai_status_changed', handleAiStatusChanged);
    return () => {
      socketService.off('new_message', handleNewMessage);
      socketService.off('conversation:new', handleNewConversation);
      socketService.off('messages_read', handleMessagesRead);
      socketService.off('conversation:updated', handleConversationUpdated);
      socketService.off('conversation:read', handleConversationRead);
      socketService.off('whatsapp:message:new', handleWhatsAppMessage);
      socketService.off('whatsapp:message:sent', handleWhatsAppMessage);
      socketService.off('conversation:ai_status_changed', handleAiStatusChanged);
    };
  }, [scrollToBottom, setConversations, setMessages, setSelectedConversation]);
};
