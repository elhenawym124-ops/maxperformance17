import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { companyHeaders, inRecordCompany } from "../../services/companyApi";
import { CompanyScopeSelect, CompanyTag } from "../../components/common/CompanyScopeSelect";
import { useAuth } from "../../hooks/useAuthSimple";
import {
  ViewColumnsIcon,
  PlusIcon,
  ClockIcon,
  ChatBubbleLeftIcon,
  PaperClipIcon,
  UserCircleIcon,
  CalendarIcon,
  ArrowLeftIcon,
  FunnelIcon,
  PlayIcon,
  StopIcon,
} from "@heroicons/react/24/outline";
import { TaskUnifiedFilterBar } from "../../components/tasks/TaskUnifiedFilterBar";
import {
  UnifiedTaskFilters,
  parseUnifiedFiltersFromUrl,
  filterTasksWithUnifiedEngine,
} from "../../components/tasks/taskFilterEngine";
import { isOverdue } from "./tasks-page/helpers";
import { DeliveryGateModal } from "./components/DeliveryGateModal";
import { useTaskGateModals } from "./components/task-table/useTaskGateModals";
import {
  useBoardWorkCompanies,
  isManagerInCompany,
  fetchFromCompany,
  mergeKanbanColumns,
  withoutCompany,
} from "./board/companyBoard";

interface Task {
  id: string;
  companyId?: string;
  companyName?: string;
  createdAt?: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  assignee: {
    id: string;
    firstName: string;
    lastName: string;
    avatar?: string;
  } | null;
  dueDate: string | null;
  subtasksCount: number;
  completedSubtasks: number;
  commentsCount: number;
  attachmentsCount: number;
  color?: string;
  projectId?: string;
}

type KanbanData = Record<string, Task[]>;

interface Project {
  id: string;
  companyId?: string;
  companyName?: string;
  name: string;
}

interface RunningTimer {
  id: string;
  companyId?: string;
  companyName?: string;
  taskId: string;
  task?: {
    title?: string;
  };
}

const COLUMNS = [
  {
    id: "PENDING",
    title: "في الانتظار",
    color: "bg-warning",
    bgColor: "bg-warning/10 dark:bg-warning/20",
  },
  {
    id: "IN_PROGRESS",
    title: "قيد التنفيذ",
    color: "bg-primary",
    bgColor: "bg-primary/10 dark:bg-primary/20",
  },
  {
    id: "IN_REVIEW",
    title: "بانتظار الاعتماد",
    color: "bg-info",
    bgColor: "bg-info/10 dark:bg-info/20",
  },
  {
    id: "ON_HOLD",
    title: "معلّقة",
    color: "bg-muted-foreground",
    bgColor: "bg-muted dark:bg-muted",
  },
  {
    id: "COMPLETED",
    title: "مكتمل",
    color: "bg-success",
    bgColor: "bg-success/10 dark:bg-success/20",
  },
  {
    id: "CANCELLED",
    title: "ملغي",
    color: "bg-destructive",
    bgColor: "bg-destructive/10 dark:bg-destructive/20",
  },
] as const;

const COLUMN_IDS = COLUMNS.map((column) => column.id);

const KanbanBoard: React.FC = () => {
  const work = useBoardWorkCompanies();
  const isMulti = work.mine.length > 0;
  const [kanbanData, setKanbanData] = useState<KanbanData>({});
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  // Only the first load replaces the page; later ones would throw the user out of the search box.
  const [hasLoaded, setHasLoaded] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [draggedTask, setDraggedTask] = useState<Task | null>(null);
  const [runningTimer, setRunningTimer] = useState<RunningTimer | null>(null);
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTaskFilters>(() =>
    parseUnifiedFiltersFromUrl(typeof window !== "undefined" ? window.location.search : "")
  );
  const kanbanSeqRef = useRef(0);
  const projectsSeqRef = useRef(0);
  const timerSeqRef = useRef(0);

  const columns = COLUMNS;

  const fetchKanbanTasks = useCallback(async () => {
    const seq = ++kanbanSeqRef.current;
    try {
      setLoading(true);
      const token = tokenManager.getAccessToken();
      const queryParams = new URLSearchParams();
      if (selectedProject) queryParams.set("projectId", selectedProject);
      if (unifiedFilters.search) queryParams.set("search", unifiedFilters.search);
      if (unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all") queryParams.set("assignedTo", unifiedFilters.assignedTo);
      if (unifiedFilters.status && unifiedFilters.status !== "all") queryParams.set("status", unifiedFilters.status);
      if (unifiedFilters.priority && unifiedFilters.priority !== "all") queryParams.set("priority", unifiedFilters.priority);
      if (unifiedFilters.dueDateFrom) queryParams.set("dueDateFrom", unifiedFilters.dueDateFrom);
      if (unifiedFilters.dueDateTo) queryParams.set("dueDateTo", unifiedFilters.dueDateTo);
      if (unifiedFilters.tag && unifiedFilters.tag !== "all") queryParams.set("tag", unifiedFilters.tag);

      const qs = queryParams.toString();
      const url = qs ? `tasks/kanban?${qs}` : "tasks/kanban";

      if (!isMulti) {
        const response = await fetch(buildApiUrl(url), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (seq !== kanbanSeqRef.current) return;

        const data = await response.json();
        setMissingCompanies([]);
        if (data.success) {
          setKanbanData(withoutCompany(data.data));
          setHasLoaded(true);
        } else {
          toast.error(data.error || "تعذر تحميل اللوحة");
        }
        return;
      }

      const outcomes = await Promise.all(
        work.shown.map((company) => fetchFromCompany<KanbanData>(buildApiUrl(url), token, company))
      );
      if (seq !== kanbanSeqRef.current) return;

      const ok = outcomes.filter((o): o is Extract<typeof o, { status: "ok" }> => o.status === "ok");
      const failed = outcomes.filter((o): o is Extract<typeof o, { status: "failed" }> => o.status === "failed");
      setMissingCompanies(failed.map((f) => f.company.name));

      if (ok.length > 0) {
        setKanbanData(mergeKanbanColumns(COLUMN_IDS, ok));
        setHasLoaded(true);
      } else if (failed.length > 0) {
        setKanbanData({});
        toast.error(
          failed.every((f) => f.network)
            ? "تعذر الاتصال بالخادم"
            : failed.find((f) => f.error)?.error || "تعذر تحميل اللوحة"
        );
      } else {
        setKanbanData({});
        setHasLoaded(true);
      }
    } catch (error) {
      if (seq !== kanbanSeqRef.current) return;
      console.error("Error fetching kanban tasks:", error);
      toast.error("تعذر الاتصال بالخادم");
    } finally {
      if (seq === kanbanSeqRef.current) setLoading(false);
    }
  }, [selectedProject, unifiedFilters, isMulti, work.shown]);

  const fetchProjects = useCallback(async () => {
    const seq = ++projectsSeqRef.current;
    try {
      const token = tokenManager.getAccessToken();
      if (!isMulti) {
        const response = await fetch(buildApiUrl("projects"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (seq !== projectsSeqRef.current) return;

        const data = await response.json();
        if (data.success) {
          setProjects(data.data);
        }
        return;
      }

      const outcomes = await Promise.all(
        work.shown.map((company) => fetchFromCompany<Project[]>(buildApiUrl("projects"), token, company))
      );
      if (seq !== projectsSeqRef.current) return;

      const unique = new Map<string, Project>();
      outcomes.forEach((outcome) => {
        if (outcome.status !== "ok" || !Array.isArray(outcome.data)) return;
        outcome.data.forEach((project) => {
          if (!unique.has(project.id)) {
            unique.set(project.id, {
              ...project,
              companyId: outcome.company.id,
              companyName: outcome.company.name,
            });
          }
        });
      });
      setProjects(Array.from(unique.values()));
    } catch (error) {
      console.error("Error fetching projects:", error);
    }
  }, [isMulti, work.shown]);

  const fetchRunningTimer = useCallback(async () => {
    const seq = ++timerSeqRef.current;
    try {
      const token = tokenManager.getAccessToken();
      if (!isMulti) {
        const response = await fetch(buildApiUrl("tasks/running-timer"), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (seq !== timerSeqRef.current) return;

        const data = await response.json();
        if (data.success) {
          setRunningTimer(data.data || null);
        }
        return;
      }

      const outcomes = await Promise.all(
        work.shown.map((company) =>
          fetchFromCompany<RunningTimer | null>(buildApiUrl("tasks/running-timer"), token, company)
        )
      );
      if (seq !== timerSeqRef.current) return;

      const active = outcomes.find(
        (outcome): outcome is Extract<typeof outcome, { status: "ok" }> & { data: RunningTimer } =>
          outcome.status === "ok" && Boolean(outcome.data)
      );
      setRunningTimer(
        active
          ? { ...active.data, companyId: active.company.id, companyName: active.company.name }
          : null
      );
    } catch (error) {
      console.error("Error fetching running timer:", error);
    }
  }, [isMulti, work.shown]);

  useEffect(() => {
    void fetchKanbanTasks();
  }, [fetchKanbanTasks]);

  useEffect(() => {
    void fetchProjects();
    void fetchRunningTimer();
  }, [fetchProjects, fetchRunningTimer]);

  useEffect(() => {
    if (!selectedProject || !isMulti) return;
    const picked = projects.find((project) => project.id === selectedProject);
    if (picked?.companyId && !work.shown.some((company) => company.id === picked.companyId)) {
      setSelectedProject("");
    }
  }, [isMulti, projects, selectedProject, work.shown]);

  const { user } = useAuth();

  const taskGate = useTaskGateModals({ onReloadTasks: fetchKanbanTasks });
  const { deliveryGateTask, setDeliveryGateTask } = taskGate;

  useEffect(() => {
    if (
      deliveryGateTask?.companyId &&
      isMulti &&
      !work.shown.some((company) => company.id === deliveryGateTask.companyId)
    ) {
      setDeliveryGateTask(null);
    }
  }, [deliveryGateTask, isMulti, setDeliveryGateTask, work.shown]);

  const handleDragStart = (e: React.DragEvent, task: Task) => {
    setDraggedTask(task);
    e.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  };

  const handleDrop = async (e: React.DragEvent, newStatus: string) => {
    e.preventDefault();
    if (!draggedTask || draggedTask.status === newStatus) {
      setDraggedTask(null);
      return;
    }

    const task = draggedTask;
    const companyId = task.companyId;
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(
        buildApiUrl(`tasks/${task.id}/order`),
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
          body: JSON.stringify({
            newStatus,
            newOrder: (kanbanData[newStatus] || []).length,
          }),
        },
      );

      const data = await response.json();
      if (data.success) {
        toast.success(data.message);
        // The server decides the final column: finishing may need approval first.
        await fetchKanbanTasks();
      } else if (data.missingFields?.length) {
        // The task needs its delivery details first: open the form that collects them.
        setDeliveryGateTask(task);
      } else {
        toast.error(data.error || "تعذر نقل المهمة");
      }
    } catch (error) {
      console.error("Error updating task status:", error);
      toast.error("تعذر الاتصال بالخادم");
    }

    setDraggedTask(null);
  };

  const startTimer = async (task: Task) => {
    const { id: taskId, companyId, companyName } = task;
    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(
        buildApiUrl(`tasks/${taskId}/time-tracking/start`),
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
          body: JSON.stringify({}),
        },
      );

      const data = await response.json();
      if (data.success) {
        setRunningTimer(companyId ? { ...data.data, companyId, companyName } : data.data);
      } else {
        toast.error(data.error || "فشل في بدء المؤقت");
      }
    } catch (error) {
      console.error("Error starting timer:", error);
    }
  };

  const stopTimer = async () => {
    const timer = runningTimer;
    if (!timer) return;
    const companyId = timer.companyId;

    try {
      const token = tokenManager.getAccessToken();
      const response = await fetch(
        buildApiUrl(`tasks/time-tracking/${timer.id}/stop`),
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
        },
      );

      const data = await response.json();
      if (data.success) {
        setRunningTimer(null);
        toast.success(data.message);
      } else {
        toast.error(data.error || "تعذر إيقاف المؤقت");
        void fetchRunningTimer();
      }
    } catch (error) {
      console.error("Error stopping timer:", error);
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case "URGENT":
        return "border-l-red-500";
      case "HIGH":
        return "border-l-orange-500";
      case "MEDIUM":
        return "border-l-yellow-500";
      case "LOW":
        return "border-l-green-500";
      default:
        return "border-l-gray-500";
    }
  };

  const getPriorityBadge = (priority: string) => {
    const colors: Record<string, string> = {
      URGENT: "bg-destructive/10 text-destructive dark:text-destructive",
      HIGH: "bg-warning/10 text-warning dark:text-warning",
      MEDIUM:
        "bg-warning/10 text-warning dark:text-warning",
      LOW: "bg-success/10 text-success dark:text-success",
    };
    const labels: Record<string, string> = {
      URGENT: "عاجل",
      HIGH: "عالي",
      MEDIUM: "متوسط",
      LOW: "منخفض",
    };
    return (
      <span
        className={`text-xs px-2 py-0.5 rounded-full ${colors[priority] || "bg-muted text-foreground dark:text-muted-foreground"}`}
      >
        {labels[priority] || priority}
      </span>
    );
  };

  if (loading && !hasLoaded) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary dark:border-primary"></div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="bg-card border-b border-border dark:border-border px-4 sm:px-6 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link
              to="/tasks"
              className="flex items-center text-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
            >
              <ArrowLeftIcon className="h-5 w-5 ms-2" />
              العودة للقائمة
            </Link>
            <h1 className="text-2xl font-bold text-foreground flex items-center">
              <ViewColumnsIcon className="h-7 w-7 text-primary ms-2" />
              لوحة Kanban
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <CompanyScopeSelect work={work} className="w-full sm:w-48" />

            {/* Running Timer */}
            {runningTimer && (
              <div className="flex items-center gap-2 bg-success/10 text-success dark:text-success px-4 py-2 rounded-lg">
                <ClockIcon className="h-5 w-5 animate-pulse" />
                <span className="text-sm font-medium">
                  {runningTimer.task?.title}
                </span>
                <CompanyTag name={runningTimer.companyName} className="shrink-0" />
                <button
                  onClick={stopTimer}
                  className="p-1 hover:bg-success/20 dark:hover:bg-success/20 rounded"
                >
                  <StopIcon className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Project Filter */}
            <div className="flex items-center">
              <FunnelIcon className="h-5 w-5 text-muted-foreground/80 ms-2" />
              <select
                value={selectedProject}
                onChange={(e) => setSelectedProject(e.target.value)}
                className="border border-border dark:border-border rounded-md px-3 py-2 text-sm bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="">جميع المشاريع</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {work.shown.length > 1 && project.companyName
                      ? `${project.name} (${project.companyName})`
                      : project.name}
                  </option>
                ))}
              </select>
            </div>

            <Link
              to="/tasks"
              state={{ openCreateModal: true }}
              className="inline-flex items-center px-4 py-2 bg-primary dark:bg-primary text-white rounded-md hover:bg-primary dark:hover:bg-primary"
            >
              <PlusIcon className="h-5 w-5 ms-2" />
              مهمة جديدة
            </Link>
          </div>
        </div>
      </div>

      {/* Unified Filter Bar */}
      <div className="px-6 pt-4">
        <TaskUnifiedFilterBar
          filters={unifiedFilters}
          onFiltersChange={setUnifiedFilters}
          companies={work.shown}
          onRefresh={fetchKanbanTasks}
          isLoading={loading}
          totalCount={Object.values(kanbanData).reduce((sum, list) => sum + list.length, 0)}
          filteredCount={columns.reduce(
            (sum, col) =>
              sum +
              filterTasksWithUnifiedEngine(
                kanbanData[col.id] || [],
                unifiedFilters
              ).length,
            0
          )}
        />
      </div>

      {missingCompanies.length > 0 && (
        <div
          role="alert"
          className="mx-6 mt-3 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
        >
          تعذر التحميل من: {missingCompanies.join("، ")}
        </div>
      )}

      {/* Kanban Board */}
      <div className="flex-1 overflow-x-auto p-6 bg-muted dark:bg-muted">
        <div className="flex space-x-4 space-x-reverse h-full min-w-max">
          {columns.map((column) => {
            const columnTasks = filterTasksWithUnifiedEngine(
              kanbanData[column.id] || [],
              unifiedFilters
            );
            return (
              <div
                key={column.id}
                className="w-80 flex flex-col bg-muted dark:bg-muted rounded-lg"
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, column.id)}
              >
                {/* Column Header */}
                <div className={`p-4 rounded-t-lg ${column.bgColor}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center">
                      <div
                        className={`w-3 h-3 rounded-full ${column.color} ms-2`}
                      ></div>
                      <h3 className="font-semibold text-foreground dark:text-muted-foreground">
                        {column.title}
                      </h3>
                    </div>
                    <span className="bg-card px-2 py-1 rounded-full text-sm font-medium text-muted-foreground">
                      {columnTasks.length}
                    </span>
                  </div>
                </div>

                {/* Tasks */}
                <div className="flex-1 p-2 space-y-2 overflow-y-auto max-h-[calc(100vh-280px)]">
                  {columnTasks.map((task) => (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => handleDragStart(e, task)}
                    className={`bg-card rounded-lg shadow-sm border-l-4 ${getPriorityColor(task.priority)} p-4 cursor-move hover:shadow-md transition-shadow ${
                      draggedTask?.id === task.id ? "opacity-50" : ""
                    }`}
                  >
                    {/* Task Title */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <Link
                        to={inRecordCompany(`/tasks/${task.id}`, task.companyId)}
                        className="font-medium text-foreground hover:text-primary block min-w-0"
                      >
                        {task.title}
                      </Link>
                      <CompanyTag name={task.companyName} className="shrink-0" />
                    </div>

                    {/* Task Description */}
                    {task.description && (
                      <p className="text-sm text-muted-foreground mb-3 line-clamp-2">
                        {task.description}
                      </p>
                    )}

                    {/* Priority & Due Date */}
                    <div className="flex items-center justify-between mb-3">
                      {getPriorityBadge(task.priority)}
                      {task.dueDate && (
                        <span
                          className={`text-xs flex items-center ${isOverdue(task.dueDate, task.status) ? "text-destructive dark:text-destructive" : "text-muted-foreground"}`}
                        >
                          <CalendarIcon className="h-3 w-3 ms-1" />
                          {new Date(task.dueDate).toLocaleDateString("ar-EG")}
                        </span>
                      )}
                    </div>

                    {/* Subtasks Progress */}
                    {task.subtasksCount > 0 && (
                      <div className="mb-3">
                        <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                          <span>المهام الفرعية</span>
                          <span>
                            {task.completedSubtasks}/{task.subtasksCount}
                          </span>
                        </div>
                        <div className="w-full bg-muted dark:bg-muted rounded-full h-1.5">
                          <div
                            className="bg-primary dark:bg-primary h-1.5 rounded-full"
                            style={{
                              width: `${(task.completedSubtasks / task.subtasksCount) * 100}%`,
                            }}
                          ></div>
                        </div>
                      </div>
                    )}

                    {/* Footer */}
                    <div className="flex items-center justify-between pt-2 border-t border-border dark:border-border">
                      {/* Assigned User */}
                      <div className="flex items-center">
                        {task.assignee?.avatar ? (
                          <img
                            src={task.assignee.avatar}
                            alt=""
                            className="h-6 w-6 rounded-full"
                          />
                        ) : (
                          <UserCircleIcon className="h-6 w-6 text-muted-foreground/80" />
                        )}
                        <span className="text-xs text-muted-foreground me-1">
                          {task.assignee?.firstName}
                        </span>
                      </div>

                      {/* Meta Info */}
                      <div className="flex items-center space-x-2 space-x-reverse">
                        {task.commentsCount > 0 && (
                          <span className="flex items-center text-xs text-muted-foreground/80">
                            <ChatBubbleLeftIcon className="h-4 w-4 ms-1" />
                            {task.commentsCount}
                          </span>
                        )}
                        {task.attachmentsCount > 0 && (
                          <span className="flex items-center text-xs text-muted-foreground/80">
                            <PaperClipIcon className="h-4 w-4 ms-1" />
                            {task.attachmentsCount}
                          </span>
                        )}
                        {/* Timer Button */}
                        {column.id !== "COMPLETED" &&
                          column.id !== "CANCELLED" &&
                          (isManagerInCompany(user, task.companyId) || task.assignee?.id === user?.id || runningTimer?.taskId === task.id) && (
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                if (runningTimer?.taskId === task.id) {
                                  stopTimer();
                                } else if (!runningTimer) {
                                  startTimer(task);
                                }
                              }}
                              className={`p-1 rounded ${
                                runningTimer?.taskId === task.id
                                  ? "bg-success/10 text-success dark:text-success"
                                  : "hover:bg-muted text-muted-foreground/80"
                              }`}
                              title={
                                runningTimer?.taskId === task.id
                                  ? "إيقاف المؤقت"
                                  : "بدء المؤقت"
                              }
                            >
                              {runningTimer?.taskId === task.id ? (
                                <StopIcon className="h-4 w-4" />
                              ) : (
                                <PlayIcon className="h-4 w-4" />
                              )}
                            </button>
                          )}
                      </div>
                    </div>
                  </div>
                ))}

                {/* Empty State */}
                {columnTasks.length === 0 && (
                  <div className="text-center py-8 text-muted-foreground/80">
                    <p className="text-sm">لا توجد مهام</p>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>

    {taskGate.deliveryGateTask && (
      <DeliveryGateModal
        isOpen
        onClose={() => taskGate.setDeliveryGateTask(null)}
        task={taskGate.deliveryGateTask}
        onSubmit={taskGate.handleDeliverySubmit}
        isSubmitting={taskGate.isSubmittingGate}
      />
    )}
  </div>
);
};

export default KanbanBoard;
