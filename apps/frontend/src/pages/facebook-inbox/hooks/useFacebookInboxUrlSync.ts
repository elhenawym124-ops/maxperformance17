import { useEffect, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '@/services/apiClient';
import { companyApi } from '@/contexts/RecordCompany';
import type { MyCompany } from '@/hooks/useMyCompanies';
import { parseInboxConversationMetadata } from '@/utils/inboxConversationMetadata';
import type { InboxConversation, InboxTab } from '@/types/inbox.types';
import { getApiError } from '../types/facebookInboxTypes';

interface UseFacebookInboxUrlSyncParams {
  companyId: string | null | undefined;
  openCompanyId?: string | null;
  companies?: MyCompany[];
  conversations: InboxConversation[];
  selectConversation: (conversation: InboxConversation | null) => void;
  addConversationToList: (conv: InboxConversation) => void;
}

export function useFacebookInboxUrlSync({
  companyId,
  openCompanyId,
  companies,
  conversations,
  selectConversation,
  addConversationToList,
}: UseFacebookInboxUrlSyncParams) {
  const { t } = useTranslation();
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const companiesRef = useRef(companies);
  companiesRef.current = companies;
  const baseCompanyId = openCompanyId ?? companyId;

  const clearConversationUrlParam = useCallback(() => {
    if (typeof window === 'undefined') return;
    const currentUrl = new URL(window.location.href);
    let changed = false;
    for (const key of ['conversation', 'conversationId', 'co']) {
      if (currentUrl.searchParams.has(key)) {
        currentUrl.searchParams.delete(key);
        changed = true;
      }
    }
    if (!changed) return;
    const nextUrl = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
    window.history.replaceState({}, '', nextUrl);
  }, []);

  const syncConversationUrlParam = useCallback(
    (conversation: InboxConversation | null) => {
      if (typeof window === 'undefined') return;
      const currentUrl = new URL(window.location.href);
      if (!conversation) {
        clearConversationUrlParam();
        return;
      }
      currentUrl.searchParams.set('conversation', conversation.id);
      currentUrl.searchParams.delete('conversationId');
      if (
        conversation.companyId &&
        baseCompanyId &&
        conversation.companyId !== baseCompanyId
      ) {
        currentUrl.searchParams.set('co', conversation.companyId);
      } else {
        currentUrl.searchParams.delete('co');
      }
      const nextUrl = `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`;
      window.history.replaceState({}, '', nextUrl);
    },
    [baseCompanyId, clearConversationUrlParam],
  );

  const loadSpecificConversation = useCallback(
    async (conversationId: string, urlCompanyId?: string) => {
      if ((!baseCompanyId && !urlCompanyId) || !conversationId) return;

      const listCompanies = companiesRef.current || [];
      const resolvedCo =
        urlCompanyId || (listCompanies.length > 0 ? baseCompanyId ?? undefined : undefined);

      try {
        const existingConversation = conversationsRef.current.find(
          (c) =>
            c.id === conversationId &&
            (!urlCompanyId || !c.companyId || c.companyId === urlCompanyId),
        );
        if (existingConversation) {
          selectConversation(existingConversation);
          return;
        }

        const response = urlCompanyId
          ? await companyApi(urlCompanyId).get(`/conversations/${conversationId}`)
          : await apiClient.get(`/conversations/${conversationId}`, {
              params: { companyId: baseCompanyId },
            });

        const convData = response.data?.data || response.data;
        if (!convData) {
          clearConversationUrlParam();
          return;
        }

        const metadata = parseInboxConversationMetadata(convData.metadata);
        const coName = resolvedCo
          ? listCompanies.find((c) => c.id === resolvedCo)?.name
          : undefined;

        const formattedConversation: InboxConversation = {
          id: convData.id,
          ...(resolvedCo ? { companyId: resolvedCo } : {}),
          ...(coName ? { companyName: coName } : {}),
          customerId: convData.customerId,
          customerName:
            convData.customer?.name ||
            convData.customerName ||
            t('conversations.customer'),
          customerAvatar: convData.customer?.avatar || convData.customerAvatar,
          lastMessage: convData.lastMessage || t('conversations.noMessages'),
          lastMessageTime: new Date(
            convData.lastMessageTime || convData.updatedAt,
          ),
          unreadCount: convData.unreadCount || 0,
          platform: 'facebook' as const,
          tab: (() => {
            const status = (convData.status || 'active').toLowerCase();
            if (status === 'resolved' || status === 'done') return 'done';
            if (
              status === 'active' ||
              status === 'open' ||
              status === 'pending'
            ) {
              const metadataTab = metadata?.tab || metadata?.inboxTab;
              if (
                metadataTab &&
                ['main', 'general', 'requests', 'spam'].includes(metadataTab)
              ) {
                return metadataTab as InboxTab;
              }
              return 'main';
            }
            return 'all';
          })(),
          status: (() => {
            const status = (convData.status || 'active').toLowerCase();
            if (status === 'resolved' || status === 'done') return 'done';
            if (status === 'pending') return 'pending';
            return 'open';
          })(),
          assignedTo: convData.assignedTo || null,
          assignedToName: convData.assignedToName || null,
          tags: convData.tags || [],
          priority: convData.priority || false,
          snoozedUntil: convData.snoozedUntil
            ? new Date(convData.snoozedUntil)
            : metadata?.snoozedUntil
              ? new Date(metadata.snoozedUntil as string)
              : null,
          archived: convData.archived || false,
          muted: convData.muted || false,
          lastStatusChange: new Date(
            convData.lastStatusChange || convData.updatedAt,
          ),
          firstResponseTime: convData.firstResponseTime || null,
          avgResponseTime: convData.avgResponseTime || null,
          pageName: convData.pageName,
          pageId: convData.pageId,
          metadata,
          lastMessageIsFromCustomer: convData.lastMessageIsFromCustomer,
          hasUnreadMessages: convData.hasUnreadMessages,
          postId: (() => {
            if (convData.postId) return convData.postId;
            if (metadata?.postId) return metadata.postId;
            return null;
          })(),
          postDetails: null,
          postDetailsUnavailable: false,
        };

        addConversationToList(formattedConversation);
        selectConversation(formattedConversation);
      } catch (error: unknown) {
        const status = getApiError(error).response?.status;
        if (status === 404 || status === 403) {
          clearConversationUrlParam();
        }
      }
    },
    [baseCompanyId, selectConversation, addConversationToList, clearConversationUrlParam, t],
  );

  const urlConversationLoadedRef = useRef(false);
  useEffect(() => {
    if (urlConversationLoadedRef.current || !baseCompanyId) return;
    const urlParams = new URLSearchParams(window.location.search);
    const conversationId =
      urlParams.get('conversation') || urlParams.get('conversationId');
    const urlCompanyId = urlParams.get('co') || undefined;
    if (conversationId) {
      urlConversationLoadedRef.current = true;
      setTimeout(() => {
        loadSpecificConversation(conversationId, urlCompanyId);
      }, 500);
    }
  }, [baseCompanyId, loadSpecificConversation]);

  return {
    clearConversationUrlParam,
    syncConversationUrlParam,
    loadSpecificConversation,
  };
}

export default useFacebookInboxUrlSync;
