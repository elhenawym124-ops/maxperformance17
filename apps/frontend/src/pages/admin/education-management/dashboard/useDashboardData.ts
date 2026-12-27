import { useEffect, useMemo, useState } from "react";
import type {
  EducationSession,
  EducationEnrollment,
  EducationStudent,
  EducationTeacher,
} from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { api, getAuthHeaders } from "../api";

export interface UseDashboardDataParams {
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
  students: EducationStudent[];
  teachers: EducationTeacher[];
}

export const useDashboardData = ({
  sessions,
  enrollments,
  students,
  teachers,
}: UseDashboardDataParams) => {
  // Slide-over Drawer State
  const [activeDrawer, setActiveDrawer] = useState<DrawerTarget | null>(null);

  // Sessions list filter and search
  const [sessionTab, setSessionTab] = useState<"today" | "upcoming" | "confirmed" | "all">("today");
  const [sessionSearch, setSessionSearch] = useState("");

  // Teacher filter search
  const [teacherSearch, setTeacherSearch] = useState("");

  // Student filter search
  const [studentSearch, setStudentSearch] = useState("");

  // Live financial snapshot (best-effort: hidden when the user lacks financial access)
  const [finance, setFinance] = useState<{
    month: number;
    outstanding: number;
    overdue: number;
    pendingTopups: number;
  } | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(api("finance/payments/summary"), { headers: getAuthHeaders() })
      .then((res) => res.json())
      .then((json) => {
        if (!alive || !json?.success || !json.data) return;
        setFinance({
          month: Number(json.data.month?.amount) || 0,
          outstanding: Number(json.data.outstanding?.amount) || 0,
          overdue: Number(json.data.overdueInstallments?.amount) || 0,
          pendingTopups: Number(json.data.pendingTopups) || 0,
        });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // Today ISO Date string YYYY-MM-DD
  const todayStr = useMemo(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }, []);

  // Filtered Sessions for Timeline
  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const sDateStr = s.scheduledAt ? s.scheduledAt.slice(0, 10) : "";

      // Tab filter
      if (sessionTab === "today") {
        if (sDateStr !== todayStr) return false;
      } else if (sessionTab === "upcoming") {
        if (s.status !== "SCHEDULED") return false;
      } else if (sessionTab === "confirmed") {
        if (s.status !== "CONFIRMED") return false;
      }

      // Search query
      if (sessionSearch.trim()) {
        const q = sessionSearch.toLowerCase();
        const studentName = `${s.student?.firstName || ""} ${s.student?.lastName || ""}`.toLowerCase();
        const teacherName = (s.teacher?.name || "").toLowerCase();
        const subjectName = (s.subject?.name || "").toLowerCase();
        const topic = (s.topic || "").toLowerCase();

        return (
          studentName.includes(q) ||
          teacherName.includes(q) ||
          subjectName.includes(q) ||
          topic.includes(q)
        );
      }

      return true;
    });
  }, [sessions, sessionTab, sessionSearch, todayStr]);

  // Smart Alerts
  // 1. Low Hours: active enrollments with remaining hours <= 2
  const lowHoursEnrollments = useMemo(() => {
    return enrollments.filter(
      (e) => e.isActive && (e.remainingHours ?? 0) <= 2
    );
  }, [enrollments]);

  // 2. Unassigned Instructor
  const unassignedEnrollments = useMemo(() => {
    return enrollments.filter((e) => e.isActive && !e.teacherId);
  }, [enrollments]);

  // 3. Overdue Scheduled Sessions (scheduled time has passed or is today, still SCHEDULED)
  const overdueSessions = useMemo(() => {
    const now = new Date();
    return sessions.filter((s) => {
      if (!s.scheduledAt || s.status !== "SCHEDULED") return false;
      const sDate = new Date(s.scheduledAt);
      return !isNaN(sDate.getTime()) && sDate <= now;
    });
  }, [sessions]);

  // Filtered Instructors (المدرسين)
  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (!teacherSearch.trim()) return true;
      const q = teacherSearch.toLowerCase();
      const matchName = t.name.toLowerCase().includes(q);
      const matchPhone = (t.phone || "").includes(q);
      const matchSubject = t.subjectRates?.some((sr) =>
        sr.subject?.name?.toLowerCase().includes(q)
      );
      return matchName || matchPhone || matchSubject;
    });
  }, [teachers, teacherSearch]);

  // Filtered Students
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      if (!studentSearch.trim()) return true;
      const q = studentSearch.toLowerCase();
      const matchName = `${s.firstName} ${s.lastName || ""}`.toLowerCase().includes(q);
      const matchPhone = (s.phone || s.customer?.phone || "").includes(q);
      const matchGrade = (s.grade || "").toLowerCase().includes(q);
      return matchName || matchPhone || matchGrade;
    });
  }, [students, studentSearch]);

  return {
    activeDrawer,
    setActiveDrawer,
    sessionTab,
    setSessionTab,
    sessionSearch,
    setSessionSearch,
    teacherSearch,
    setTeacherSearch,
    studentSearch,
    setStudentSearch,
    finance,
    filteredSessions,
    lowHoursEnrollments,
    unassignedEnrollments,
    overdueSessions,
    filteredTeachers,
    filteredStudents,
  };
};
