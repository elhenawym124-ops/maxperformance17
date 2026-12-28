import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  type DentalWorkType,
  fetchWorkTypes,
  updateWorkType,
  deleteWorkType,
} from "../../shared";

export function useDentalWorkTypes() {
  const [rows, setRows] = useState<DentalWorkType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  // Kept in the address, so opening a type's cases and coming back keeps the period
  const [searchParams, setSearchParams] = useSearchParams();
  const dateFrom = searchParams.get("from") || "";
  const dateTo = searchParams.get("to") || "";
  const lastRequest = useRef(0);

  const setDateRange = useCallback(
    (from: string, to: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (from) next.set("from", from);
          else next.delete("from");
          if (to) next.set("to", to);
          else next.delete("to");
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );

  const load = useCallback(
    async (quiet = false) => {
      const request = ++lastRequest.current;
      setLoading(true);
      try {
        let data = await fetchWorkTypes({
          from: dateFrom || undefined,
          to: dateTo || undefined,
        });
        // A slower earlier answer must not replace the list of the chosen period
        if (request !== lastRequest.current) return;
        if (search.trim()) {
          const q = search.trim();
          data = data.filter(
            (w) =>
              w.name.includes(q) ||
              (w.category || "").includes(q) ||
              (w.materialBrand || "").includes(q)
          );
        }
        data = [...data].sort(
          (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)
        );
        setRows(data);
        setError(null);
      } catch (e) {
        if (!quiet && request === lastRequest.current) {
          setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحميل البيانات");
        }
      } finally {
        if (request === lastRequest.current) setLoading(false);
      }
    },
    [search, dateFrom, dateTo]
  );

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleActive = useCallback(
    async (w: DentalWorkType) => {
      try {
        await updateWorkType(w.id, { isActive: !w.isActive });
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء التحديث");
      }
    },
    [load]
  );

  const remove = useCallback(
    async (w: DentalWorkType, confirmMsg: string, successMsg: string) => {
      if (removingId) return;
      if (!window.confirm(`${confirmMsg} (${w.name})`)) return;
      setRemovingId(w.id);
      try {
        await deleteWorkType(w.id);
        toast.success(successMsg);
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء الحذف");
      } finally {
        setRemovingId(null);
      }
    },
    [removingId, load]
  );

  return {
    rows,
    loading,
    error,
    setError,
    searchInput,
    setSearchInput,
    dateFrom,
    dateTo,
    setDateRange,
    removingId,
    load,
    toggleActive,
    remove,
  };
}

export default useDentalWorkTypes;
