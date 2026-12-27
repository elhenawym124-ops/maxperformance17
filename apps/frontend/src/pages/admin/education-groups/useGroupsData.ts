import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { api, getAuthHeaders } from "../education-management/api";
import type { BranchWithClassrooms, CollectionBoardSummary, EducationGroup } from "./types";

export function useGroupsData(isEn: boolean, propEnableSubjects?: boolean) {
  const [internalEnableSubjects, setInternalEnableSubjects] = useState<boolean>(true);
  const enableSubjects = propEnableSubjects !== undefined ? propEnableSubjects : internalEnableSubjects;

  useEffect(() => {
    if (propEnableSubjects === undefined) {
      fetch(api("settings"), { headers: getAuthHeaders() })
        .then((r) => r.json())
        .then((res) => {
          if (res?.data?.enableSubjects !== undefined) {
            setInternalEnableSubjects(Boolean(res.data.enableSubjects));
          }
        })
        .catch(() => {});
    }

    const onSettingsUpdate = (e: any) => {
      if (e.detail?.enableSubjects !== undefined) {
        setInternalEnableSubjects(Boolean(e.detail.enableSubjects));
      }
    };
    window.addEventListener("education-settings-updated", onSettingsUpdate);
    return () => window.removeEventListener("education-settings-updated", onSettingsUpdate);
  }, [propEnableSubjects]);

  const [groups, setGroups] = useState<EducationGroup[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([]);
  const [teachers, setTeachers] = useState<{ id: string; name: string }[]>([]);
  const [branches, setBranches] = useState<BranchWithClassrooms[]>([]);
  const [allStudents, setAllStudents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedSubject, setSelectedSubject] = useState("");
  const [selectedTeacher, setSelectedTeacher] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");

  // لوحة التحصيل الشهري لكل المجموعات
  const [showCollectionBoard, setShowCollectionBoard] = useState(false);
  const [collectionBoard, setCollectionBoard] = useState<CollectionBoardSummary | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);

  useEffect(() => {
    if (!showCollectionBoard) return;
    let cancelled = false;
    (async () => {
      try {
        setBoardLoading(true);
        const res = await fetch(api("groups/collection-board"), { headers: getAuthHeaders() });
        const data = await res.json();
        if (!cancelled && data.success) setCollectionBoard(data.data);
      } catch {
        /* لوحة تحسينية - تتجاهل الفشل بدون تعطيل الصفحة */
      } finally {
        if (!cancelled) setBoardLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [showCollectionBoard, groups.length]);

  const fetchData = async () => {
    try {
      setLoading(true);
      const [grpRes, subjRes, teachRes, stuRes, brRes] = await Promise.allSettled([
        fetch(api("groups"), { headers: getAuthHeaders() }).then((r) => r.json()),
        fetch(api("subjects"), { headers: getAuthHeaders() }).then((r) => r.json()),
        fetch(api("teachers"), { headers: getAuthHeaders() }).then((r) => r.json()),
        fetch(api("students"), { headers: getAuthHeaders() }).then((r) => r.json()),
        fetch(api("branches"), { headers: getAuthHeaders() }).then((r) => r.json()).catch(() => ({ data: [] })),
      ]);

      if (grpRes.status === "fulfilled" && grpRes.value?.success) {
        setGroups(grpRes.value.data || []);
      }
      if (subjRes.status === "fulfilled" && subjRes.value?.success) {
        setSubjects(subjRes.value.data || []);
      }
      if (teachRes.status === "fulfilled" && teachRes.value?.success) {
        setTeachers(teachRes.value.data || []);
      }
      if (stuRes.status === "fulfilled" && stuRes.value?.success) {
        setAllStudents(stuRes.value.data || []);
      }
      if (brRes.status === "fulfilled" && brRes.value?.success) {
        setBranches(brRes.value.data || []);
      }
    } catch (err: any) {
      console.error("Error fetching education groups:", err);
      toast.error(isEn ? "Failed to load study groups" : "تعذر تحميل بيانات المجموعات التعليمية");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const filteredGroups = useMemo(() => {
    return groups.filter((g) => {
      const matchSearch =
        !search ||
        g.name.toLowerCase().includes(search.toLowerCase()) ||
        (g.code && g.code.toLowerCase().includes(search.toLowerCase()));
      const matchSubject = !selectedSubject || g.subjectId === selectedSubject;
      const matchTeacher = !selectedTeacher || g.teacherId === selectedTeacher;
      const matchStatus = !selectedStatus ||
        (selectedStatus === "FULL" ? (g.status === "FULL" || g.isFull) :
         selectedStatus === "OPEN" ? (g.status === "OPEN" && !g.isFull) :
         g.status === selectedStatus);
      return matchSearch && matchSubject && matchTeacher && matchStatus;
    });
  }, [groups, search, selectedSubject, selectedTeacher, selectedStatus]);

  const stats = useMemo(() => {
    const totalGroups = groups.length;
    const activeGroups = groups.filter((g) => g.status === "OPEN" || g.status === "IN_PROGRESS").length;
    const totalStudentsEnrolled = groups.reduce((acc, g) => acc + (g.activeMembers || 0), 0);
    const totalWaitingList = groups.reduce((acc, g) => acc + (g.waitingMembers || 0), 0);
    const totalCapacity = groups.reduce((acc, g) => acc + (g.capacity || 0), 0);
    const capacityRatio = totalCapacity > 0 ? Math.round((totalStudentsEnrolled / totalCapacity) * 100) : 0;
    return { totalGroups, activeGroups, totalStudentsEnrolled, totalWaitingList, capacityRatio };
  }, [groups]);

  return {
    enableSubjects,
    groups,
    subjects,
    teachers,
    branches,
    allStudents,
    loading,
    search,
    setSearch,
    selectedSubject,
    setSelectedSubject,
    selectedTeacher,
    setSelectedTeacher,
    selectedStatus,
    setSelectedStatus,
    viewMode,
    setViewMode,
    fetchData,
    filteredGroups,
    stats,
    showCollectionBoard,
    setShowCollectionBoard,
    collectionBoard,
    boardLoading,
  };
}
