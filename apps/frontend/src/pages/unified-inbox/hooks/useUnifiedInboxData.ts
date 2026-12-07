import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '@/services/apiClient';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import type {
  InboxChannel,
  InboxCounts,
  InboxFolder,
} from '../types/unifiedInboxViewTypes';
import { EMPTY_COUNTS } from '../types/unifiedInboxViewTypes';
import {
  INBOX_PAGE_SIZE,
  buildInboxListParams,
  getListHasMore,
  normalizeInboxCounts,
} from '../utils/unifiedInboxParams';

interface InboxListResponse {
  success?: boolean;
  data?: UnifiedConversation[];
  pagination?: { total?: number; page?: number; limit?: number; totalPages?: number };
  counts?: unknown;
}
interface InboxCountsResponse { success?: boolean; data?: InboxCounts; }
interface InboxConversationResponse { success?: boolean; data?: UnifiedConversation; }

export const useUnifiedInboxData = (
  _selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
) => {
  const [conversations, setConversations] = useState<UnifiedConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [counts, setCounts] = useState<InboxCounts>(EMPTY_COUNTS);
  const [folder, setFolder] = useState<InboxFolder>('all');
  const [channel, setChannel] = useState<InboxChannel>('all');
  const [localSearchQuery, setLocalSearchQuery] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selectedConvIds, setSelectedConvIds] = useState<Set<string>>(new Set());
  const pageRef = useRef(1);
  const requestSeqRef = useRef(0);
  const countsReadyRef = useRef(false);
  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const filtersRef = useRef({ folder, channel, searchQuery });
  filtersRef.current = { folder, channel, searchQuery };

  const syncSelectedRow = useCallback((rows: UnifiedConversation[]) => {
      setSelectedConversation((previous) => {
        if (!previous) return previous;
        return rows.find((row) => row.id === previous.id) ?? previous;
      });
    },
    [setSelectedConversation],
  );

  const refreshCounts = useCallback(async () => {
    try {
      const response = await apiClient.get<InboxCountsResponse>(
        '/api/v1/unified-inbox/folders/counts',
      );
      if (response.data?.success && response.data.data) {
        setCounts(normalizeInboxCounts(response.data.data));
        countsReadyRef.current = true;
      }
    } catch {
      // Keep the list `counts` fallback (merged in loadConversations).
    }
  }, []);

  const loadConversations = useCallback(
    async (pageNumber = 1, append = false): Promise<void> => {
      const sequence = ++requestSeqRef.current;
      if (append) setLoadingMore(true); else setLoading(true);
      try {
        const current = filtersRef.current;
        const params = buildInboxListParams({
          folder: current.folder,
          channel: current.channel,
          search: current.searchQuery,
          page: pageNumber,
          limit: INBOX_PAGE_SIZE,
        });
        const response = await apiClient.get<InboxListResponse>(
          `/api/v1/unified-inbox/conversations?${params.toString()}`,
        );
        if (sequence !== requestSeqRef.current) return;
        const payload = response.data;
        if (!payload?.success) return;
        const rows = payload.data ?? [];
        setHasMore(getListHasMore(payload.pagination, pageNumber));
        pageRef.current = pageNumber;
        if (!countsReadyRef.current && payload.counts !== undefined) {
          setCounts((previous) => normalizeInboxCounts(payload.counts, previous));
        }
        if (append) {
          setConversations((previous) => {
            const existing = new Set(previous.map((row) => row.id));
            return [...previous, ...rows.filter((row) => !existing.has(row.id))];
          });
        } else {
          setConversations(rows);
          syncSelectedRow(rows);
        }
      } catch (error) {
        if (sequence === requestSeqRef.current) {
          console.error('Error loading conversations:', error);
        }
      } finally {
        if (sequence === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [syncSelectedRow],
  );

  useEffect(() => {
    void loadConversations(1, false);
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
    void loadConversations(1, false);
    void refreshCounts();
  }, [loadConversations, refreshCounts]);

  const handleConversationListScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      const element = event.currentTarget;
      if (loading || loadingMore || !hasMore) return;
      const remaining = element.scrollHeight - element.scrollTop - element.clientHeight;
      if (remaining < 150) void loadConversations(pageRef.current + 1, true);
    },
    [hasMore, loadConversations, loading, loadingMore],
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
    async (conversationId: string): Promise<void> => {
      patchConversation(conversationId, { unreadCount: 0 });
      try {
        await apiClient.post(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(conversationId)}/read`,
        );
      } catch (error) {
        console.error('Error marking conversation as read:', error);
      }
      await refreshCounts();
    },
    [patchConversation, refreshCounts],
  );

  const markAllRead = useCallback(async (): Promise<void> => {
    try {
      await apiClient.post('/api/v1/unified-inbox/conversations/read-all', {
        platform: channel,
      });
    } catch (error) {
      console.error('Error marking all conversations as read:', error);
    }
    setConversations((previous) =>
      previous.map((row) =>
        row.unreadCount > 0 ? { ...row, unreadCount: 0 } : row,
      ),
    );
    setSelectedConversation((previous) =>
      previous ? { ...previous, unreadCount: 0 } : previous,
    );
    await loadConversations(1, false);
    await refreshCounts();
  }, [channel, loadConversations, refreshCounts, setSelectedConversation]);

  const handleToggleConvStar = useCallback(
    async (convId: string, currentlyPinned: boolean): Promise<void> => {
      const nextPinned = !currentlyPinned;
      patchConversation(convId, { isPinned: nextPinned });
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(convId)}`,
          { isPinned: nextPinned },
        );
        await refreshCounts();
      } catch (error) {
        console.error('Error toggling conversation pin:', error);
        patchConversation(convId, { isPinned: currentlyPinned });
      }
    },
    [patchConversation, refreshCounts],
  );

  const handleBulkUpdate = useCallback(
    async (payload: { status?: 'resolved' | 'pending' | 'active'; markRead?: boolean }): Promise<void> => {
      const ids = Array.from(selectedConvIds);
      if (ids.length === 0) return;
      await Promise.allSettled(
        ids.map(async (id) => {
          const encodedId = encodeURIComponent(id);
          if (payload.status) {
            await apiClient.put(
              `/api/v1/unified-inbox/conversations/${encodedId}`,
              { status: payload.status },
            );
          }
          if (payload.markRead) {
            await apiClient.post(
              `/api/v1/unified-inbox/conversations/${encodedId}/read`,
            );
          }
        }),
      );
      await loadConversations(1, false);
      await refreshCounts();
      clearSelection();
    },
    [clearSelection, loadConversations, refreshCounts, selectedConvIds],
  );

  const loadConversationById = useCallback(async (id: string): Promise<UnifiedConversation | null> => {
      try {
        const response = await apiClient.get<InboxConversationResponse>(
          `/api/v1/unified-inbox/conversations/${encodeURIComponent(id)}`,
        );
        return response.data?.success && response.data.data
          ? response.data.data
          : null;
      } catch (error) {
        console.error('Error loading conversation:', error);
        return null;
      }
    },
    [],
  );

  const selectConversationById = useCallback(
    async (id: string): Promise<void> => {
      const conversation = await loadConversationById(id);
      if (!conversation) return;
      setSelectedConversation(conversation);
      setConversations((previous) =>
        previous.some((row) => row.id === conversation.id)
          ? previous
          : [conversation, ...previous],
      );
    },
    [loadConversationById, setSelectedConversation],
  );

  return {
    conversations, setConversations, loading, loadingMore, hasMore, counts,
    refreshCounts, folder, setFolder, channel, setChannel, localSearchQuery,
    handleSearchChange, selectMode, setSelectMode, selectedConvIds,
    toggleSelectConv, clearSelection, handleConversationListScroll,
    handleRefresh, handleToggleConvStar, handleBulkUpdate, markRead, markAllRead,
    loadConversationById, selectConversationById,
  };
};
