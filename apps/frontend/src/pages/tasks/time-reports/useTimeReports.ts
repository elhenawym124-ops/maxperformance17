import { useState, useEffect, useCallback, useMemo } from "react";
import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  UnifiedTaskFilters,
  defaultUnifiedTaskFilters,
  matchesUnifiedFilter,
  parseUnifiedFiltersFromUrl,
} from "../../../components/tasks/taskFilterEngine";
import type {
  TimeEntry,
  TimeEvaluationSummary,
  TimeEvaluationTask,
  TimeReportsTab,
  UserTimeStats,
  ProjectTimeStats,
  DailyStats,
} from "./types";
import { exportToCSV } from "./helpers";
import { toLocalDay } from "../tasks-page/helpers";

type EvaluationRow = Record<string, unknown>;
const toNumber = (value: unknown) => Number(value) || 0;
// The server writes "—" where it has no value.
const toText = (value: unknown) =>
  typeof value === "string" && value !== "—" ? value : null;

const toEvaluationTask = (row: EvaluationRow): TimeEvaluationTask => {
  const diffMinutes = toNumber(row.diffMinutes);
  return {
    taskId: String(row.id),
    title: String(row.title || ""),
    status: String(row.status || ""),
    priority: String(row.priority || ""),
    assigneeName: toText(row.assignedToName),
    projectName: toText(row.projectName),
    estimatedHours: toNumber(row.estimatedHours),
    actualHours: toNumber(row.actualHours),
    diffMinutes,
    diffHours: Math.round((diffMinutes / 60) * 10) / 10,
    diffPct: typeof row.diffPct === "number" ? row.diffPct : null,
    accuracyPct: typeof row.diffPct === "number" ? toNumber(row.accuracyPct) : null,
    sessionsCount: toNumber(row.sessionsCount),
    firstSession: toText(row.firstSession),
    reworkMinutes: toNumber(row.reworkMinutes),
    returnReasonType: toText(row.returnReasonType),
    returnSeverity: toNumber(row.returnSeverity) || null,
  };
};

export function useTimeReports() {
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTaskFilters>(() =>
    parseUnifiedFiltersFromUrl(
      typeof window !== "undefined" ? window.location.search : ""
    )
  );
  const [timeEntries, setTimeEntries] = useState<TimeEntry[]>([]);
  const [timeEvaluation, setTimeEvaluation] = useState<{
    summary: TimeEvaluationSummary;
    tasks: TimeEvaluationTask[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TimeReportsTab>("entries");
  const [dateRange, setDateRange] = useState({
    startDate: toLocalDay(new Date(new Date().setDate(new Date().getDate() - 30))),
    endDate: toLocalDay(),
  });
  const [selectedUser, setSelectedUser] = useState("");
  const [selectedProject, setSelectedProject] = useState("");
  const [users, setUsers] = useState<
    { id: string; firstName: string; lastName: string }[]
  >([]);
  const [projects, setProjects] = useState<{ id: string; name: string }[]>([]);

  const fetchTimeEvaluation = useCallback(async () => {
    try {
      const token = tokenManager.getAccessToken();
      const startDate = unifiedFilters.dueDateFrom || dateRange.startDate;
      const endDate = unifiedFilters.dueDateTo || dateRange.endDate;
      let url = `tasks/reports/time-evaluation?from=${startDate}&to=${endDate}`;
      const effectiveUser =
        unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all"
          ? unifiedFilters.assignedTo
          : selectedUser;
      if (effectiveUser) url += `&assignedTo=${effectiveUser}`;
      if (selectedProject) url += `&projectId=${selectedProject}`;

      const response = await fetch(buildApiUrl(url), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success && data.data) {
        setTimeEvaluation({
          summary: data.data.summary,
          tasks: (data.data.tasks || []).map(toEvaluationTask),
        });
      }
    } catch (error) {
      console.error("Error fetching time evaluation report:", error);
    }
  }, [dateRange, selectedProject, selectedUser, unifiedFilters]);

  const fetchTimeEntries = useCallback(async () => {
    try {
      setLoading(true);
      const token = tokenManager.getAccessToken();

      const startDate = unifiedFilters.dueDateFrom || dateRange.startDate;
      const endDate = unifiedFilters.dueDateTo || dateRange.endDate;
      let url = `tasks/time-entries?startDate=${startDate}&endDate=${endDate}`;
      const effectiveUser =
        unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all"
          ? unifiedFilters.assignedTo
          : selectedUser;
      if (effectiveUser) url += `&userId=${effectiveUser}`;
      if (selectedProject) url += `&projectId=${selectedProject}`;

      const response = await fetch(buildApiUrl(url), {
        headers: { Authorization: `Bearer ${token}` },
      });

      const data = await response.json();
      if (data.success) {
        setTimeEntries(data.data || []);
      }
    } catch (error) {
      console.error("Error fetching time entries:", error);
      setTimeEntries([]);
    } finally {
      setLoading(false);
    }
  }, [dateRange, selectedProject, selectedUser, unifiedFilters]);

  const fetchUsers = useCallback(async () => {
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(buildApiUrl("tasks/company-users"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        console.error("Error fetching users:", {
          status: response.status,
          code: errData?.code,
          message: errData?.message || response.statusText,
        });
        return;
      }
      const data = await response.json();
      if (data.success) {
        setUsers(data.data || []);
      }
    } catch (error) {
      console.error("Error fetching users:", error);
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(buildApiUrl("projects"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await response.json();
      if (data.success) {
        setProjects(data.data || []);
      }
    } catch (error) {
      console.error("Error fetching projects:", error);
    }
  }, []);

  useEffect(() => {
    void fetchTimeEntries();
    void fetchTimeEvaluation();
    void fetchUsers();
    void fetchProjects();
  }, [fetchTimeEntries, fetchTimeEvaluation, fetchUsers, fetchProjects]);

  const handleRefresh = useCallback(() => {
    void fetchTimeEntries();
    void fetchTimeEvaluation();
  }, [fetchTimeEntries, fetchTimeEvaluation]);

  const filteredTimeEntries = useMemo(() => {
    // Dates and people are applied by the server; these belong to the task itself.
    const taskFilters: UnifiedTaskFilters = {
      ...defaultUnifiedTaskFilters,
      status: unifiedFilters.status,
      priority: unifiedFilters.priority,
      tag: unifiedFilters.tag,
    };
    return timeEntries.filter((entry) => {
      const task = {
        status: entry.taskStatus,
        priority: entry.taskPriority,
        tags: entry.taskTags,
      };
      if (!matchesUnifiedFilter(task, taskFilters)) return false;
      if (unifiedFilters.search) {
        const query = unifiedFilters.search.toLowerCase();
        const matchesSearch =
          (entry.taskTitle && entry.taskTitle.toLowerCase().includes(query)) ||
          (entry.projectName && entry.projectName.toLowerCase().includes(query)) ||
          (entry.userName && entry.userName.toLowerCase().includes(query)) ||
          (entry.description && entry.description.toLowerCase().includes(query));
        if (!matchesSearch) return false;
      }
      if (unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all") {
        if (entry.userId !== unifiedFilters.assignedTo) return false;
      }
      return true;
    });
  }, [timeEntries, unifiedFilters]);

  const filteredEvaluation = useMemo(
    () =>
      timeEvaluation && {
        ...timeEvaluation,
        tasks: timeEvaluation.tasks.filter((task) =>
          matchesUnifiedFilter(task, {
            ...defaultUnifiedTaskFilters,
            search: unifiedFilters.search,
            status: unifiedFilters.status,
            priority: unifiedFilters.priority,
          }),
        ),
      },
    [timeEvaluation, unifiedFilters],
  );

  const totalMinutes = useMemo(() => {
    return filteredTimeEntries.reduce(
      (sum, entry) => sum + (entry.duration || 0),
      0
    );
  }, [filteredTimeEntries]);

  const userStats: UserTimeStats[] = useMemo(() => {
    const countedTasks = new Set<string>();
    return Object.values(
      filteredTimeEntries.reduce(
        (acc, entry) => {
          if (!acc[entry.userId]) {
            acc[entry.userId] = {
              userId: entry.userId,
              userName: entry.userName,
              totalMinutes: 0,
              tasksCount: 0,
            };
          }
          acc[entry.userId]!.totalMinutes += entry.duration || 0;
          const taskKey = `${entry.userId}:${entry.taskId}`;
          if (!countedTasks.has(taskKey)) {
            countedTasks.add(taskKey);
            acc[entry.userId]!.tasksCount += 1;
          }
          return acc;
        },
        {} as Record<string, UserTimeStats>
      )
    ).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [filteredTimeEntries]);

  const projectStats: ProjectTimeStats[] = useMemo(() => {
    const countedTasks = new Set<string>();
    return Object.values(
      filteredTimeEntries.reduce(
        (acc, entry) => {
          // The server names a missing project "بدون مشروع", so only the id tells them apart.
          const projectId = entry.projectId || "no-project";
          if (!acc[projectId]) {
            acc[projectId] = {
              projectId,
              projectName: entry.projectName || "بدون مشروع",
              totalMinutes: 0,
              tasksCount: 0,
            };
          }
          const projectStatsEntry = acc[projectId]!;
          projectStatsEntry.totalMinutes += entry.duration || 0;
          if (!countedTasks.has(entry.taskId)) {
            countedTasks.add(entry.taskId);
            projectStatsEntry.tasksCount += 1;
          }
          return acc;
        },
        {} as Record<string, ProjectTimeStats>
      )
    ).sort((a, b) => b.totalMinutes - a.totalMinutes);
  }, [filteredTimeEntries]);

  const projectCount = projectStats.filter((p) => p.projectId !== "no-project").length;

  const dailyStats: DailyStats[] = useMemo(() => {
    return Object.values(
      filteredTimeEntries.reduce(
        (acc, entry) => {
          const date = entry.startTime ? toLocalDay(entry.startTime) : "";
          if (!date) return acc;
          if (!acc[date]) {
            acc[date] = {
              date,
              totalMinutes: 0,
              entriesCount: 0,
            };
          }
          const dailyStatsEntry = acc[date]!;
          dailyStatsEntry.totalMinutes += entry.duration || 0;
          dailyStatsEntry.entriesCount += 1;
          return acc;
        },
        {} as Record<string, DailyStats>
      )
    ).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [filteredTimeEntries]);

  const handleExportCSV = useCallback(() => {
    const startDate = unifiedFilters.dueDateFrom || dateRange.startDate;
    const endDate = unifiedFilters.dueDateTo || dateRange.endDate;
    exportToCSV(filteredTimeEntries, startDate, endDate);
  }, [filteredTimeEntries, unifiedFilters, dateRange]);

  return {
    unifiedFilters,
    setUnifiedFilters,
    timeEntries,
    timeEvaluation: filteredEvaluation,
    loading,
    activeTab,
    setActiveTab,
    dateRange,
    setDateRange,
    selectedUser,
    setSelectedUser,
    selectedProject,
    setSelectedProject,
    users,
    projects,
    handleRefresh,
    filteredTimeEntries,
    totalMinutes,
    userStats,
    projectStats,
    projectCount,
    dailyStats,
    handleExportCSV,
  };
}
