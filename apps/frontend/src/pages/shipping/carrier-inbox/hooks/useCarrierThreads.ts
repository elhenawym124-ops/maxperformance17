import { useCallback, useEffect, useRef, useState } from 'react';
import { carrierInboxApi } from '../api';
import type { CarrierThread, InboxFilters, ProviderSummary } from '../types';

const INITIAL_FILTERS: InboxFilters = {
  status: 'all',
  search: '',
  unreadOnly: false,
  providerKey: 'all',
};

function dedupeThreads(existing: CarrierThread[], incoming: CarrierThread[]): CarrierThread[] {
  const seen = new Set(existing.map((thread) => thread.id));
  return [...existing, ...incoming.filter((thread) => !seen.has(thread.id))];
}

export function useCarrierThreads(limit = 25) {
  const [filters, setFilters] = useState<InboxFilters>(INITIAL_FILTERS);
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [threads, setThreads] = useState<CarrierThread[]>([]);
  const [total, setTotal] = useState(0);
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filtersRef = useRef(filters);
  const searchRef = useRef('');
  const cursorRef = useRef<string | null>(null);
  const requestRef = useRef(0);

  filtersRef.current = filters;
  searchRef.current = debouncedSearch;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(filters.search.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  const fetchPage = useCallback(
    async (mode: 'reset' | 'more', silent = false) => {
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;

      if (mode === 'more') setLoadingMore(true);
      else if (!silent) setLoading(true);
      setError(null);

      try {
        const active = filtersRef.current;
        const response = await carrierInboxApi.listThreads({
          status: active.status,
          providerKey: active.providerKey,
          unreadOnly: active.unreadOnly,
          search: searchRef.current,
          limit,
          cursor: mode === 'more' ? cursorRef.current : null,
        });

        if (requestRef.current !== requestId) return;

        setThreads((previous) =>
          mode === 'reset' ? response.threads : dedupeThreads(previous, response.threads),
        );
        setTotal(response.total ?? response.threads.length);
        setProviders(response.providers || []);
        setHasMore(Boolean(response.hasMore));
        cursorRef.current = response.nextCursor || null;
      } catch (fetchError) {
        if (requestRef.current !== requestId) return;
        setError(fetchError instanceof Error ? fetchError.message : 'فشل تحميل المحادثات');
        if (mode === 'reset') setThreads([]);
      } finally {
        if (requestRef.current === requestId) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [limit],
  );

  useEffect(() => {
    void fetchPage('reset');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.status, filters.providerKey, filters.unreadOnly, debouncedSearch]);

  const patchFilter = useCallback((patch: Partial<InboxFilters>) => {
    setFilters((previous) => ({ ...previous, ...patch }));
  }, []);

  const resetFilters = useCallback(() => setFilters(INITIAL_FILTERS), []);

  const reload = useCallback(() => fetchPage('reset'), [fetchPage]);
  const refresh = useCallback(() => fetchPage('reset', true), [fetchPage]);
  const loadMore = useCallback(() => fetchPage('more'), [fetchPage]);

  /** Reflect a read/resolve/close that already happened elsewhere in the UI. */
  const applyThreadUpdate = useCallback((threadId: string, patch: Partial<CarrierThread>) => {
    setThreads((previous) =>
      previous.map((thread) => (thread.id === threadId ? { ...thread, ...patch } : thread)),
    );
  }, []);

  const markThreadRead = useCallback((threadId: string) => {
    setThreads((previous) =>
      previous.map((thread) =>
        thread.id === threadId ? { ...thread, unreadCount: 0 } : thread,
      ),
    );
  }, []);

  return {
    filters,
    setFilters: patchFilter,
    resetFilters,
    threads,
    total,
    providers,
    hasMore,
    loading,
    loadingMore,
    error,
    reload,
    refresh,
    loadMore,
    applyThreadUpdate,
    markThreadRead,
  };
}
