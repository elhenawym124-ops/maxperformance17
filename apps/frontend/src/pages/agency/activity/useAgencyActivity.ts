import React from "react";
import { apiClient } from "../../../services/apiClient";
import {
  AgencyActivityActionOption,
  AgencyActivityItem,
  AgencyActivityStats,
  DatePreset,
  presetRange,
} from "./types";

interface UseAgencyActivityArgs {
  clientId?: string | null;
  action?: string;
  preset?: DatePreset;
  limit?: number;
}

const EMPTY_STATS: AgencyActivityStats = { total: 0, today: 0, week: 0, clients: 0 };

/** قراءة سجل نشاط الوكالة (مجمّع أو لعميل واحد) مع تحميل صفحات إضافية. */
export function useAgencyActivity({
  clientId,
  action = "ALL",
  preset = "ALL",
  limit = 40,
}: UseAgencyActivityArgs = {}) {
  const [items, setItems] = React.useState<AgencyActivityItem[]>([]);
  const [stats, setStats] = React.useState<AgencyActivityStats>(EMPTY_STATS);
  const [actions, setActions] = React.useState<AgencyActivityActionOption[]>([]);
  const [total, setTotal] = React.useState(0);
  const [hasMore, setHasMore] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [loadingMore, setLoadingMore] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const requestId = React.useRef(0);

  const fetchPage = React.useCallback(
    async (offset: number, append: boolean) => {
      const current = ++requestId.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);

      try {
        const range = presetRange(preset);
        const params = new URLSearchParams();
        if (clientId) params.set("clientId", clientId);
        if (action && action !== "ALL") params.set("action", action);
        if (range.from) params.set("from", range.from);
        if (range.to) params.set("to", range.to);
        params.set("limit", String(limit));
        params.set("offset", String(offset));

        const res = await apiClient.get<any>(`/agency/activity?${params.toString()}`, {
          _skipErrorToast: true,
        } as any);

        if (current !== requestId.current) return;
        const payload = res?.data;
        if (!payload?.success) throw new Error(payload?.message || "تعذر تحميل السجل");

        const page: AgencyActivityItem[] = Array.isArray(payload.data) ? payload.data : [];
        setItems((prev) => {
          if (!append) return page;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...page.filter((item) => !seen.has(item.id))];
        });
        setStats(payload.stats || EMPTY_STATS);
        setActions(Array.isArray(payload.actions) ? payload.actions : []);
        setTotal(Number(payload.total) || 0);
        setHasMore(Boolean(payload.hasMore));
      } catch (err: any) {
        if (current !== requestId.current) return;
        setError(err?.response?.data?.message || err?.message || "تعذر تحميل السجل");
        if (!append) {
          setItems([]);
          setStats(EMPTY_STATS);
          setTotal(0);
          setHasMore(false);
        }
      } finally {
        if (current === requestId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [clientId, action, preset, limit],
  );

  React.useEffect(() => {
    void fetchPage(0, false);
  }, [fetchPage]);

  const loadMore = React.useCallback(() => {
    if (loading || loadingMore || !hasMore) return;
    void fetchPage(items.length, true);
  }, [fetchPage, hasMore, items.length, loading, loadingMore]);

  const refresh = React.useCallback(() => {
    void fetchPage(0, false);
  }, [fetchPage]);

  return {
    items,
    stats,
    actions,
    total,
    hasMore,
    loading,
    loadingMore,
    error,
    loadMore,
    refresh,
  };
}

export default useAgencyActivity;
