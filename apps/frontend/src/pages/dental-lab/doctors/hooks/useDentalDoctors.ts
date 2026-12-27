import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import {
  type DentalLabDoctor,
  fetchDoctorsFull,
  updateDoctor,
  deleteDoctor,
  restoreDoctor,
  permanentDeleteDoctor,
} from "../../shared";
import type { DoctorsViewMode, DoctorSummary } from "../types/doctorsTypes";

export function useDentalDoctors() {
  const [rows, setRows] = useState<DentalLabDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<DoctorsViewMode>("ACTIVE");
  const [activeCount, setActiveCount] = useState(0);
  const [archivedCount, setArchivedCount] = useState(0);
  const [summary, setSummary] = useState<DoctorSummary | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // Kept in the address, so opening a doctor and coming back keeps the period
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
        const res = await fetchDoctorsFull({
          search: search.trim() || undefined,
          archived: viewMode === "ARCHIVED",
          from: dateFrom || undefined,
          to: dateTo || undefined,
        });
        // A slower earlier answer must not replace the figures of the chosen period
        if (request !== lastRequest.current) return;
        setRows(res.items);
        setActiveCount(res.activeCount);
        setArchivedCount(res.archivedCount);
        if (res.summary) setSummary(res.summary);
        setError(null);
      } catch (e) {
        if (!quiet && request === lastRequest.current) {
          setError(e instanceof Error ? e.message : "حدث خطأ أثناء تحميل البيانات");
        }
      } finally {
        if (request === lastRequest.current) setLoading(false);
      }
    },
    [search, viewMode, dateFrom, dateTo]
  );

  useEffect(() => {
    const timer = setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleActive = useCallback(
    async (d: DentalLabDoctor) => {
      try {
        await updateDoctor(d.id, { isActive: !d.isActive });
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء التحديث");
      }
    },
    [load]
  );

  const remove = useCallback(
    async (d: DentalLabDoctor, confirmMsg: string, successMsg: string) => {
      if (removingId) return;
      if (!window.confirm(`${confirmMsg} (${d.name})`)) return;
      setRemovingId(d.id);
      try {
        const res = await deleteDoctor(d.id);
        toast.success(res.message || successMsg);
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء الحذف");
      } finally {
        setRemovingId(null);
      }
    },
    [removingId, load]
  );

  const handleRestore = useCallback(
    async (d: DentalLabDoctor) => {
      if (removingId) return;
      setRemovingId(d.id);
      try {
        await restoreDoctor(d.id);
        toast.success("تمت استعادة الطبيب إلى القائمة النشطة بنجاح");
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء الاستعادة");
      } finally {
        setRemovingId(null);
      }
    },
    [removingId, load]
  );

  const handlePermanentDelete = useCallback(
    async (d: DentalLabDoctor) => {
      if (removingId) return;
      if (
        !window.confirm(
          `تحذير: هل أنت متأكد من الحذف النهائي للطبيب (${d.name}) من قاعدة البيانات بالكامل؟`
        )
      ) {
        return;
      }
      setRemovingId(d.id);
      try {
        await permanentDeleteDoctor(d.id);
        toast.success("تم حذف الطبيب نهائياً من قاعدة البيانات");
        await load(true);
      } catch (e) {
        setError(e instanceof Error ? e.message : "حدث خطأ أثناء الحذف النهائي");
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
    viewMode,
    setViewMode,
    dateFrom,
    dateTo,
    setDateRange,
    activeCount,
    archivedCount,
    summary,
    removingId,
    load,
    toggleActive,
    remove,
    handleRestore,
    handlePermanentDelete,
  };
}

export default useDentalDoctors;
