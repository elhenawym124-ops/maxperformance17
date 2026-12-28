import { useEffect, useMemo, useState } from "react";
import type { EducationSession, EducationEnrollment } from "../types";
import type { DrawerTarget } from "../EducationDetailDrawer";
import { api, getAuthHeaders } from "../api";

export interface DashboardFinance {
  month: number;
  outstanding: number;
  overdue: number;
  pendingTopups: number;
}

export interface UseDashboardDataParams {
  sessions: EducationSession[];
  enrollments: EducationEnrollment[];
}

const isSameLocalDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export const useDashboardData = ({ sessions, enrollments }: UseDashboardDataParams) => {
  const [activeDrawer, setActiveDrawer] = useState<DrawerTarget | null>(null);

  // Hidden (null) when the user has no financial access: the request fails quietly.
  const [finance, setFinance] = useState<DashboardFinance | null>(null);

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

  // Today in the viewer's own time zone (scheduledAt is UTC; slicing the ISO string
  // put late-evening classes on the wrong day).
  const todaySessions = useMemo(() => {
    const now = new Date();
    return sessions
      .filter((s) => {
        const d = s.scheduledAt ? new Date(s.scheduledAt) : null;
        return d && !isNaN(d.getTime()) && isSameLocalDay(d, now) && s.status !== "CANCELLED";
      })
      .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  }, [sessions]);

  const lowHoursEnrollments = useMemo(
    () => enrollments.filter((e) => e.isActive && (e.remainingHours ?? 0) <= 2),
    [enrollments]
  );

  const unassignedEnrollments = useMemo(
    () => enrollments.filter((e) => e.isActive && !e.teacherId),
    [enrollments]
  );

  // Start time passed and still SCHEDULED: nobody confirmed the class.
  const overdueSessions = useMemo(() => {
    const now = Date.now();
    return sessions.filter((s) => {
      if (!s.scheduledAt || s.status !== "SCHEDULED") return false;
      const t = new Date(s.scheduledAt).getTime();
      return !isNaN(t) && t <= now;
    });
  }, [sessions]);

  return {
    activeDrawer,
    setActiveDrawer,
    finance,
    todaySessions,
    lowHoursEnrollments,
    unassignedEnrollments,
    overdueSessions,
  };
};
