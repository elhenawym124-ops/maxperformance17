import { useCallback, useEffect, useRef, useState } from "react";
import { useCompanyApi } from "@/contexts/RecordCompany";

export interface VerticalContextRecord {
  id: string;
  type?: string;
  title?: string;
  code?: string;
  status?: string;
  amount?: number;
  date?: string;
  subtitle?: string;
  href?: string;
  [key: string]: unknown;
}

export interface VerticalContextData {
  vertical?: string;
  records?: VerticalContextRecord[];
  dentalCases?: VerticalContextRecord[];
  appointments?: VerticalContextRecord[];
  serviceOrders?: VerticalContextRecord[];
  tasks?: VerticalContextRecord[];
  enrollments?: VerticalContextRecord[];
  summary?: {
    countLabel?: string;
    valueLabel?: string;
    primaryCount?: number;
    secondaryValue?: number;
    demoDayCount?: number;
    totalCount?: number;
    totalValue?: number;
    items?: VerticalContextRecord[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export function useConversationVerticalContext(conversationId?: string | null) {
  const apiClient = useCompanyApi();
  const [context, setContext] = useState<VerticalContextData | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const refetch = useCallback(() => {
    setRefreshKey((prev) => prev + 1);
  }, []);

  // Catch up on registrations/payments added from another tab, the demo-day
  // screen, or the agent — the operator should not have to switch conversations.
  const lastFocusRefresh = useRef(0);
  useEffect(() => {
    if (!conversationId) return;
    const onFocus = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastFocusRefresh.current < 15000) return;
      lastFocusRefresh.current = now;
      refetch();
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [conversationId, refetch]);

  useEffect(() => {
    if (!conversationId) {
      setContext(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    apiClient
      .get<{ success?: boolean; data?: VerticalContextData } | VerticalContextData>(
        `/conversations/${conversationId}/vertical-context`,
        { _skipErrorToast: true },
      )
      .then((response) => {
        if (cancelled) return;
        const raw = response.data as
          | { success?: boolean; data?: VerticalContextData }
          | VerticalContextData
          | undefined;
        const resolved =
          raw && typeof raw === "object" && "data" in raw && raw.data
            ? raw.data
            : (raw as VerticalContextData | undefined);
        setContext(
          resolved && typeof resolved === "object"
            ? (resolved as VerticalContextData)
            : null,
        );
      })
      .catch(() => {
        if (!cancelled) {
          setContext(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [conversationId, refreshKey, apiClient]);

  return { context, loading, refetch };
}

export default useConversationVerticalContext;
