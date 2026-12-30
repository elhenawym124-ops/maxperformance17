import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { apiService } from '@/services/apiService';
import { companyApi } from '@/contexts/RecordCompany';
import type { MyCompany } from '@/hooks/useMyCompanies';
import type { FilterState } from '@/components/facebook-inbox/FilterPanel/FilterPanel';
import type {
  InboxConversation,
  InboxMessage,
  InboxTab,
} from '@/types/inbox.types';
import type { TabCountsState } from '../types/facebookInboxTypes';
import useFacebookInboxUrlSync from './useFacebookInboxUrlSync';
import useFacebookInboxSearch from './useFacebookInboxSearch';

interface UseFacebookInboxDataParams {
  channel: string;
  companyId: string | null | undefined;
  openCompanyId?: string | null;
  companies?: MyCompany[];
  conversations: InboxConversation[];
  selectedConversation: InboxConversation | null;
  selectConversation: (conversation: InboxConversation | null) => void;
  messages: InboxMessage[];
  loadConversations: (
    page?: number,
    append?: boolean,
    tab?: InboxTab,
    search?: string,
    channel?: string,
    priorityOnly?: boolean,
    searchInMessages?: boolean,
  ) => void;
  addConversationToList: (conv: InboxConversation) => void;
  updateSelectedConversation: (updates: Partial<InboxConversation>) => void;
  updateConversationInList?: (id: string, updates: Partial<InboxConversation>) => void;
  apiCounts: { total?: number; unreplied?: number; priority?: number };
  user: any;
}

export function useFacebookInboxData({
  channel,
  companyId,
  openCompanyId,
  companies,
  conversations,
  selectedConversation,
  selectConversation,
  messages,
  loadConversations,
  addConversationToList,
  updateSelectedConversation,
  updateConversationInList,
  apiCounts,
  user,
}: UseFacebookInboxDataParams) {
  const shownKey = (companies || []).map((c) => c.id).join(',');
  const [activeTab, setActiveTab] = useState<InboxTab>('unreplied');
  const [filters, setFilters] = useState<FilterState>({
    unreadOnly: false,
    assignedTo: 'all',
    startDate: null,
    endDate: null,
    priorityOnly: false,
  });

  // Customer block state
  const [isBlocked, setIsBlocked] = useState(false);
  const [checkingBlockStatus, setCheckingBlockStatus] = useState(false);
  const [blocking, setBlocking] = useState(false);

  // Sub-hook 1: URL synchronization
  const { clearConversationUrlParam, syncConversationUrlParam } =
    useFacebookInboxUrlSync({
      companyId,
      openCompanyId,
      companies,
      conversations,
      selectConversation,
      addConversationToList,
    });

  // Sub-hook 2: Search & filtering
  const {
    searchQuery,
    setSearchQuery,
    debouncedSearchQuery,
    filteredConversations,
  } = useFacebookInboxSearch({
    conversations,
    selectedConversation,
    messages,
    filters,
    activeTab,
    userId: user?.id,
  });

  // Tab counts calculation
  const tabCounts: TabCountsState = useMemo(() => {
    const counts = {
      all: apiCounts.total || 0,
      unreplied: apiCounts.unreplied || 0,
      done: 0,
      main: 0,
      general: 0,
      requests: 0,
      spam: 0,
      priority: 0,
    };

    if (conversations.length > 0) {
      for (const conv of conversations) {
        if (conv.priority) {
          counts.priority++;
        }
        switch (conv.tab) {
          case 'done':
            counts.done++;
            break;
          case 'main':
            counts.main++;
            break;
          case 'general':
            counts.general++;
            break;
          case 'requests':
            counts.requests++;
            break;
          case 'spam':
            counts.spam++;
            break;
        }
      }
    }

    if (!apiCounts.total && conversations.length > 0) {
      counts.all = conversations.length;
    }

    return {
      ...counts,
      priority: apiCounts.priority || counts.priority,
    };
  }, [conversations, apiCounts]);

  const priorityCount = tabCounts.priority;

  // Debounced load conversations
  const loadConversationsTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const loadConversationsRef = useRef(loadConversations);
  const debouncedSearchQueryRef = useRef(debouncedSearchQuery);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  debouncedSearchQueryRef.current = debouncedSearchQuery;
  loadConversationsRef.current = loadConversations;

  const debouncedLoadConversations = useCallback(
    (tab: InboxTab) => {
      if (loadConversationsTimeoutRef.current) {
        clearTimeout(loadConversationsTimeoutRef.current);
      }
      loadConversationsTimeoutRef.current = setTimeout(() => {
        const search = debouncedSearchQueryRef.current?.trim();
        const isPriority = filtersRef.current.priorityOnly || tab === 'priority';
        const searchInMessages = filtersRef.current.searchInMessages;
        if (search) {
          loadConversationsRef.current(1, false, tab, search, channel, isPriority, searchInMessages);
        } else {
          loadConversationsRef.current(1, false, tab, undefined, channel, isPriority, searchInMessages);
        }
        loadConversationsTimeoutRef.current = null;
      }, 500);
    },
    [channel],
  );

  // Trigger search / reload on tab or filter change
  const isInitialMount = useRef(true);
  useEffect(() => {
    const isPriority = filters.priorityOnly || activeTab === 'priority';
    const searchInMessages = filters.searchInMessages;
    if (isInitialMount.current) {
      isInitialMount.current = false;
      const search = debouncedSearchQuery?.trim();
      loadConversationsRef.current(
        1,
        false,
        activeTab,
        search || undefined,
        channel,
        isPriority,
        searchInMessages,
      );
      return;
    }

    const search = debouncedSearchQuery?.trim();
    loadConversationsRef.current(
      1,
      false,
      activeTab,
      search || undefined,
      channel,
      isPriority,
      searchInMessages,
    );
  }, [activeTab, debouncedSearchQuery, filters.priorityOnly, filters.searchInMessages, channel, shownKey, openCompanyId]);

  // Rule 6: Close open conversation if its company is no longer shown
  useEffect(() => {
    if (
      companies &&
      companies.length > 0 &&
      selectedConversation?.companyId &&
      !companies.some((c) => c.id === selectedConversation.companyId)
    ) {
      selectConversation(null);
      clearConversationUrlParam();
    }
  }, [shownKey, companies, selectedConversation?.companyId, selectConversation, clearConversationUrlParam]);

  // Check customer block status
  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = selectedConversation?.id ?? null;

  const checkBlockStatus = useCallback(async () => {
    if (!selectedConversation?.pageId || !selectedConversation?.customerId) {
      setIsBlocked(false);
      return;
    }

    const convId = selectedConversation.id;
    const targetCo = selectedConversation.companyId;
    const api = companyApi(targetCo);

    try {
      setCheckingBlockStatus(true);
      const status = targetCo
        ? await apiService.checkCustomerBlockStatus(
            selectedConversation.customerId,
            selectedConversation.pageId,
            api,
          )
        : await apiService.checkCustomerBlockStatus(
            selectedConversation.customerId,
            selectedConversation.pageId,
          );
      if (activeConvIdRef.current === convId) {
        setIsBlocked(status.isBlocked);
      }
    } catch {
      if (activeConvIdRef.current === convId) {
        setIsBlocked(false);
      }
    } finally {
      if (activeConvIdRef.current === convId) {
        setCheckingBlockStatus(false);
      }
    }
  }, [selectedConversation?.id, selectedConversation?.companyId, selectedConversation?.pageId, selectedConversation?.customerId]);

  useEffect(() => {
    if (selectedConversation?.pageId && selectedConversation?.customerId) {
      checkBlockStatus();
    } else {
      setIsBlocked(false);
    }
  }, [
    selectedConversation?.id,
    selectedConversation?.companyId,
    selectedConversation?.pageId,
    selectedConversation?.customerId,
    checkBlockStatus,
  ]);

  // Lazy post details enrichment
  const fetchPostDetails = useCallback(
    async (conversationId: string, targetCompanyId?: string) => {
      const api = companyApi(targetCompanyId);
      const applyUpdate = (updates: Partial<InboxConversation>) => {
        if (updateConversationInList) {
          updateConversationInList(conversationId, updates);
        } else if (activeConvIdRef.current === conversationId) {
          updateSelectedConversation(updates);
        }
      };
      try {
        const response = await api.get(
          `/conversations/${conversationId}/post-details`,
          { _skipErrorToast: true },
        );
        if (activeConvIdRef.current !== conversationId) return;
        if (response.data?.success && response.data?.data) {
          applyUpdate({
            postDetails: response.data.data,
            postDetailsUnavailable: false,
          });
          return;
        }
        if (response.data?.success && response.data?.unavailable) {
          applyUpdate({
            postDetails: null,
            postDetailsUnavailable: true,
          });
        }
      } catch {
        if (activeConvIdRef.current !== conversationId) return;
        applyUpdate({
          postDetails: null,
          postDetailsUnavailable: true,
        });
      }
    },
    [updateSelectedConversation, updateConversationInList],
  );

  useEffect(() => {
    if (
      selectedConversation?.postId &&
      !selectedConversation?.postDetails &&
      !selectedConversation?.postDetailsUnavailable
    ) {
      fetchPostDetails(selectedConversation.id, selectedConversation.companyId);
    }
  }, [
    selectedConversation?.id,
    selectedConversation?.companyId,
    selectedConversation?.postId,
    selectedConversation?.postDetails,
    selectedConversation?.postDetailsUnavailable,
    fetchPostDetails,
  ]);

  return {
    activeTab,
    setActiveTab,
    searchQuery,
    setSearchQuery,
    debouncedSearchQuery,
    filters,
    setFilters,
    tabCounts,
    priorityCount,
    filteredConversations,
    debouncedLoadConversations,
    clearConversationUrlParam,
    syncConversationUrlParam,
    isBlocked,
    setIsBlocked,
    checkingBlockStatus,
    blocking,
    setBlocking,
    checkBlockStatus,
  };
}

export default useFacebookInboxData;
