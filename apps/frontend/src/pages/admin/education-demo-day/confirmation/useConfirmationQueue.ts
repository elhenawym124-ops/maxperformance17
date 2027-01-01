import { useCallback, useEffect, useRef, useState } from "react";
import useSocket from "../../../../hooks/useSocket";
import { fetchConfirmationQueue, fetchConfirmationWorkload } from "./api";
import { errorMessage } from "./format";
import { filtersKey } from "./filters";
import type { QueueFilters, QueueResponse, WorkloadResponse } from "./types";

export const CONFIRMATION_SOCKET_EVENTS = [
  "education:demo-lead-call-logged",
  "education:demo-lead-confirmed",
  "education:demo-lead-cancelled",
  "education:demo-lead-sla-breach",
  "education:demo-lead-assigned",
  "education:demo-leads-bulk-assigned",
  "education:demo-lead-unassigned",
] as const;

const REFRESH_DEBOUNCE_MS = 800;
const AUTO_REFRESH_MS = 60_000;

export interface UseConfirmationQueueResult {
  data: QueueResponse | null;
  workload: WorkloadResponse | null;
  loading: boolean;
  refreshing: boolean;
  /** The list on screen still belongs to the previous filters or page. */
  stale: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  refreshWorkload: () => Promise<void>;
  scheduleRefresh: () => void;
}

export function useConfirmationQueue(filters: QueueFilters): UseConfirmationQueueResult {
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const key = filtersKey(filters);

  const [data, setData] = useState<QueueResponse | null>(null);
  const [loadedKey, setLoadedKey] = useState(key);
  const [workload, setWorkload] = useState<WorkloadResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dataRef = useRef<QueueResponse | null>(null);
  const hasDataRef = useRef(false);
  const queueSeqRef = useRef(0);
  const workloadSeqRef = useRef(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { socket } = useSocket();

  const loadWorkload = useCallback(async () => {
    const seq = workloadSeqRef.current + 1;
    workloadSeqRef.current = seq;
    try {
      const result = await fetchConfirmationWorkload();
      if (seq !== workloadSeqRef.current) return;
      setWorkload(result);
    } catch {
      // Workload is supporting data: keep the last good strip instead of clearing it.
    }
  }, []);

  const loadQueue = useCallback(async () => {
    const seq = queueSeqRef.current + 1;
    queueSeqRef.current = seq;
    setRefreshing(true);
    if (!hasDataRef.current) setLoading(true);
    const requested = filtersRef.current;
    try {
      const result = await fetchConfirmationQueue(requested);
      if (seq !== queueSeqRef.current) return;
      dataRef.current = result;
      hasDataRef.current = true;
      setData(result);
      setLoadedKey(filtersKey(requested));
      setError(null);
      if (result.isSupervisor) {
        void loadWorkload();
      } else {
        workloadSeqRef.current += 1;
        setWorkload(null);
      }
    } catch (err) {
      if (seq !== queueSeqRef.current) return;
      setError(errorMessage(err, "فشل جلب طابور التأكيد"));
    } finally {
      if (seq === queueSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [loadWorkload]);

  const refreshWorkload = useCallback(async () => {
    if (dataRef.current?.isSupervisor !== true) return;
    await loadWorkload();
  }, [loadWorkload]);

  const loadRef = useRef(loadQueue);
  loadRef.current = loadQueue;

  const scheduleRefresh = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      void loadRef.current();
    }, REFRESH_DEBOUNCE_MS);
  }, []);

  // New filters or a manual refresh: an older answer arriving later is ignored.
  useEffect(() => {
    void loadRef.current();
  }, [key]);

  useEffect(() => {
    if (!socket) return;
    const onLiveEvent = () => scheduleRefresh();
    for (const event of CONFIRMATION_SOCKET_EVENTS) {
      socket.on(event, onLiveEvent);
    }
    return () => {
      for (const event of CONFIRMATION_SOCKET_EVENTS) {
        socket.off(event, onLiveEvent);
      }
    };
  }, [socket, scheduleRefresh]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        void loadRef.current();
      }
    }, AUTO_REFRESH_MS);
    const onVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void loadRef.current();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      clearInterval(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  return {
    data,
    workload,
    loading,
    refreshing,
    stale: data !== null && loadedKey !== key && !error,
    error,
    refresh: loadQueue,
    refreshWorkload,
    scheduleRefresh,
  };
}
