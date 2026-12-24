import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/services/apiClient';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
import { inCompany } from '../utils/companyInbox';
import {
  buildMessagesParams,
  getTotalPages,
  mergeOlderMessages,
} from '../utils/unifiedInboxParams';
import { useUnifiedInboxComposer } from './useUnifiedInboxComposer';
import { useUnifiedInboxMessageActions } from './useUnifiedInboxMessageActions';

interface ApiResponse<T = unknown> {
  success?: boolean;
  data?: T;
  pagination?: { page?: number; total?: number; limit?: number; totalPages?: number };
}

const MESSAGES_PAGE_SIZE = 50;

/** Thread state + pagination. Composer and message-action state are composed in. */
export const useUnifiedInboxMessages = (
  selectedConversation: UnifiedConversation | null,
  setConversations: React.Dispatch<
    React.SetStateAction<UnifiedConversation[]>
  >,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
) => {
  const [messages, setMessages] = useState<UnifiedMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesAbortRef = useRef<AbortController | null>(null);
  const shownIdRef = useRef<string | null>(null);
  const pageRef = useRef(1);
  const totalPagesRef = useRef(1);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const loadMessages = useCallback(
    async (conversation: UnifiedConversation) => {
      messagesAbortRef.current?.abort();
      const controller = new AbortController();
      messagesAbortRef.current = controller;
      // Should this one fail to load, the previous customer's messages must not stand under its name.
      if (shownIdRef.current !== conversation.id) setMessages([]);
      shownIdRef.current = conversation.id;
      try {
        setLoadingMessages(true);
        const params = buildMessagesParams(conversation, 1);
        const response = await apiClient.get<ApiResponse<UnifiedMessage[]>>(
          `/api/v1/unified-inbox/conversations/${conversation.id}/messages?${params.toString()}`,
          { signal: controller.signal, ...inCompany(conversation) },
        );
        if (response.data?.success) {
          setMessages(response.data.data ?? []);
          const totalPages = getTotalPages(
            response.data.pagination,
            MESSAGES_PAGE_SIZE,
          );
          totalPagesRef.current = totalPages;
          pageRef.current = 1;
          setHasMoreMessages(totalPages > 1);
          setTimeout(() => scrollToBottom(), 100);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        console.error('Error loading messages:', error);
      } finally {
        if (messagesAbortRef.current === controller) setLoadingMessages(false);
      }
    },
    [scrollToBottom],
  );

  const loadOlderMessages = useCallback(async (): Promise<void> => {
    if (!selectedConversation || loadingOlder || !hasMoreMessages) return;
    const nextPage = pageRef.current + 1;
    if (nextPage > totalPagesRef.current) {
      setHasMoreMessages(false);
      return;
    }
    setLoadingOlder(true);
    try {
      const params = buildMessagesParams(selectedConversation, nextPage);
      const response = await apiClient.get<ApiResponse<UnifiedMessage[]>>(
        `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages?${params.toString()}`,
        inCompany(selectedConversation),
      );
      if (response.data?.success) {
        const older = response.data.data ?? [];
        setMessages((previous) => mergeOlderMessages(previous, older));
        pageRef.current = nextPage;
        totalPagesRef.current = getTotalPages(
          response.data.pagination,
          MESSAGES_PAGE_SIZE,
        );
        setHasMoreMessages(nextPage < totalPagesRef.current);
      }
    } catch (error) {
      console.error('Error loading older messages:', error);
    } finally {
      setLoadingOlder(false);
    }
  }, [hasMoreMessages, loadingOlder, selectedConversation]);

  const composer = useUnifiedInboxComposer(
    selectedConversation,
    setConversations,
    setSelectedConversation,
    scrollToBottom,
    // The live event of a sent message may come before its answer.
    (sent) => setMessages((previous) => [
      ...previous,
      ...sent.filter((message) => !previous.some((shown) => shown.id === message.id)),
    ]),
  );

  const actions = useUnifiedInboxMessageActions(
    selectedConversation,
    messages,
    setMessages,
    loadMessages,
  );

  useEffect(
    () => () => {
      messagesAbortRef.current?.abort();
    },
    [],
  );

  return {
    messages,
    setMessages,
    loadingMessages,
    hasMoreMessages,
    loadingOlder,
    messagesEndRef,
    messagesContainerRef,
    loadMessages,
    loadOlderMessages,
    scrollToBottom,
    ...composer,
    ...actions,
  };
};
