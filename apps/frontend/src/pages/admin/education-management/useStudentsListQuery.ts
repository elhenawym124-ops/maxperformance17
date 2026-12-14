import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { EducationStudent } from "./types";
import type { StudentFilterState } from "./EducationStudentsFilters";

interface UseStudentsListQueryOptions {
  students: EducationStudent[];
  studentSearch: string;
  setStudentSearch: (q: string) => void;
  onStudentsQuery?: (query: any) => Promise<any>;
}

export function useStudentsListQuery({
  students,
  studentSearch,
  setStudentSearch,
  onStudentsQuery,
}: UseStudentsListQueryOptions) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [serverGrades, setServerGrades] = useState<string[]>([]);

  const filterState: StudentFilterState = useMemo(() => ({
    search: searchParams.get("q") ?? studentSearch ?? "",
    status: searchParams.get("status") ?? "all",
    grade: searchParams.get("grade") ?? "",
    subjectId: searchParams.get("subjectId") ?? "",
    packageId: searchParams.get("packageId") ?? "",
    teacherId: searchParams.get("teacherId") ?? "",
    paymentState: searchParams.get("paymentState") ?? "all",
    dateFrom: searchParams.get("dateFrom") ?? "",
    dateTo: searchParams.get("dateTo") ?? "",
    level: searchParams.get("level") ?? "",
    groupId: searchParams.get("groupId") ?? "",
    sortBy: searchParams.get("sortBy") ?? "createdAt",
    sortDir: (searchParams.get("sortDir") as "asc" | "desc") ?? "desc",
  }), [searchParams, studentSearch]);

  const currentPage = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.max(5, Math.min(100, Number(searchParams.get("pageSize") || 25)));

  const updateParams = useCallback((updates: Record<string, string | number | null | undefined>) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(updates).forEach(([key, val]) => {
        if (val === null || val === undefined || val === "" || val === "all") {
          next.delete(key);
        } else {
          next.set(key, String(val));
        }
      });
      return next;
    }, { replace: true });
  }, [setSearchParams]);

  const handleFilterChange = useCallback((updates: Partial<StudentFilterState>) => {
    const paramUpdates: Record<string, string | number | null> = { page: 1 };
    if (updates.search !== undefined) {
      paramUpdates["q"] = updates.search;
      setStudentSearch(updates.search);
    }
    if (updates.status !== undefined) paramUpdates["status"] = updates.status;
    if (updates.grade !== undefined) paramUpdates["grade"] = updates.grade;
    if (updates.subjectId !== undefined) paramUpdates["subjectId"] = updates.subjectId;
    if (updates.packageId !== undefined) paramUpdates["packageId"] = updates.packageId;
    if (updates.teacherId !== undefined) paramUpdates["teacherId"] = updates.teacherId;
    if (updates.paymentState !== undefined) paramUpdates["paymentState"] = updates.paymentState;
    if (updates.dateFrom !== undefined) paramUpdates["dateFrom"] = updates.dateFrom;
    if (updates.dateTo !== undefined) paramUpdates["dateTo"] = updates.dateTo;
    if (updates.level !== undefined) paramUpdates["level"] = updates.level;
    if (updates.groupId !== undefined) paramUpdates["groupId"] = updates.groupId;
    if (updates.sortBy !== undefined) paramUpdates["sortBy"] = updates.sortBy;
    if (updates.sortDir !== undefined) paramUpdates["sortDir"] = updates.sortDir;
    updateParams(paramUpdates);
  }, [setStudentSearch, updateParams]);

  const handleResetFilters = useCallback(() => {
    setStudentSearch("");
    setSearchParams((prev) => {
      const next = new URLSearchParams();
      const tab = prev.get("tab");
      if (tab) next.set("tab", tab);
      return next;
    }, { replace: true });
  }, [setStudentSearch, setSearchParams]);

  const handleSortHeader = useCallback((column: string) => {
    if (filterState.sortBy === column) {
      handleFilterChange({ sortDir: filterState.sortDir === "asc" ? "desc" : "asc" });
    } else {
      handleFilterChange({ sortBy: column, sortDir: "asc" });
    }
  }, [filterState.sortBy, filterState.sortDir, handleFilterChange]);

  const buildCurrentQuery = useCallback(() => {
    const query: Record<string, any> = {
      page: currentPage,
      pageSize,
      sortBy: filterState.sortBy,
      sortDir: filterState.sortDir,
    };
    if (filterState.search?.trim()) query["search"] = filterState.search.trim();
    if (filterState.status && filterState.status !== "all") query["isActive"] = filterState.status;
    if (filterState.grade && filterState.grade !== "all") query["grade"] = filterState.grade;
    if (filterState.level && filterState.level !== "all") query["level"] = filterState.level;
    if (filterState.subjectId && filterState.subjectId !== "all") query["subject"] = filterState.subjectId;
    if (filterState.packageId && filterState.packageId !== "all") query["packageId"] = filterState.packageId;
    if (filterState.teacherId && filterState.teacherId !== "all") query["teacherId"] = filterState.teacherId;
    if (filterState.groupId && filterState.groupId !== "all") query["groupId"] = filterState.groupId;
    if (filterState.paymentState && filterState.paymentState !== "all") query["paymentState"] = filterState.paymentState;
    if (filterState.dateFrom) query["dateFrom"] = filterState.dateFrom;
    if (filterState.dateTo) query["dateTo"] = filterState.dateTo;
    return query;
  }, [filterState, currentPage, pageSize]);

  const lastQueryKeyRef = useRef<string>("");

  useEffect(() => {
    if (!onStudentsQuery) return;
    const query = buildCurrentQuery();
    const queryKey = JSON.stringify(query);

    const fire = (targetQuery: Record<string, any>) => {
      Promise.resolve(onStudentsQuery(targetQuery))
        .then((res: any) => {
          if (Array.isArray(res?.grades)) {
            setServerGrades(res.grades.filter((g: any) => typeof g === "string" && g.trim()));
          }
        })
        .catch(() => {});
    };

    if (!lastQueryKeyRef.current) {
      lastQueryKeyRef.current = queryKey;
      fire(query);
      return;
    }

    const timer = setTimeout(() => {
      if (queryKey !== lastQueryKeyRef.current) {
        lastQueryKeyRef.current = queryKey;
        fire(query);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [buildCurrentQuery, onStudentsQuery]);

  const hasActiveFilters = Boolean(
    filterState.search?.trim() ||
    (filterState.status && filterState.status !== "all") ||
    filterState.grade ||
    filterState.subjectId ||
    filterState.packageId ||
    filterState.teacherId ||
    (filterState.paymentState && filterState.paymentState !== "all") ||
    filterState.dateFrom ||
    filterState.dateTo ||
    (filterState.level && filterState.level !== "all") ||
    filterState.groupId
  );

  const gradesList = useMemo(() => {
    if (serverGrades.length > 0) return serverGrades;
    const set = new Set<string>();
    students.forEach((s) => {
      if (s.grade && s.grade.trim()) set.add(s.grade.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, "ar"));
  }, [serverGrades, students]);

  return {
    filterState,
    currentPage,
    pageSize,
    updateParams,
    handleFilterChange,
    handleResetFilters,
    handleSortHeader,
    buildCurrentQuery,
    hasActiveFilters,
    gradesList,
  };
}
