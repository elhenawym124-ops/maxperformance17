import { useEffect, useState, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { api, getAuthHeaders, fetchJson } from "../education-management/api";
import type {
  EducationSession,
  EducationTeacher,
  EducationSubject,
  EducationEnrollment,
  EducationStudent,
} from "../education-management/types";
import { getMonths, getDays, getStatusConfig, toLocalDateStr, type ViewMode } from "./calendarUtils";

export const useEducationCalendar = () => {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const STATUS_CONFIG = useMemo(() => getStatusConfig(isEn), [isEn]);
  const months = useMemo(() => getMonths(isEn), [isEn]);
  const days = useMemo(() => getDays(isEn), [isEn]);
  const [sessions, setSessions] = useState<EducationSession[]>([]);
  const [teachers, setTeachers] = useState<EducationTeacher[]>([]);
  const [subjects, setSubjects] = useState<EducationSubject[]>([]);
  const [enrollments, setEnrollments] = useState<EducationEnrollment[]>([]);
  const [students, setStudents] = useState<EducationStudent[]>([]);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // View & Date State
  const [viewMode, setViewMode] = useState<ViewMode>(() => (window.matchMedia?.("(max-width: 639px)").matches ? "agenda" : "month"));
  const [currentMonth, setCurrentMonth] = useState(() => new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(() => new Date().getFullYear());
  const [currentWeekAnchor, setCurrentWeekAnchor] = useState<Date>(() => new Date());

  // Modals
  const [selectedSession, setSelectedSession] = useState<EducationSession | null>(null);
  const [dayOverviewDate, setDayOverviewDate] = useState<{
    dateStr: string;
    dayName: string;
    dayNumber: number;
  } | null>(null);
  const [sessionModal, setSessionModal] = useState<Partial<EducationSession> | null | undefined>(undefined);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [teacherFilter, setTeacherFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");

  // Fetch supporting metadata once (teachers, subjects, enrollments, students)
  useEffect(() => {
    let isMounted = true;
    const fetchMetadata = async () => {
      try {
        const [tData, sData, eData, stData] = await Promise.allSettled([
          fetchJson(api("teachers")),
          fetchJson(api("subjects")),
          fetchJson(api("enrollments")),
          fetchJson(api("students")),
        ]);

        if (!isMounted) return;
        if (tData.status === "fulfilled" && Array.isArray(tData.value)) setTeachers(tData.value);
        if (sData.status === "fulfilled" && Array.isArray(sData.value)) setSubjects(sData.value);
        if (eData.status === "fulfilled" && Array.isArray(eData.value)) setEnrollments(eData.value);
        if (stData.status === "fulfilled" && Array.isArray(stData.value)) setStudents(stData.value);
      } catch (e) {
        console.error("Failed to fetch calendar metadata", e);
      }
    };
    fetchMetadata();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch sessions bounded by the selected month / range
  const fetchSessionsData = useCallback(async () => {
    setLoading(true);
    try {
      // Calculate date range: include prev and next week buffers so week & agenda transitions are smooth
      const start = new Date(currentYear, currentMonth, 1);
      start.setDate(start.getDate() - 7);
      const end = new Date(currentYear, currentMonth + 1, 0, 23, 59, 59);
      end.setDate(end.getDate() + 7);

      const from = start.toISOString();
      const to = end.toISOString();

      const url = api(`sessions?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=1000`);
      const res = await fetch(url, { headers: getAuthHeaders() });
      const json = await res.json();
      if (json.success && Array.isArray(json.data)) {
        setSessions(json.data);
      } else {
        setSessions([]);
      }
    } catch (e) {
      console.error("Failed to fetch sessions", e);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [currentMonth, currentYear]);

  useEffect(() => {
    fetchSessionsData();
  }, [fetchSessionsData]);

  // Date Navigation Handlers
  const goToday = useCallback(() => {
    const now = new Date();
    setCurrentMonth(now.getMonth());
    setCurrentYear(now.getFullYear());
    setCurrentWeekAnchor(now);
  }, []);

  const prevMonth = useCallback(() => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y: number) => y - 1);
    } else {
      setCurrentMonth((m: number) => m - 1);
    }
  }, [currentMonth]);

  const nextMonth = useCallback(() => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y: number) => y + 1);
    } else {
      setCurrentMonth((m: number) => m + 1);
    }
  }, [currentMonth]);

  const prevWeek = useCallback(() => {
    setCurrentWeekAnchor((prev: Date) => {
      const next = new Date(prev);
      next.setDate(next.getDate() - 7);
      setCurrentMonth(next.getMonth());
      setCurrentYear(next.getFullYear());
      return next;
    });
  }, []);

  const nextWeek = useCallback(() => {
    setCurrentWeekAnchor((prev: Date) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + 7);
      setCurrentMonth(next.getMonth());
      setCurrentYear(next.getFullYear());
      return next;
    });
  }, []);

  // Filtered Sessions
  const statusFreeSessions = useMemo(() => {
    return sessions.filter((s: EducationSession) => {
      if (teacherFilter && s.teacherId !== teacherFilter && (s.teacher as any)?.id !== teacherFilter) return false;
      if (subjectFilter && s.subjectId !== subjectFilter && (s.subject as any)?.id !== subjectFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const studentName = `${s.student?.firstName || ""} ${s.student?.lastName || ""}`.toLowerCase();
        const teacherName = (s.teacher?.name || "").toLowerCase();
        const subjectName = (s.subject?.name || "").toLowerCase();
        const groupName = (s.groupName || "").toLowerCase();
        const topic = (s.topic || "").toLowerCase();
        if (
          !studentName.includes(q) &&
          !teacherName.includes(q) &&
          !subjectName.includes(q) &&
          !groupName.includes(q) &&
          !topic.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [sessions, teacherFilter, subjectFilter, searchQuery]);

  const filteredSessions = useMemo(
    () => (statusFilter ? statusFreeSessions.filter((s) => s.status === statusFilter) : statusFreeSessions),
    [statusFreeSessions, statusFilter]
  );

  // Operational Actions (Confirm, Cancel, Save)
  const handleConfirmSession = async (id: string, actualDuration?: number) => {
    setActionLoading(id);
    try {
      const res = await fetch(api(`sessions/${id}/confirm`), {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ actualDuration }),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || data.message || (isEn ? "Failed to confirm session" : "فشل تأكيد الحصة"));
        return;
      }
      await fetchSessionsData();
      if (selectedSession?.id === id) {
        setSelectedSession((prev: EducationSession | null) => (prev ? { ...prev, status: "CONFIRMED" } : null));
      }
    } catch (e: any) {
      alert(e.message || (isEn ? "An error occurred while confirming" : "حدث خطأ أثناء التأكيد"));
    } finally {
      setActionLoading(null);
    }
  };

  const handleCancelSession = async (id: string) => {
    if (!window.confirm(isEn ? "Are you sure you want to cancel this academic session?" : "هل أنت متأكد من رغبتك في إلغاء هذه الحصة؟")) return;
    setActionLoading(id);
    try {
      const res = await fetch(api(`sessions/${id}/cancel`), {
        method: "PUT",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!data.success) {
        alert(data.error || data.message || (isEn ? "Failed to cancel session" : "فشل إلغاء الحصة"));
        return;
      }
      await fetchSessionsData();
      if (selectedSession?.id === id) {
        setSelectedSession((prev: EducationSession | null) => (prev ? { ...prev, status: "CANCELLED" } : null));
      }
    } catch (e: any) {
      alert(e.message || (isEn ? "An error occurred while cancelling" : "حدث خطأ أثناء الإلغاء"));
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaveSession = async (d: Partial<EducationSession>) => {
    const isEdit = !!d.id;
    const url = isEdit ? api(`sessions/${d.id}`) : api("sessions");
    const res = await fetch(url, {
      method: isEdit ? "PUT" : "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(d),
    });
    const result = await res.json();
    if (!result.success) {
      throw new Error(result.error || result.message || (isEn ? "Failed to save session, please review data" : "تعذر حفظ الحصة، يرجى مراجعة البيانات"));
    }
    setSessionModal(undefined);
    setSelectedSession(null);
    setDayOverviewDate(null);
    await fetchSessionsData();
  };

  // Month Grid Calculations
  const startOfMonth = new Date(currentYear, currentMonth, 1);
  const endOfMonth = new Date(currentYear, currentMonth + 1, 0);
  const firstDayOfWeek = startOfMonth.getDay();
  const daysInMonth = endOfMonth.getDate();
  const today = new Date();
  const todayStr = toLocalDateStr(today);

  const getSessionsForDay = useCallback(
    (day: number) => {
      const pad = (n: number) => String(n).padStart(2, "0");
      const dateStr = `${currentYear}-${pad(currentMonth + 1)}-${pad(day)}`;
      return filteredSessions.filter((s: EducationSession) => toLocalDateStr(s.scheduledAt) === dateStr);
    },
    [filteredSessions, currentYear, currentMonth]
  );

  // Week View Days Calculation (Sunday - Saturday)
  const weekDays = useMemo(() => {
    const start = new Date(currentWeekAnchor);
    start.setDate(currentWeekAnchor.getDate() - currentWeekAnchor.getDay());
    start.setHours(0, 0, 0, 0);

    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dateStr = toLocalDateStr(d);
      return {
        date: d,
        dateStr,
        dayName: days[d.getDay()],
        dayNumber: d.getDate(),
        isToday: dateStr === todayStr,
        sessions: filteredSessions.filter((s: EducationSession) => toLocalDateStr(s.scheduledAt) === dateStr),
      };
    });
  }, [currentWeekAnchor, filteredSessions, todayStr]);

  // Agenda Groups Calculation
  const agendaGroups = useMemo(() => {
    const map = new Map<string, EducationSession[]>();
    const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
    const sorted = filteredSessions.filter((s) => toLocalDateStr(s.scheduledAt).startsWith(monthPrefix)).sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    );

    sorted.forEach((s: EducationSession) => {
      const dateStr = toLocalDateStr(s.scheduledAt);
      if (!map.has(dateStr)) {
        map.set(dateStr, []);
      }
      map.get(dateStr)!.push(s);
    });

    return Array.from(map.entries()).map(([dateStr, daySessions]) => {
      const dateObj = new Date(dateStr + "T00:00:00");
      const dayName = isNaN(dateObj.getTime()) ? "" : days[dateObj.getDay()];
      return {
        dateStr,
        dayName,
        dateObj,
        isToday: dateStr === todayStr,
        sessions: daySessions,
      };
    });
  }, [filteredSessions, todayStr, currentMonth, currentYear]);

  // The query also brings a week on each side of the month; those days are not counted.
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { "": 0 };
    const inView = new Set(viewMode === "week" ? weekDays.map((d) => d.dateStr) : []);
    const monthPrefix = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
    statusFreeSessions.forEach((s: EducationSession) => {
      const day = toLocalDateStr(s.scheduledAt);
      if (viewMode === "week" ? !inView.has(day) : !day.startsWith(monthPrefix)) return;
      counts[""] += 1;
      counts[s.status] = (counts[s.status] || 0) + 1;
    });
    return counts;
  }, [statusFreeSessions, viewMode, weekDays, currentMonth, currentYear]);

  // Open Quick Add Modal for a specific date
  const openAddSessionForDate = (dateStr: string) => {
    setSessionModal({
      scheduledAt: `${dateStr}T10:00`,
    });
  };
  return {
    t, isEn, STATUS_CONFIG, months, days,
    sessions, loading, actionLoading,
    viewMode, setViewMode, currentMonth, setCurrentMonth, currentYear, setCurrentYear,
    selectedSession, setSelectedSession, dayOverviewDate, setDayOverviewDate, sessionModal, setSessionModal,
    searchQuery, setSearchQuery, teacherFilter, setTeacherFilter, statusFilter, setStatusFilter, subjectFilter, setSubjectFilter,
    teachers, subjects, enrollments, students, filteredSessions,
    handleConfirmSession, handleCancelSession, handleSaveSession,
    goToday, prevMonth, nextMonth, prevWeek, nextWeek,
    firstDayOfWeek, daysInMonth, today, todayStr, getSessionsForDay, weekDays, agendaGroups, statusCounts,
    openAddSessionForDate,
  };
};
