import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { EducationStudent } from "./types";
import { api, fetchJson } from "./api";
import { studentsAuthHeaders } from "./studentsCsv";

interface UseStudentsBulkActionsOptions {
  students: EducationStudent[];
  isEn: boolean;
  buildCurrentQuery: () => Record<string, any>;
  onStudentsQuery?: (query: any) => Promise<any>;
}

export function useStudentsBulkActions({
  students,
  isEn,
  buildCurrentQuery,
  onStudentsQuery,
}: UseStudentsBulkActionsOptions) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [groups, setGroups] = useState<Array<{ id: string; name: string }>>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    fetchJson(api("groups"))
      .then((res: any) => {
        if (isMounted) {
          const list = Array.isArray(res) ? res : (res?.data || res?.items || []);
          setGroups(list);
        }
      })
      .catch(() => {});
    return () => {
      isMounted = false;
    };
  }, []);

  // New page / filter results invalidate selection so bulk actions never touch hidden rows.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [students]);

  const toggleSelectAll = useCallback(() => {
    setSelectedIds((prev) => {
      const allSelected = students.length > 0 && students.every((s) => prev.has(s.id));
      if (allSelected) return new Set();
      return new Set(students.map((s) => s.id));
    });
  }, [students]);

  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const bulkStatus = async (isActive: boolean) => {
    if (selectedIds.size === 0) return;
    setBulkLoading(true);
    setActionError(null);
    try {
      const res = await fetch(api("students/bulk/status"), {
        method: "POST",
        headers: studentsAuthHeaders(isEn),
        body: JSON.stringify({ ids: Array.from(selectedIds), isActive }),
      });
      if (!res.ok) {
        throw new Error(isEn ? "Failed to update students status" : "فشل تحديث حالة الطلاب");
      }
      const data = await res.json();
      if (!data?.success) {
        throw new Error(
          data?.error || data?.message || (isEn ? "Failed to update students status" : "فشل تحديث حالة الطلاب")
        );
      }
      setSelectedIds(new Set());
      toast.success(isEn ? "Status updated successfully" : "تم تحديث حالة الطلاب بنجاح");
      if (onStudentsQuery) onStudentsQuery(buildCurrentQuery());
    } catch (err: any) {
      const msg = err?.message || (isEn ? "Failed to update students status" : "فشل تحديث حالة الطلاب");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBulkLoading(false);
    }
  };

  const bulkAddToGroup = async () => {
    if (selectedIds.size === 0 || !selectedGroupId) return;
    setBulkLoading(true);
    setActionError(null);
    try {
      const res = await fetch(api("students/bulk/group"), {
        method: "POST",
        headers: studentsAuthHeaders(isEn),
        body: JSON.stringify({ ids: Array.from(selectedIds), groupId: selectedGroupId }),
      });
      if (!res.ok) {
        throw new Error(isEn ? "Failed to add students to group" : "فشل إضافة الطلاب للمجموعة");
      }
      const data = await res.json();
      if (!data?.success) {
        throw new Error(
          data?.error || data?.message || (isEn ? "Failed to add students to group" : "فشل إضافة الطلاب للمجموعة")
        );
      }
      setSelectedIds(new Set());
      setSelectedGroupId("");
      toast.success(isEn ? "Students added to group successfully" : "تم إضافة الطلاب للمجموعة بنجاح");
      if (onStudentsQuery) onStudentsQuery(buildCurrentQuery());
    } catch (err: any) {
      const msg = err?.message || (isEn ? "Failed to add students to group" : "فشل إضافة الطلاب للمجموعة");
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBulkLoading(false);
    }
  };

  return {
    selectedIds,
    selectedGroupId,
    setSelectedGroupId,
    groups,
    bulkLoading,
    actionError,
    setActionError,
    toggleSelectAll,
    toggleSelect,
    clearSelection,
    bulkStatus,
    bulkAddToGroup,
  };
}
