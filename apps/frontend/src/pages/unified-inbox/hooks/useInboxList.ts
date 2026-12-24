import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '@/services/apiClient';
import type { MyCompany } from '@/hooks/useMyCompanies';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import {
  EMPTY_COUNTS,
  type InboxChannel,
  type InboxCounts,
  type InboxFolder,
} from '../types/unifiedInboxViewTypes';
import {
  inCompany,
  mergeCompanies,
  nextCompany,
  readPage,
  sumCounts,
  upsertRows,
  type CompanyPage,
} from '../utils/companyInbox';
import {
  INBOX_PAGE_SIZE,
  buildInboxListParams,
  getListHasMore,
  normalizeInboxCounts,
} from '../utils/unifiedInboxParams';

/** Stands for the open company when there is only one: its requests name none. */
const OPEN = '';
const QUIET_RELOAD_MS = 4000;
/** A busy company has a new conversation every few seconds: they are brought in together. */
const QUIET_RELOAD_GAP_MS = 20_000;

interface InboxListResponse {
  success?: boolean;
  data?: UnifiedConversation[];
  pagination?: { total?: number; page?: number; limit?: number; totalPages?: number };
  counts?: unknown;
}
interface InboxCountsResponse { success?: boolean; data?: InboxCounts; }

/** The conversations and counts of the given companies as one list, read page by page. */
export const useInboxList = (
  filters: { folder: InboxFolder; channel: InboxChannel; searchQuery: string },
  selectedConversation: UnifiedConversation | null,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  /** The companies to show together; empty for someone who works in one. */
  companies: MyCompany[],
) => {
  const [rows, setConversations] = useState<UnifiedConversation[]>([]);
  const [pages, setPages] = useState<Map<string, CompanyPage>>(new Map());
  const [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [countsOf, setCountsOf] = useState<Record<string, InboxCounts>>({});
  const requestSeqRef = useRef(0);
  const countsReadyRef = useRef(new Set<string>());
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const targets = useMemo(() => (companies.length ? companies.map(({ id }) => id) : [OPEN]), [companies]);
  const nameOf = useMemo(() => new Map(companies.map(({ id, name }) => [id, name])), [companies]);
  // One company keeps the server's own order; several are merged by time.
  const conversations = useMemo(
    () => (targets.length > 1 ? mergeCompanies(rows, pages) : rows),
    [pages, rows, targets],
  );
  const counts = useMemo(
    () => sumCounts(targets.map((id) => countsOf[id] ?? EMPTY_COUNTS)),
    [countsOf, targets],
  );
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const selectedRef = useRef(selectedConversation);
  selectedRef.current = selectedConversation;

  const companyOf = useCallback(
    (id: string): string | undefined =>
      (selectedRef.current?.id === id
        ? selectedRef.current
        : rowsRef.current.find((row) => row.id === id)
      )?.companyId,
    [],
  );

  const syncSelectedRow = useCallback((fresh: UnifiedConversation[]) => {
      setSelectedConversation((previous) => {
        if (!previous) return previous;
        return fresh.find((row) => row.id === previous.id) ?? previous;
      });
    },
    [setSelectedConversation],
  );

  const refreshCounts = useCallback(
    async (companyId?: string) => {
      await Promise.all(
        (companyId ? [companyId] : targets).map(async (id) => {
          try {
            const response = await apiClient.get<InboxCountsResponse>(
              '/api/v1/unified-inbox/folders/counts',
              { ...inCompany(id), ...(id ? { _skipErrorToast: true } : {}) },
            );
            const counted = response.data?.success ? response.data.data : null;
            if (!counted) return;
            countsReadyRef.current.add(id);
            setCountsOf((previous) => ({ ...previous, [id]: normalizeInboxCounts(counted) }));
          } catch {
            // Keep the list `counts` fallback (merged in readCompany).
          }
        }),
      );
    },
    [targets],
  );

  /** One page of one company, each row naming it. */
  const readCompany = useCallback(
    async (id: string, page: number) => {
      const current = filtersRef.current;
      const params = buildInboxListParams({
        folder: current.folder,
        channel: current.channel,
        search: current.searchQuery,
        page,
        limit: INBOX_PAGE_SIZE,
      });
      const response = await apiClient.get<InboxListResponse>(
        `/api/v1/unified-inbox/conversations?${params.toString()}`,
        { ...inCompany(id), ...(id ? { _skipErrorToast: true } : {}) },
      );
      const payload = response.data;
      if (!payload?.success) return null;
      const found = payload.data ?? [];
      return {
        rows: id ? found.map((row) => ({ ...row, companyId: id, companyName: nameOf.get(id) })) : found,
        page: readPage(found, page, getListHasMore(payload.pagination, page)),
        counts: payload.counts,
      };
    },
    [nameOf],
  );

  const loadConversations = useCallback(async (): Promise<void> => {
    const sequence = ++requestSeqRef.current;
    const isCurrent = () => sequence === requestSeqRef.current;
    let started = false;
    const lost: string[] = [];
    setLoading(true);
    await Promise.all(
      targets.map(async (id) => {
        try {
          const read = await readCompany(id, 1);
          if (!isCurrent() || !read) return;
          // The first answer replaces the list, the others join it: a slow company holds nobody up.
          const isFirst = !started;
          started = true;
          setPages((previous) => new Map(isFirst ? [] : previous).set(id, read.page));
          setConversations((previous) => (isFirst ? read.rows : upsertRows(previous, read.rows)));
          syncSelectedRow(read.rows);
          if (!countsReadyRef.current.has(id) && read.counts !== undefined) {
            setCountsOf((previous) => ({ ...previous, [id]: normalizeInboxCounts(read.counts, previous[id]) }));
          }
          if (read.rows.length) setLoading(false);
        } catch (error: any) {
          if (!isCurrent()) return;
          console.error('Error loading conversations:', error);
          // Refused in a company (no inbox there, or no longer a member): nothing of theirs is missing.
          if (id && error?.response?.status !== 403) lost.push(nameOf.get(id) ?? '');
        }
      }),
    );
    if (!isCurrent()) return;
    if (!started && targets.length > 1) setConversations([]);
    setMissing(lost);
    setLoading(false);
    setLoadingMore(false);
  }, [nameOf, readCompany, syncSelectedRow, targets]);

  const loadMore = useCallback(async (): Promise<void> => {
    const id = nextCompany(pagesRef.current);
    const from = id === null ? undefined : pagesRef.current.get(id);
    if (id === null || !from) return;
    const sequence = requestSeqRef.current;
    setLoadingMore(true);
    try {
      const read = await readCompany(id, from.page + 1);
      if (sequence !== requestSeqRef.current || !read) return;
      setPages((previous) => new Map(previous).set(id, read.page));
      setConversations((previous) => {
        const known = new Set(previous.map((row) => row.id));
        return [...previous, ...read.rows.filter((row) => !known.has(row.id))];
      });
    } catch (error) {
      console.error('Error loading more conversations:', error);
    } finally {
      if (sequence === requestSeqRef.current) setLoadingMore(false);
    }
  }, [readCompany]);

  /** Brings in conversations that started since, without moving the user's place in the list. */
  const quietTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const quietIdsRef = useRef(new Set<string>());
  const quietAtRef = useRef(0);
  const reloadQuietly = useCallback(
    (companyId?: string) => {
      targets.filter((id) => !companyId || id === companyId).forEach((id) => quietIdsRef.current.add(id));
      if (quietTimerRef.current || !quietIdsRef.current.size) return;
      quietTimerRef.current = setTimeout(() => {
        quietTimerRef.current = null;
        quietAtRef.current = Date.now();
        const ids = [...quietIdsRef.current];
        quietIdsRef.current.clear();
        const sequence = requestSeqRef.current;
        ids.forEach((id) => {
          void readCompany(id, 1)
            .then((read) => {
              if (read && sequence === requestSeqRef.current) setConversations((previous) => upsertRows(previous, read.rows));
            })
            .catch(() => undefined);
          void refreshCounts(id);
        });
      }, Math.max(QUIET_RELOAD_MS, quietAtRef.current + QUIET_RELOAD_GAP_MS - Date.now()));
    },
    [readCompany, refreshCounts, targets],
  );

  useEffect(() => () => {
      if (quietTimerRef.current) clearTimeout(quietTimerRef.current);
    }, []);

  return {
    conversations, setConversations, missing, loading, loadingMore, counts,
    hasMore: nextCompany(pages) !== null, targets, companyOf,
    loadConversations, loadMore, reloadQuietly, refreshCounts,
  };
};
