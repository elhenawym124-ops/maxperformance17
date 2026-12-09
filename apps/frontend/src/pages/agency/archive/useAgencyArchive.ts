import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { ArchiveFilter, ArchiveItem, ARCHIVE_FILTERS, ArchiveResponse } from "./types";

/**
 * شاشة الأرشيف: كل حذف في الوكالة بيتحوّل لأرشفة، ومن هنا استرجاع أو حذف نهائي.
 * السجل بيتحذف نهائيًا تلقائيًا بعد 30 يوم.
 */
export const useAgencyArchive = () => {
  const [items, setItems] = useState<ArchiveItem[]>([]);
  const [retentionDays, setRetentionDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ArchiveFilter>("all");

  const fetchArchive = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiClient.get<{ success: boolean; data: ArchiveResponse }>("/agency/archive", {
        _skipErrorToast: true,
      } as any);
      if (res.data?.success) {
        setItems(Array.isArray(res.data.data?.items) ? res.data.data.items : []);
        setRetentionDays(Number(res.data.data?.retentionDays) || 30);
      }
    } catch (err: unknown) {
      const axiosErr = err as { response?: { data?: { message?: string } } };
      setError(axiosErr.response?.data?.message || "تعذر تحميل الأرشيف");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchArchive();
  }, [fetchArchive]);

  const restore = useCallback(
    async (item: ArchiveItem) => {
      setBusyId(item.id);
      try {
        const res = await apiClient.post<{ success: boolean; message?: string }>(
          `/agency/archive/${encodeURIComponent(item.id)}/restore`,
        );
        if (res.data?.success) {
          toast.success(res.data.message || "تم الاسترجاع");
          setItems((current) => current.filter((entry) => entry.id !== item.id));
        }
      } catch (err: unknown) {
        const axiosErr = err as { response?: { data?: { message?: string } } };
        toast.error(axiosErr.response?.data?.message || "تعذر الاسترجاع");
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  const purge = useCallback(
    async (item: ArchiveItem) => {
      setBusyId(item.id);
      try {
        const res = await apiClient.delete<{ success: boolean; message?: string }>(
          `/agency/archive/${encodeURIComponent(item.id)}`,
        );
        if (res.data?.success) {
          toast.success(res.data.message || "تم الحذف النهائي");
          setItems((current) => current.filter((entry) => entry.id !== item.id));
        }
      } catch (err: unknown) {
        const axiosErr = err as { response?: { data?: { message?: string } } };
        toast.error(axiosErr.response?.data?.message || "تعذر الحذف النهائي");
      } finally {
        setBusyId(null);
      }
    },
    [],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: items.length };
    for (const spec of ARCHIVE_FILTERS) {
      if (spec.key === "all") continue;
      map[spec.key] = items.filter((item) => spec.types.includes(item.type)).length;
    }
    return map;
  }, [items]);

  const visibleItems = useMemo(() => {
    const spec = ARCHIVE_FILTERS.find((entry) => entry.key === filter);
    if (!spec || spec.key === "all") return items;
    return items.filter((item) => spec.types.includes(item.type));
  }, [items, filter]);

  return {
    items,
    visibleItems,
    counts,
    filter,
    setFilter,
    retentionDays,
    loading,
    error,
    busyId,
    fetchArchive,
    restore,
    purge,
  };
};

export type AgencyArchiveController = ReturnType<typeof useAgencyArchive>;
