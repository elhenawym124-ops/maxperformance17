import { useEffect, useRef } from 'react';
import type { LiveSource } from '@/services/companyFeed';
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
    // A message carries its own id next to its conversation's.
    payload.conversationId ?? payload.id ?? payload.metadata?.['conversationId'];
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
  conversations: UnifiedConversation[],
  selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  setConversations: React.Dispatch<
    React.SetStateAction<UnifiedConversation[]>
  >,
  setMessages: React.Dispatch<React.SetStateAction<UnifiedMessage[]>>,
  scrollToBottom: () => void,
  /** Carries the other companies' events too; the open company's own connection without it. */
  feed: LiveSource | null,
  /** A message came for a conversation that is not in the list. */
  onUnknownConversation?: (companyId?: string) => void,
) => {
  const onUnknownRef = useRef(onUnknownConversation);
  onUnknownRef.current = onUnknownConversation;
  const rowsRef = useRef(conversations);
  rowsRef.current = conversations;
  const selectedConversationRef = useRef(selectedConversation);
  selectedConversationRef.current = selectedConversation;
  useEffect(() => {
    if (!feed) socketService.connect();
    const source: LiveSource = feed ?? socketService;
    const handleNewMessage = (message: any) => {
      const conversationId = resolveConversationId(message);
      const normalized = normalizeSocketMessage(message);
      if (!conversationId || !normalized) return;
      if (!rowsRef.current.some((row) => row.id === conversationId)) onUnknownRef.current?.(message.companyId);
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
    source.on('new_message', handleNewMessage);
    const handleNewConversation = (payload: any) => {
      // It may be any company's: read it from there, with its name.
      if (feed) {
        onUnknownRef.current?.(payload?.companyId);
        return;
      }
      const conversation = normalizeNewConversation(payload);
      if (!conversation) return;
      setConversations((previous) =>
        previous.some((row) => row.id === conversation.id)
          ? previous
          : [conversation, ...previous],
      );
    };
    source.on('conversation:new', handleNewConversation);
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
    source.on('messages_read', handleMessagesRead);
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
    source.on('conversation:updated', handleConversationUpdated);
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
    source.on('conversation:read', handleConversationRead);
    const handleWhatsAppMessage = (payload: any) => {
      const sessionId = payload?.sessionId;
      const message = payload?.message;
      if (!sessionId || !message?.remoteJid) return;
      const ofSession = rowsRef.current.filter((row) => row.metadata?.['sessionId'] === sessionId);
      if (!ofSession.some((row) => row.metadata?.['jid'] === message.remoteJid)) onUnknownRef.current?.(ofSession[0]?.companyId);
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
    source.on('whatsapp:message:new', handleWhatsAppMessage);
    source.on('whatsapp:message:sent', handleWhatsAppMessage);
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
    source.on('conversation:ai_status_changed', handleAiStatusChanged);
    return () => {
      source.off('new_message', handleNewMessage);
      source.off('conversation:new', handleNewConversation);
      source.off('messages_read', handleMessagesRead);
      source.off('conversation:updated', handleConversationUpdated);
      source.off('conversation:read', handleConversationRead);
      source.off('whatsapp:message:new', handleWhatsAppMessage);
      source.off('whatsapp:message:sent', handleWhatsAppMessage);
      source.off('conversation:ai_status_changed', handleAiStatusChanged);
    };
  }, [feed, scrollToBottom, setConversations, setMessages, setSelectedConversation]);
};
