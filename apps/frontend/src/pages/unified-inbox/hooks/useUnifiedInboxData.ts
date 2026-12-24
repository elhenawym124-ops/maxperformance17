import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/services/apiClient';
import type { MyCompany } from '@/hooks/useMyCompanies';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import type { InboxChannel, InboxFolder } from '../types/unifiedInboxViewTypes';
import { inCompany } from '../utils/companyInbox';
import { useInboxList } from './useInboxList';

interface InboxConversationResponse { success?: boolean; data?: UnifiedConversation; }

export const useUnifiedInboxData = (
  selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  /** The companies to show together; empty for someone who works in one. */
  companies: MyCompany[],
) => {
  const [folder, setFolder] = useState<InboxFolder>('all');
  const [channel, setChannel] = useState<InboxChannel>('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<Set<string>>(new Set());
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const {
    conversations, setConversations, missing, loading, loadingMore, counts, hasMore,
    targets, companyOf, loadConversations, loadMore, reloadQuietly, refreshCounts,
  } = useInboxList({ folder, channel, searchQuery }, selectedConversation, setSelectedConversation, companies);

  useEffect(() => {
    void loadConversations();
  }, [folder, channel, searchQuery, loadConversations]);

  useEffect(() => {
    void refreshCounts();
  }, [refreshCounts]);

  useEffect(() => () => {
      if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    }, []);

  const handleSearchChange = useCallback((value: string) => {
    setLocalSearchQuery(value);
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => setSearchQuery(value), 350);
  }, []);

  const handleRefresh = useCallback(() => {
    void loadConversations();
    void refreshCounts();
  }, [loadConversations, refreshCounts]);

  const handleConversationListScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const element = event.currentTarget;
      if (loading || loadingMore || !hasMore) return;
      const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
      if (remaining < 150) void loadMore();
    },
    [hasMore, loadMore, loading, loadingMore],
  );

  const toggleSelectConv = useCallback((id: string) => {
    setSelectedConvIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedConvIds(new Set());
    setSelectMode(false);
  }, []);

  const patchConversation = useCallback(
    (id: string, patch: Partial<UnifiedConversation>) => {
      setConversations((previous) =>
        previous.map((row) => (row.id === id ? { ...row, ...patch } : row)),
      );
      setSelectedConversation((previous) =>
        previous && previous.id === id ? { ...previous, ...patch } : previous,
      );
    },
    [setSelectedConversation],
  );

  const markRead = useCallback(
    async ({ id: conversationId, companyId }: UnifiedConversation): Promise<void> => {
      patchConversation(conversationId, { unreadCount: 0 });
      try {
        await apiClient.post(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(conversationId)}/read`,
          undefined,
          inCompany(companyId),
        );
      } catch (error) {
        console.error('Error marking conversation as read:', error);
      }
      await refreshCounts(companyId);
    },
    [patchConversation, refreshCounts],
  );

  const markAllRead = useCallback(async (): Promise<void> => {
    await Promise.all(
      targets.map((id) =>
        apiClient
          .post('/api/v1/unified-inbox/conversations/read-all', { platform: channel }, inCompany(id))
          .catch((error) => console.error('Error marking all conversations as read:', error)),
      ),
    );
    setConversations((previous) =>
      previous.map((row) =>
        row.unreadCount > 0 ? { ...row, unreadCount: 0 } : row,
      ),
    );
    setSelectedConversation((previous) =>
      previous ? { ...previous, unreadCount: 0 } : previous,
    );
    await loadConversations();
    await refreshCounts();
  }, [channel, loadConversations, refreshCounts, setSelectedConversation, targets]);

  const handleToggleConvStar = useCallback(
    async (convId: string, currentlyPinned: boolean): Promise<void> => {
      const nextPinned = !currentlyPinned;
      patchConversation(convId, { isPinned: nextPinned });
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(convId)}`,
          { isPinned: nextPinned },
          inCompany(companyOf(convId)),
        );
        await refreshCounts(companyOf(convId));
      } catch (error) {
        console.error('Error toggling conversation pin:', error);
        patchConversation(convId, { isPinned: currentlyPinned });
      }
    },
    [companyOf, patchConversation, refreshCounts],
  );

  const handleBulkUpdate = useCallback(
    async (payload: { status?: 'resolved' | 'pending' | 'active'; markRead?: boolean }): Promise<void> => {
      const ids = Array.from(selectedConvIds);
      if (ids.length === 0) return;
      await Promise.allSettled(
        ids.map(async (id) => {
          const encodedId = encodeURIComponent(id);
          const company = inCompany(companyOf(id));
          if (payload.status) {
            await apiClient.put(
              `/api/v1/unified-inbox/conversations/${encodedId}`,
              { status: payload.status },
              company,
            );
          }
          if (payload.markRead) {
            await apiClient.post(
              `/api/v1/unified-inbox/conversations/${encodedId}/read`,
              undefined,
              company,
            );
          }
        }),
      );
      await loadConversations();
      await refreshCounts();
      clearSelection();
    },
    [clearSelection, companyOf, loadConversations, refreshCounts, selectedConvIds],
  );

  const loadConversationById = useCallback(async (id: string, company?: MyCompany): Promise<UnifiedConversation | null> => {
      try {
        const response = await apiClient.get<InboxConversationResponse>(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(id)}`,
          inCompany(company?.id),
        );
        if (!response.data?.success || !response.data.data) return null;
        return company
          ? { ...response.data.data, companyId: company.id, companyName: company.name }
          : response.data.data;
      } catch (error) {
        console.error('Error loading conversation:', error);
        return null;
      }
    },
    [],
  );

  return {
    conversations, setConversations, missing, reloadQuietly, loading, loadingMore, hasMore, counts,
    refreshCounts, folder, setFolder, channel, setChannel, localSearchQuery,
    handleSearchChange, selectMode, setSelectMode, selectedConvIds,
    toggleSelectConv, clearSelection, handleConversationListScroll,
    handleRefresh, handleToggleConvStar, handleBulkUpdate, markRead, markAllRead,
    loadConversationById,
  };
};
