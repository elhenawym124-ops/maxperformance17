import { useRef, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import { toast } from "sonner";
import i18n from "../../../i18n";
import type { WorkCompanies } from "../../../hooks/useWorkCompanies";
import { companyHeaders } from "../../../services/companyApi";
import { tToast } from "../../../utils/i18n-toast";
import { buildApiUrl } from "../../../utils/urlHelper";
import {
  matchesUnifiedFilter,
  type UnifiedTaskFilters,
} from "../../../components/tasks/taskFilterEngine";
import type { PresetProjectTemplate } from "../components/taskPresetTemplates";
import type {
  Project,
  ProjectDraft,
  RecurringTaskConfig,
  Task,
  TaskDraft,
  TaskFiltersState,
  TaskSortBy,
} from "../types";
import {
  fetchAllCompanyTasksForExport,
  tagProject,
  tagTask,
  type TargetCompany,
} from "./companyTasks";
import { getPriorityText, getStatusText, toCsvCell, toLocalDay } from "./helpers";
import { createInitialTaskDraft, normalizeTaskStatus } from "./types";

export const EMPTY_PROJECT_DRAFT: ProjectDraft = {
  name: "",
  description: "",
  priority: "medium",
  startDate: "",
  endDate: "",
  budget: 0,
  managerId: "",
  teamMembers: [],
  tags: [],
};

export const EMPTY_RECURRING_CONFIG: RecurringTaskConfig = {
  enabled: false,
  frequency: "weekly",
  interval: 1,
  daysOfWeek: [],
  dayOfMonth: 1,
  endType: "never",
  endDate: "",
  endCount: 10,
};

export interface UseTaskActionsOptions {
  isMultiCompany: boolean;
  work: WorkCompanies;
  targets: TargetCompany[];
  activeUserId: string | null;
  activeUserName: string;
  getAccessToken: () => string | null;
  findTaskById: (taskId: string) => Task | undefined;
  projects: Project[];
  selectedProject: Project | null;
  selectedTask: Task | null;
  editingTask: Task | null;
  editingProject: Project | null;
  newTask: TaskDraft;
  newProject: ProjectDraft;
  recurringConfig: RecurringTaskConfig;
  createTaskCompanyId: string;
  createProjectCompanyId: string;
  selectedTasks: string[];
  safeTasks: Task[];
  filteredAndSortedTasks: Task[];
  unifiedFilters: UnifiedTaskFilters;
  filters: TaskFiltersState;
  hideCompleted: boolean;
  sortBy: TaskSortBy;
  sortOrder: "asc" | "desc";
  serverTotalPages: number;
  serverTotalTasks: number;
  companyTotalsRef: MutableRefObject<Record<string, number>>;
  buildTaskListPath: (page: number, limit: number) => string;
  canApproveTask: (task: Pick<Task, "companyId" | "createdBy">) => boolean;
  requestConfirm: (message: string, onConfirm: () => void) => void;
  reloadAfterChange: () => Promise<void>;
  fetchProjects: () => Promise<void>;
  closeEditModal: () => void;
  handleOpenProjectWorkspace: (proj: Project) => void;
  setDeliveryGateTask: (task: Task | null) => void;
  formatDate: (date: string) => string;
  setSelectedTask: Dispatch<SetStateAction<Task | null>>;
  setShowTaskModal: Dispatch<SetStateAction<boolean>>;
  setShowCreateTaskModal: Dispatch<SetStateAction<boolean>>;
  setNewTask: Dispatch<SetStateAction<TaskDraft>>;
  setRecurringConfig: Dispatch<SetStateAction<RecurringTaskConfig>>;
  setShowCreateProjectModal: Dispatch<SetStateAction<boolean>>;
  setNewProject: Dispatch<SetStateAction<ProjectDraft>>;
  setEditingProject: Dispatch<SetStateAction<Project | null>>;
  setShowEditProjectModal: Dispatch<SetStateAction<boolean>>;
  setSelectedProject: Dispatch<SetStateAction<Project | null>>;
  setShowProjectModal: Dispatch<SetStateAction<boolean>>;
  setSelectedTasks: Dispatch<SetStateAction<string[]>>;
}

export function useTaskActions(opts: UseTaskActionsOptions) {
  const {
    isMultiCompany,
    work,
    targets,
    activeUserId,
    activeUserName,
    getAccessToken,
    findTaskById,
    projects,
    selectedProject,
    selectedTask,
    editingTask,
    editingProject,
    newTask,
    newProject,
    recurringConfig,
    createTaskCompanyId,
    createProjectCompanyId,
    selectedTasks,
    safeTasks,
    filteredAndSortedTasks,
    unifiedFilters,
    filters,
    hideCompleted,
    sortBy,
    sortOrder,
    serverTotalPages,
    serverTotalTasks,
    companyTotalsRef,
    buildTaskListPath,
    canApproveTask,
    requestConfirm,
    reloadAfterChange,
    fetchProjects,
    closeEditModal,
    handleOpenProjectWorkspace,
    setDeliveryGateTask,
    formatDate,
    setSelectedTask,
    setShowTaskModal,
    setShowCreateTaskModal,
    setNewTask,
    setRecurringConfig,
    setShowCreateProjectModal,
    setNewProject,
    setEditingProject,
    setShowEditProjectModal,
    setSelectedProject,
    setShowProjectModal,
    setSelectedTasks,
  } = opts;

  const isCreatingTaskRef = useRef(false);

  const handleApplyPresetTemplate = async (template: PresetProjectTemplate) => {
    if (isMultiCompany && work.shown.length !== 1) {
      toast.error("اختر شركة واحدة أولاً");
      return;
    }
    const target = isMultiCompany ? work.shown[0] : undefined;
    const companyId = target?.id;
    try {
      const token = getAccessToken();
      if (!token) return;

      const projRes = await fetch(buildApiUrl("projects"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify({
          name: template.title,
          description: template.description,
          priority: "high",
          tags: [template.categoryName],
        }),
      });

      const projData = await projRes.json();
      const createdProject = projData.data;
      const createdProjectId = createdProject?.id;

      if (!createdProjectId) {
        toast.error(projData.error || "فشل إنشاء المشروع من القالب");
        return;
      }

      let createdCount = 0;
      for (const [index, t] of template.tasks.entries()) {
        // One step a day, so the plan does not become late all at once tomorrow.
        const dueDate = new Date();
        dueDate.setDate(dueDate.getDate() + index + 1);

        const taskRes = await fetch(buildApiUrl("tasks"), {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
          body: JSON.stringify({
            title: t.title,
            description: t.description,
            priority: t.priority,
            estimatedHours: t.estimatedHours,
            tags: t.tags,
            projectId: createdProjectId,
            dueDate: toLocalDay(dueDate),
          }),
        });
        if (taskRes.ok) createdCount++;
      }

      const summary = `تم إنشاء مشروع «${template.title}» و ${createdCount} من ${template.tasks.length} مهام`;
      if (createdCount === template.tasks.length) toast.success(summary);
      else toast.warning(summary);

      await fetchProjects();
      handleOpenProjectWorkspace(tagProject(createdProject, companyId, target?.name));
    } catch (err) {
      console.error("Error applying preset template:", err);
      toast.error("حدث خطأ أثناء تطبيق القالب");
    }
  };

  const createTask = async () => {
    if (isCreatingTaskRef.current) return;
    const companyId = isMultiCompany ? createTaskCompanyId : undefined;
    if (isMultiCompany && !companyId) {
      toast.error("يرجى اختيار الشركة");
      return;
    }
    isCreatingTaskRef.current = true;
    try {
      const token = getAccessToken();
      if (!token) {
        tToast.error("tasks.login_login_2098");
        return;
      }

      const payload = {
        ...newTask,
        isRecurring: Boolean(recurringConfig?.enabled),
        recurringRule: recurringConfig?.enabled
          ? JSON.stringify(recurringConfig)
          : null,
      };

      const response = await fetch(buildApiUrl("tasks"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        toast.error(
          data.message ||
            data.error ||
            `فشل في إنشاء المهمة (${response.status})`,
        );
        return;
      }

      if (data.success) {
        await reloadAfterChange();
        setShowCreateTaskModal(false);
        setNewTask(createInitialTaskDraft(activeUserId || "", activeUserName));
        setRecurringConfig(EMPTY_RECURRING_CONFIG);
        tToast.success("tasks.success_create_7c46");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_6bd6"));
      }
    } catch {
      tToast.error("tasks.failed_create_608b");
    } finally {
      isCreatingTaskRef.current = false;
    }
  };

  const updateTaskStatus = async (
    taskId: string,
    status: string,
    progress?: number,
    explicitCompanyId?: string,
  ): Promise<boolean> => {
    const task = findTaskById(taskId);
    const companyId = explicitCompanyId ?? task?.companyId;
    const companyName = task?.companyName;
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`tasks/${taskId}/status`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify({ status, progress }),
      });

      const data = await response.json();
      if (data.success) {
        await reloadAfterChange();
        if (selectedTask && selectedTask.id === taskId) {
          setSelectedTask(tagTask(data.data, companyId, companyName));
        }
        toast.success(data.message || i18n.t("tasks.success_update_ea66"));
        return true;
      }

      // The task needs its delivery details first: open the form that collects them.
      if (data.missingFields?.length && task?.id === taskId) {
        setShowTaskModal(false);
        setDeliveryGateTask(task);
      } else {
        toast.error(data.error || i18n.t("tasks.failed_update_0068"));
      }
    } catch {
      tToast.error("tasks.failed_update_0068");
    }
    return false;
  };

  const createProject = async () => {
    const companyId = isMultiCompany ? createProjectCompanyId : undefined;
    if (isMultiCompany && !companyId) {
      toast.error("يرجى اختيار الشركة");
      return;
    }
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl("projects"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify(newProject),
      });

      const data = await response.json();
      if (data.success) {
        void fetchProjects();
        setShowCreateProjectModal(false);
        setNewProject(EMPTY_PROJECT_DRAFT);
        tToast.success("tasks.success_create_2cab");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_8d05"));
      }
    } catch {
      tToast.error("tasks.failed_create_19dc");
    }
  };

  const updateTask = async () => {
    const task = editingTask;
    if (!task) return;
    const companyId = task.companyId;
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`tasks/${task.id}`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify({
          projectId: task.projectId || null,
          title: task.title,
          description: task.description,
          aiDescription: task.aiDescription,
          acceptanceCriteria: task.acceptanceCriteria,
          pageUrl: task.pageUrl,
          priority: task.priority,
          type: task.type,
          assignedTo: task.assignedTo,
          dueDate: task.dueDate || null,
          startDate: task.startDate || null,
          estimatedHours: task.estimatedHours,
          progress: task.progress,
          tags: task.tags,
          categoryId: task.categoryId || null,
          goalId: task.goalId || null,
          measurementType: task.measurementType,
          metricUnit: task.metricUnit || null,
          metricTargetValue: task.metricTargetValue,
          metricCurrentValue: task.metricCurrentValue,
          isRecurring: task.isRecurring,
          recurringRule: task.recurringRule,
        }),
      });

      const data = await response.json();
      if (data.success) {
        closeEditModal();
        if (
          normalizeTaskStatus(task.status) !==
          normalizeTaskStatus(data.data?.status)
        ) {
          await updateTaskStatus(task.id, task.status, undefined, companyId);
          return;
        }
        await reloadAfterChange();
        tToast.success("tasks.success_update_b5ad");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_3840"));
      }
    } catch {
      tToast.error("tasks.failed_update_c51e");
    }
  };

  const duplicateTask = async (task: Task) => {
    const companyId = task.companyId;
    try {
      const token = getAccessToken();
      if (!token) {
        tToast.error("tasks.login_login_2098");
        return;
      }

      const response = await fetch(buildApiUrl("tasks"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify({
          projectId: task.projectId,
          categoryId: task.categoryId,
          goalId: task.goalId,
          title: `${task.title} (نسخة)`,
          description: task.description,
          priority: task.priority,
          type: task.type,
          assignedTo: task.assignedTo,
          dueDate: task.dueDate,
          startDate: task.startDate,
          estimatedHours: task.estimatedHours,
          tags: task.tags,
          measurementType: task.measurementType,
          metricUnit: task.metricUnit,
          metricTargetValue: task.metricTargetValue,
          metricCurrentValue: task.metricCurrentValue,
        }),
      });

      const data = await response.json();
      if (data.success) {
        await reloadAfterChange();
        tToast.success("tasks.msg_178a");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_bbd2"));
      }
    } catch {
      tToast.error("tasks.msg_56ed");
    }
  };

  const deleteTask = async (taskId: string) => {
    const task = findTaskById(taskId);
    const companyId = task?.companyId;
    const stopsSeries =
      task?.isRecurring && !["completed", "cancelled"].includes(task.status);
    const question = stopsSeries
      ? "هذه مهمة متكررة. حذفها يوقف تكرارها. هل تريد الحذف؟"
      : "هل أنت متأكد من حذف هذه المهمة؟";
    requestConfirm(question, async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(buildApiUrl(`tasks/${taskId}`), {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
        });

        const data = await response.json();
        if (data.success) {
          await reloadAfterChange();
          setShowTaskModal(false);
          setSelectedTask(null);
          tToast.success("tasks.success_delete_04cd");
        } else {
          toast.error(data.error || i18n.t("tasks.msg_f06f"));
        }
      } catch {
        tToast.error("tasks.failed_delete_6cbf");
      }
    });
  };

  const updateProject = async () => {
    const project = editingProject;
    if (!project) return;
    const companyId = project.companyId;
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`projects/${project.id}`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(companyId),
        },
        body: JSON.stringify(project),
      });

      const data = await response.json();
      if (data.success) {
        void fetchProjects();
        setShowEditProjectModal(false);
        setEditingProject(null);
        tToast.success("tasks.success_update_2a08");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_199a"));
      }
    } catch {
      tToast.error("tasks.failed_update_f0bf");
    }
  };

  const deleteProject = async (projectId: string) => {
    const project = [...projects, selectedProject].find(
      (p): p is Project => Boolean(p && p.id === projectId),
    );
    const companyId = project?.companyId;
    requestConfirm("هل أنت متأكد من حذف هذا المشروع؟", async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(buildApiUrl(`projects/${projectId}`), {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
        });

        const data = await response.json();
        if (data.success) {
          void fetchProjects();
          setShowProjectModal(false);
          setSelectedProject(null);
          tToast.success("tasks.success_delete_7093");
        } else {
          toast.error(data.error || i18n.t("tasks.msg_34d5"));
        }
      } catch {
        tToast.error("tasks.failed_delete_09e9");
      }
    });
  };

  const snapshotSelected = () =>
    selectedTasks.map((id) => {
      const task = findTaskById(id);
      return {
        id,
        companyId: task?.companyId,
        companyName: task?.companyName,
        createdBy: task?.createdBy || "",
      };
    });

  const runBulk = async (
    items: Array<{ id: string; companyId?: string; companyName?: string }>,
    successKey: string,
    send: (id: string, companyId?: string) => Promise<Response>,
  ) => {
    const failed: string[] = [];
    const failedCompanies = new Set<string>();
    let firstError = "";
    for (const item of items) {
      try {
        const response = await send(item.id, item.companyId);
        const data = await response.json();
        if (data.success) continue;
        firstError = firstError || data.error;
      } catch {
        firstError = firstError || "تعذر الاتصال بالخادم";
      }
      failed.push(item.id);
      if (item.companyName) failedCompanies.add(item.companyName);
    }

    await reloadAfterChange();
    setSelectedTasks(failed);
    const done = items.length - failed.length;
    if (done > 0) toast.success(i18n.t(successKey, { length: done }));
    if (failed.length > 0) {
      const companySuffix =
        failedCompanies.size > 0 ? ` (${[...failedCompanies].join("، ")})` : "";
      toast.error(
        `تعذر تنفيذ الإجراء على ${failed.length} مهمة${companySuffix}: ${firstError}`,
      );
    }
  };

  const handleBulkStatusChange = async (newStatus: string) => {
    if (selectedTasks.length === 0) return;
    const token = getAccessToken();
    const isCompletedAction = String(newStatus).toLowerCase() === "completed";
    const items = snapshotSelected();
    const itemsToProcess = isCompletedAction
      ? items.filter((item) => canApproveTask(item))
      : items;
    if (itemsToProcess.length === 0) return;

    await runBulk(
      itemsToProcess,
      "tasks.success_update_selectedTaskslength_task_4e85",
      (taskId, companyId) =>
        fetch(buildApiUrl(`tasks/${taskId}/status`), {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...companyHeaders(companyId),
          },
          body: JSON.stringify({ status: newStatus }),
        }),
    );
  };

  const handleBulkDelete = async () => {
    if (selectedTasks.length === 0) return;
    const items = snapshotSelected();
    requestConfirm(`هل أنت متأكد من حذف ${items.length} مهمة؟`, async () => {
      const token = getAccessToken();
      await runBulk(
        items,
        "tasks.success_delete_selectedTaskslength_task_9484",
        (taskId, companyId) =>
          fetch(buildApiUrl(`tasks/${taskId}`), {
            method: "DELETE",
            headers: {
              Authorization: `Bearer ${token}`,
              ...companyHeaders(companyId),
            },
          }),
      );
    });
  };

  const exportToCSV = async () => {
    let exportedTasks = filteredAndSortedTasks;
    const needsFullFetch =
      serverTotalPages > 1 ||
      (isMultiCompany && targets.length > 1 && serverTotalTasks > safeTasks.length);
    if (needsFullFetch) {
      try {
        const token = getAccessToken() || "";
        const all = await fetchAllCompanyTasksForExport({
          targets,
          buildPath: buildTaskListPath,
          companyTotals: companyTotalsRef.current,
          fallbackTotal: serverTotalTasks,
          sortBy,
          sortOrder,
          token,
        });
        exportedTasks = isMultiCompany
          ? all.filter((task) => {
              if (!matchesUnifiedFilter(task, unifiedFilters)) return false;
              const taskStatus = task.status?.toLowerCase();
              if (
                hideCompleted &&
                (!unifiedFilters.status || unifiedFilters.status === "all") &&
                !filters.status &&
                (taskStatus === "completed" || taskStatus === "cancelled")
              ) {
                return false;
              }
              return true;
            })
          : all;
      } catch {
        toast.error("تعذر تصدير كل المهام. حاول مرة أخرى.");
        return;
      }
    }

    const baseHeaders = [
      "العنوان",
      "الوصف",
      "المشروع",
      "المسؤول",
      "الحالة",
      "الأولوية",
      "التقدم",
      "تاريخ الاستحقاق",
    ];
    const headers = isMultiCompany ? ["الشركة", ...baseHeaders] : baseHeaders;
    const rows = exportedTasks.map((task) => {
      const baseRow = [
        task.title,
        task.description,
        task.projectName,
        task.assignedToName,
        getStatusText(task.status),
        getPriorityText(task.priority),
        `${task.progress}%`,
        task.dueDate ? formatDate(task.dueDate) : "غير محدد",
      ];
      return isMultiCompany ? [task.companyName || "", ...baseRow] : baseRow;
    });

    const csvContent =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(toCsvCell).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `tasks_${toLocalDay()}.csv`;
    link.click();
  };

  return {
    handleApplyPresetTemplate,
    createTask,
    updateTaskStatus,
    createProject,
    updateTask,
    duplicateTask,
    deleteTask,
    updateProject,
    deleteProject,
    handleBulkStatusChange,
    handleBulkDelete,
    exportToCSV,
  };
}
