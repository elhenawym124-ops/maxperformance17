import React, { useState, useEffect, useRef, useMemo } from "react";
import { toast } from "sonner";
import i18n from "../../../i18n";
import { tToast } from "../../../utils/i18n-toast";
import { buildApiUrl } from "../../../utils/urlHelper";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useCurrency } from "../../../hooks/useCurrency";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { tokenManager } from "../../../utils/tokenManager";
import {
  UnifiedTaskFilters,
  parseUnifiedFiltersFromUrl,
  matchesUnifiedFilter,
} from "../../../components/tasks/taskFilterEngine";
import type { PresetProjectTemplate } from "../components/taskPresetTemplates";
import type {
  Project,
  ProjectDraft,
  RecurringTaskConfig,
  Task,
  TaskCategory,
  TaskDraft,
  TaskFiltersState,
  TaskPageTab,
  TaskScopeFilter,
  TaskSortBy,
  TaskTemplate,
  TaskUser,
  CategoryDraft,
  GoalOption,
  TaskViewMode,
  TaskQuickFilter,
} from "../types";
import {
  DEFAULT_TASK_WORKSPACE_SETTINGS,
  loadTaskWorkspaceSettings,
  saveTaskWorkspaceSettings,
} from "../taskWorkspaceSettings";
import type { TaskWorkspaceSettings } from "../taskWorkspaceSettings";
import {
  TASK_PAGE_ROUTES,
  getTaskPageTabFromPathname,
  ensureArray,
  normalizeTask,
  normalizeProject,
  normalizeTaskStatus,
  createInitialTaskDraft,
} from "./types";
import { useTaskGateModals } from "../components/task-table/useTaskGateModals";
import {
  isOverdue,
  toLocalDay,
  toCsvCell,
  getStatusText,
  getPriorityText,
  computeTaskStats,
  type ServerTaskStatsPayload,
} from "./helpers";

const getAccessToken = (): string | null => tokenManager.getAccessToken();

export function useTasksPageController(embeddedInModal?: boolean) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { formatPrice } = useCurrency();
  const { formatDate } = useDateFormat();
  const [modalActiveTab, setModalActiveTab] = useState<TaskPageTab>("tasks");
  const activeTab = embeddedInModal
    ? modalActiveTab
    : getTaskPageTabFromPathname(location.pathname);

  const activeCompanyId =
    user?.companyId ||
    user?.company?.id ||
    user?.companies?.find((c) => c.isCurrent)?.id ||
    user?.companies?.[0]?.id ||
    (typeof window !== "undefined" ? localStorage.getItem("companyId") : null) ||
    null;
  const activeUserId = user?.id ? String(user.id) : null;
  const activeUserName = `${user?.firstName || ""} ${user?.lastName || ""}`.trim();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const latestTodayRequestRef = useRef(0);
  const [projects, setProjects] = useState<Project[]>([]);
  const [goals, setGoals] = useState<GoalOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [workspaceSettings, setWorkspaceSettings] =
    useState<TaskWorkspaceSettings>(DEFAULT_TASK_WORKSPACE_SETTINGS);
  const [viewMode, setViewMode] = useState<TaskViewMode>("grouped");
  const [quickFilter, setQuickFilter] = useState<TaskQuickFilter>("all");
  const [isTodayStripOpen, setIsTodayStripOpen] = useState(false);
  const [isGoalsStripOpen, setIsGoalsStripOpen] = useState(false);
  const [activeProjectWorkspace, setActiveProjectWorkspace] =
    useState<Project | null>(null);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showCreateTaskModal, setShowCreateTaskModal] = useState(false);
  const [showCreateGoalModal, setShowCreateGoalModal] = useState(false);
  const [filters, setFilters] = useState<TaskFiltersState>({
    projectId: "",
    categoryId: "",
    status: "",
    priority: "",
    assignedTo: "",
    dueDateFrom: "",
    dueDateTo: "",
  });
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTaskFilters>(() =>
    parseUnifiedFiltersFromUrl(
      typeof window !== "undefined" ? window.location.search : ""
    )
  );
  const [taskFilter, setTaskFilter] = useState<TaskScopeFilter>("all");
  const [hideCompleted, setHideCompleted] = useState(true);

  // New features states
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<TaskSortBy>("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [serverTotalTasks, setServerTotalTasks] = useState(0);
  const [serverStats, setServerStats] = useState<ServerTaskStatsPayload | null>(null);
  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);
  const latestTasksRequestRef = useRef(0);
  const isCreatingTaskRef = useRef(false);

  // Users state
  const [users, setUsers] = useState<TaskUser[]>([]);

  // Project modals
  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [showProjectModal, setShowProjectModal] = useState(false);

  // Edit states
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showEditTaskModal, setShowEditTaskModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [showEditProjectModal, setShowEditProjectModal] = useState(false);

  // Categories states
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<TaskCategory | null>(
    null
  );
  const [newCategory, setNewCategory] = useState<CategoryDraft>({
    name: "",
    description: "",
    color: "var(--color-primary)",
  });

  // Filter sidebar state
  const [showFilterSidebar, setShowFilterSidebar] = useState(false);
  const bulkActionsRef = useRef<HTMLDivElement | null>(null);
  const [confirmState, setConfirmState] = useState<{
    show: boolean;
    message: string;
    onConfirm: () => void;
  }>({ show: false, message: "", onConfirm: () => {} });

  const requestConfirm = (message: string, onConfirm: () => void) => {
    setConfirmState({ show: true, message, onConfirm });
  };

  const [newProject, setNewProject] = useState<ProjectDraft>({
    name: "",
    description: "",
    priority: "medium" as "low" | "medium" | "high",
    startDate: "",
    endDate: "",
    budget: 0,
    managerId: "",
    teamMembers: [] as string[],
    tags: [] as string[],
  });

  const [newTask, setNewTask] = useState<TaskDraft>(() =>
    createInitialTaskDraft(activeUserId || "", activeUserName)
  );

  // Recurring task state
  const [recurringConfig, setRecurringConfig] = useState<RecurringTaskConfig>({
    enabled: false,
    frequency: "weekly" as "daily" | "weekly" | "monthly" | "yearly",
    interval: 1,
    daysOfWeek: [] as number[],
    dayOfMonth: 1,
    endType: "never" as "never" | "date" | "count",
    endDate: "",
    endCount: 10,
  });

  // Templates state
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const previousCompanyIdRef = useRef<string | null>(null);
  const canManageIntegrations = [
    "OWNER",
    "COMPANY_ADMIN",
    "SUPER_ADMIN",
  ].includes(user?.role || "");
  const isManagerOrAdmin = [
    "SUPER_ADMIN",
    "COMPANY_ADMIN",
    "OWNER",
    "MANAGER",
  ].includes(user?.role || "");

  useEffect(() => {
    if (activeTab === "integrations" && !canManageIntegrations) {
      if (embeddedInModal) {
        setModalActiveTab("tasks");
        return;
      }
      navigate(TASK_PAGE_ROUTES.tasks, { replace: true });
    }
  }, [activeTab, canManageIntegrations, navigate, embeddedInModal]);

  useEffect(() => {
    const handler = setTimeout(
      () => setDebouncedSearch(searchQuery.trim()),
      300
    );
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const applyWorkspaceSettings = (settings: TaskWorkspaceSettings) => {
    setWorkspaceSettings(settings);
    setTaskFilter(settings.defaultScope);
    setSortBy(settings.defaultSortBy);
    setSortOrder(settings.defaultSortOrder);
    setItemsPerPage(settings.pageSize);
    setHideCompleted(settings.hideCompletedByDefault);
    if (settings.viewMode) {
      setViewMode(settings.viewMode);
    }
    setCurrentPage(1);
  };

  useEffect(() => {
    const nextSettings = loadTaskWorkspaceSettings(
      typeof window !== "undefined" ? window.localStorage : null,
      activeCompanyId,
      activeUserId
    );

    applyWorkspaceSettings(nextSettings);
  }, [activeCompanyId, activeUserId]);

  const handleViewModeChange = (nextMode: TaskViewMode | "kanban") => {
    if (nextMode === "kanban") {
      navigate("/tasks/kanban");
      return;
    }
    setViewMode(nextMode);
    const updatedSettings: TaskWorkspaceSettings = {
      ...workspaceSettings,
      viewMode: nextMode,
    };
    saveTaskWorkspaceSettings(
      typeof window !== "undefined" ? window.localStorage : null,
      activeCompanyId,
      activeUserId,
      updatedSettings
    );
    setWorkspaceSettings(updatedSettings);
  };

  // Sync active project workspace from URL search params (?projectId=...)
  const urlParams = new URLSearchParams(location.search);
  const workspaceProjectId = urlParams.get("projectId") || urlParams.get("project");
  useEffect(() => {
    const pid = workspaceProjectId;
    if (pid && projects.length > 0) {
      const match = projects.find((p) => p.id === pid);
      if (match) {
        setActiveProjectWorkspace(match);
      }
    } else if (!pid && activeProjectWorkspace) {
      setActiveProjectWorkspace(null);
    }
  }, [location.search, projects]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenProjectWorkspace = (proj: Project) => {
    setActiveProjectWorkspace(proj);
    const params = new URLSearchParams(location.search);
    params.set("projectId", proj.id);
    navigate(
      { pathname: location.pathname, search: `?${params.toString()}` },
      { replace: false }
    );
  };

  const handleCloseProjectWorkspace = () => {
    setActiveProjectWorkspace(null);
    const params = new URLSearchParams(location.search);
    params.delete("projectId");
    params.delete("project");
    const nextSearch = params.toString() ? `?${params.toString()}` : "";
    navigate(
      { pathname: location.pathname, search: nextSearch },
      { replace: true }
    );
  };

  const handleApplyPresetTemplate = async (template: PresetProjectTemplate) => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const projRes = await fetch(buildApiUrl("projects"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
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
      handleOpenProjectWorkspace(createdProject);
    } catch (err) {
      console.error("Error applying preset template:", err);
      toast.error("حدث خطأ أثناء تطبيق القالب");
    }
  };

  const closeEditModal = () => {
    setShowEditTaskModal(false);
    setEditingTask(null);
    const params = new URLSearchParams(location.search);
    if (params.has("edit")) {
      params.delete("edit");
      const nextSearch = params.toString() ? `?${params.toString()}` : "";
      navigate(
        { pathname: location.pathname, search: nextSearch },
        { replace: true }
      );
    }
  };

  const fetchTemplates = async () => {
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl("tasks/templates"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await response.json()) as {
        success?: boolean;
        data?: TaskTemplate[];
      };
      if (data.success) {
        setTemplates(data.data || []);
      }
    } catch (error) {
      // Silent fail
    }
  };

  const applyTemplate = (template: TaskTemplate) => {
    setNewTask((draft) => ({
      ...draft,
      title: template.name,
      description: template.description || "",
      priority: normalizeTaskStatus(
        template.defaultPriority || "medium"
      ) as TaskDraft["priority"],
      estimatedHours: template.estimatedHours || 0,
      tags: template.tags || [],
    }));
    setShowTemplateSelector(false);
  };

  // Other pages open the create form through navigation state (calendar, board, templates).
  useEffect(() => {
    const state = location.state as
      | { openCreateModal?: boolean; template?: TaskTemplate }
      | null;
    if (!state?.openCreateModal) return;
    if (state.template) applyTemplate(state.template);
    setShowCreateTaskModal(true);
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null }
    );
  }, [location.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchUsers = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await fetch(buildApiUrl("tasks/company-users"), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        console.error("Error fetching company users:", {
          status: response.status,
          code: errData?.code,
          message: errData?.message || response.statusText,
        });
        return;
      }

      const data = await response.json();
      if (data.success) {
        setUsers(data.data || []);
        const firstCompanyUser =
          data.data?.find((u: TaskUser) => u.id === activeUserId) || data.data?.[0];
        if (firstCompanyUser) {
          setNewTask((prev) =>
            prev.assignedTo
              ? prev
              : {
                  ...prev,
                  assignedTo: firstCompanyUser.id,
                  assignedToName:
                    firstCompanyUser.name ||
                    `${firstCompanyUser.firstName || ""} ${firstCompanyUser.lastName || ""}`.trim(),
                }
          );
        }
      }
    } catch (error) {
      // Silent fail
    }
  };

  const fetchCategories = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await fetch(buildApiUrl("tasks/categories/list"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setCategories(data.data || []);
        }
      }
    } catch (error) {
      // Silent fail
    }
  };

  const createCategory = async () => {
    try {
      const token = getAccessToken();
      if (!newCategory.name.trim()) {
        tToast.error("tasks.name_required_9466");
        return;
      }

      const response = await fetch(buildApiUrl("tasks/categories"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(newCategory),
      });

      const data = await response.json();
      if (data.success) {
        fetchCategories();
        setShowCategoryModal(false);
        setNewCategory({ name: "", description: "", color: "var(--color-primary)" });
        tToast.success("tasks.success_create_d422");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_cae9"));
      }
    } catch (error) {
      tToast.error("tasks.failed_create_1d0b");
    }
  };

  const updateCategory = async () => {
    if (!editingCategory) return;
    try {
      const token = getAccessToken();
      const response = await fetch(
        buildApiUrl(`tasks/categories/${editingCategory.id}`),
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            name: editingCategory.name,
            description: editingCategory.description,
            color: editingCategory.color,
          }),
        },
      );

      const data = await response.json();
      if (data.success) {
        fetchCategories();
        setEditingCategory(null);
        tToast.success("tasks.success_update_6b8e");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_8581"));
      }
    } catch (error) {
      tToast.error("tasks.failed_update_ef21");
    }
  };

  const deleteCategory = async (categoryId: string) => {
    requestConfirm("هل أنت متأكد من حذف هذا القسم؟", async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(
          buildApiUrl(`tasks/categories/${categoryId}`),
          {
            method: "DELETE",
            headers: { Authorization: `Bearer ${token}` },
          }
        );

        const data = await response.json();
        if (data.success) {
          fetchCategories();
          tToast.success("tasks.success_delete_904a");
        } else {
          toast.error(data.error || i18n.t("tasks.msg_c6d3"));
        }
      } catch (error) {
        tToast.error("tasks.failed_delete_93ed");
      }
    });
  };

  const taskScopePath =
    taskFilter === "my-tasks" || taskFilter === "assigned-by-me"
      ? `tasks/${taskFilter}`
      : "tasks";

  // The path of the current list; the export asks for the same list without pages.
  const buildTaskListPath = (page: number, limit: number) => {
    if (workspaceProjectId) {
      return `tasks?${new URLSearchParams({
        projectId: workspaceProjectId,
        limit: "500",
        sortBy,
        sortOrder,
      })}`;
    }

    const queryParams = buildFilterParams();
    if (
      hideCompleted &&
      !filters.status &&
      (!unifiedFilters.status || unifiedFilters.status === "all")
    ) {
      queryParams.append("excludeCompleted", "true");
    }
    queryParams.append("page", page.toString());
    queryParams.append("limit", limit.toString());
    queryParams.append("sortBy", sortBy);
    queryParams.append("sortOrder", sortOrder);
    return `${taskScopePath}?${queryParams.toString()}`;
  };

  const buildFilterParams = () => {
    const queryParams = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) queryParams.set(key, value);
    });
    const search = unifiedFilters.search || debouncedSearch;
    if (search) queryParams.set("search", search);
    if (unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all") {
      queryParams.set("assignedTo", unifiedFilters.assignedTo);
    }
    if (unifiedFilters.status && unifiedFilters.status !== "all") {
      queryParams.set("status", unifiedFilters.status);
    }
    if (unifiedFilters.priority && unifiedFilters.priority !== "all") {
      queryParams.set("priority", unifiedFilters.priority);
    }
    if (unifiedFilters.dueDateFrom) {
      queryParams.set("dueDateFrom", unifiedFilters.dueDateFrom);
    }
    if (unifiedFilters.dueDateTo) {
      queryParams.set("dueDateTo", unifiedFilters.dueDateTo);
    }
    if (unifiedFilters.tag && unifiedFilters.tag !== "all") {
      queryParams.set("tag", unifiedFilters.tag);
    }
    return queryParams;
  };

  const fetchTasks = async () => {
    // A slow answer to an older filter must not replace the newer list.
    const requestId = ++latestTasksRequestRef.current;
    const isStale = () => requestId !== latestTasksRequestRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const token = getAccessToken();

      if (!token) {
        setLoadError(
          "لم يتم العثور على جلسة تسجيل دخول صالحة. يرجى تسجيل الدخول مجدداً."
        );
        return;
      }

      const response = await fetch(
        buildApiUrl(buildTaskListPath(currentPage, itemsPerPage)),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (isStale()) return;

      if (!response.ok) {
        if (response.status === 401) {
          tToast.error("tasks.expired_session_please_5957");
          setLoadError("انتهت جلستك الحالية. يرجى إعادة تسجيل الدخول.");
        } else {
          tToast.error("tasks.unable_load_tasks_f3df");
          setLoadError(
            "تعذر تحميل المهام مؤقتاً من الخادم. اضغط إعادة المحاولة."
          );
        }
        return;
      }

      const data = await response.json();
      if (isStale() || !data.success) return;

      const nextTasks = ensureArray<Task>(data.data).map(normalizeTask);
      const nextTotalPages = Math.max(1, data.pagination?.totalPages || 1);
      setTasks(nextTasks);
      setServerTotalPages(nextTotalPages);
      setServerTotalTasks(data.pagination?.total ?? nextTasks.length);
      // The last task of the last page was removed: step back instead of showing an empty page.
      if (!workspaceProjectId && currentPage > nextTotalPages) {
        setCurrentPage(nextTotalPages);
      }
    } catch (error) {
      if (isStale()) return;
      tToast.error("tasks.unable_connect_check_ccf9");
      setLoadError(
        "تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى."
      );
    } finally {
      if (!isStale()) setLoading(false);
    }
  };

  const fetchTaskStats = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const queryParams = buildFilterParams();
      if (taskFilter && taskFilter !== "all") {
        queryParams.append("scope", taskFilter);
      }

      const queryString = queryParams.toString();
      const url = queryString
        ? `tasks/dashboard-stats?${queryString}`
        : "tasks/dashboard-stats";

      const response = await fetch(buildApiUrl(url), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (!response.ok) return;

      const data = await response.json();
      if (data.success && data.data?.tasks) {
        setServerStats(data.data.tasks);
      }
    } catch (error) {
      // Keep existing stats on failure
    }
  };

  // Open tasks due today or earlier, whatever page of the list they are on.
  const fetchTodayTasks = async () => {
    const requestId = ++latestTodayRequestRef.current;
    try {
      const token = getAccessToken();
      if (!token) return;
      const response = await fetch(
        buildApiUrl(
          `${taskScopePath}?dueDateTo=${toLocalDay()}&excludeCompleted=true&limit=100&sortBy=dueDate&sortOrder=asc`
        ),
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await response.json();
      if (data.success && requestId === latestTodayRequestRef.current) {
        setTodayTasks(ensureArray<Task>(data.data).map(normalizeTask));
      }
    } catch (error) {
      // The strip still shows what the loaded page holds.
    }
  };

  const reloadAll = async () => {
    await Promise.all([fetchTasks(), fetchTaskStats(), fetchTodayTasks()]);
  };

  // A changed task also changes its project's counters.
  const reloadAfterChange = async () => {
    await Promise.all([reloadAll(), fetchProjects()]);
  };

  const fetchProjects = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await fetch(buildApiUrl("projects"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          tToast.error("tasks.expired_session_please_5957");
        }
        return;
      }

      const data = await response.json();
      if (data.success) {
        setProjects(
          ensureArray<Project>(data.data).map(normalizeProject)
        );
      }
    } catch (error) {
      tToast.error("tasks.unable_load_436e");
    }
  };

  const fetchGoals = async () => {
    try {
      const token = getAccessToken();
      if (!token) return;

      const response = await fetch(buildApiUrl("tasks/goals"), {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (!response.ok) return;

      const data = await response.json();
      if (data.success) {
        setGoals(
          ensureArray<GoalOption>(data.goals || data.data || data.tasks)
        );
      }
    } catch (error) {
      // Silent fail
    }
  };

  const createTask = async () => {
    if (isCreatingTaskRef.current) return;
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
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (!response.ok) {
        toast.error(
          data.message ||
            data.error ||
            `فشل في إنشاء المهمة (${response.status})`
        );
        return;
      }

      if (data.success) {
        await reloadAfterChange();
        setShowCreateTaskModal(false);
        setNewTask(createInitialTaskDraft(activeUserId || "", activeUserName));
        setRecurringConfig({
          enabled: false,
          frequency: "weekly",
          interval: 1,
          daysOfWeek: [],
          dayOfMonth: 1,
          endType: "never",
          endDate: "",
          endCount: 10,
        });
        tToast.success("tasks.success_create_7c46");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_6bd6"));
      }
    } catch (error) {
      tToast.error("tasks.failed_create_608b");
    } finally {
      isCreatingTaskRef.current = false;
    }
  };

  const updateTaskStatus = async (
    taskId: string,
    status: string,
    progress?: number
  ): Promise<boolean> => {
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`tasks/${taskId}/status`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, progress }),
      });

      const data = await response.json();
      if (data.success) {
        await reloadAfterChange();
        if (selectedTask && selectedTask.id === taskId) {
          setSelectedTask(normalizeTask(data.data));
        }
        toast.success(data.message || i18n.t("tasks.success_update_ea66"));
        return true;
      }

      // The task needs its delivery details first: open the form that collects them.
      const task =
        [...safeTasks, ...todayTasks].find((t) => t.id === taskId) || selectedTask;
      if (data.missingFields?.length && task?.id === taskId) {
        setShowTaskModal(false);
        taskGate.setDeliveryGateTask(task);
      } else {
        toast.error(data.error || i18n.t("tasks.failed_update_0068"));
      }
    } catch (error) {
      tToast.error("tasks.failed_update_0068");
    }
    return false;
  };

  const taskGate = useTaskGateModals({
    onReloadTasks: reloadAfterChange,
    updateTaskStatus,
  });

  const createProject = async () => {
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl("projects"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(newProject),
      });

      const data = await response.json();
      if (data.success) {
        fetchProjects();
        setShowCreateProjectModal(false);
        setNewProject({
          name: "",
          description: "",
          priority: "medium",
          startDate: "",
          endDate: "",
          budget: 0,
          managerId: "",
          teamMembers: [],
          tags: [],
        });
        tToast.success("tasks.success_create_2cab");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_8d05"));
      }
    } catch (error) {
      tToast.error("tasks.failed_create_19dc");
    }
  };

  const updateTask = async () => {
    if (!editingTask) return;
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`tasks/${editingTask.id}`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          projectId: editingTask.projectId || null,
          title: editingTask.title,
          description: editingTask.description,
          aiDescription: editingTask.aiDescription,
          acceptanceCriteria: editingTask.acceptanceCriteria,
          pageUrl: editingTask.pageUrl,
          priority: editingTask.priority,
          type: editingTask.type,
          assignedTo: editingTask.assignedTo,
          dueDate: editingTask.dueDate || null,
          startDate: editingTask.startDate || null,
          estimatedHours: editingTask.estimatedHours,
          progress: editingTask.progress,
          tags: editingTask.tags,
          categoryId: editingTask.categoryId || null,
          goalId: editingTask.goalId || null,
          measurementType: editingTask.measurementType,
          metricUnit: editingTask.metricUnit || null,
          metricTargetValue: editingTask.metricTargetValue,
          metricCurrentValue: editingTask.metricCurrentValue,
          isRecurring: editingTask.isRecurring,
          recurringRule: editingTask.recurringRule,
        }),
      });

      const data = await response.json();
      if (data.success) {
        closeEditModal();
        // The status has its own rules on the server, so it is saved on its own.
        if (
          normalizeTaskStatus(editingTask.status) !==
          normalizeTaskStatus(data.data?.status)
        ) {
          await updateTaskStatus(editingTask.id, editingTask.status);
          return;
        }
        await reloadAfterChange();
        tToast.success("tasks.success_update_b5ad");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_3840"));
      }
    } catch (error) {
      tToast.error("tasks.failed_update_c51e");
    }
  };

  const duplicateTask = async (task: Task) => {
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
    } catch (error) {
      tToast.error("tasks.msg_56ed");
    }
  };

  const deleteTask = async (taskId: string) => {
    const task = safeTasks.find((t) => t.id === taskId);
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
          headers: { Authorization: `Bearer ${token}` },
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
      } catch (error) {
        tToast.error("tasks.failed_delete_6cbf");
      }
    });
  };

  const updateProject = async () => {
    if (!editingProject) return;
    try {
      const token = getAccessToken();
      const response = await fetch(
        buildApiUrl(`projects/${editingProject.id}`),
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(editingProject),
        }
      );

      const data = await response.json();
      if (data.success) {
        fetchProjects();
        setShowEditProjectModal(false);
        setEditingProject(null);
        tToast.success("tasks.success_update_2a08");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_199a"));
      }
    } catch (error) {
      tToast.error("tasks.failed_update_f0bf");
    }
  };

  const deleteProject = async (projectId: string) => {
    requestConfirm("هل أنت متأكد من حذف هذا المشروع؟", async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(buildApiUrl(`projects/${projectId}`), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        });

        const data = await response.json();
        if (data.success) {
          fetchProjects();
          setShowProjectModal(false);
          setSelectedProject(null);
          tToast.success("tasks.success_delete_7093");
        } else {
          toast.error(data.error || i18n.t("tasks.msg_34d5"));
        }
      } catch (error) {
        tToast.error("tasks.failed_delete_09e9");
      }
    });
  };

  // Safe tasks
  const safeTasks = ensureArray<Task>(tasks);

  // Filter and sort tasks
  const filteredAndSortedTasks = safeTasks.filter((task) => {
    if (!matchesUnifiedFilter(task, unifiedFilters)) {
      return false;
    }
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
  });

  const quickFilteredTasks = useMemo(() => {
    if (quickFilter === "all") return filteredAndSortedTasks;

    const today = toLocalDay();
    const oneWeekLater = new Date();
    oneWeekLater.setDate(oneWeekLater.getDate() + 7);

    return filteredAndSortedTasks.filter((t) => {
      if (!t.dueDate) {
        return false;
      }

      const dueDay = toLocalDay(t.dueDate);
      if (quickFilter === "today") {
        return dueDay === today;
      }
      if (quickFilter === "week") {
        return dueDay >= today && dueDay <= toLocalDay(oneWeekLater);
      }
      if (quickFilter === "overdue") {
        return isOverdue(t.dueDate, t.status);
      }
      return true;
    });
  }, [filteredAndSortedTasks, quickFilter]);

  const paginatedTasks = quickFilteredTasks;
  const totalPages = serverTotalPages;

  const taskStats = computeTaskStats({
    serverStats,
    safeTasks,
    serverTotalTasks,
    taskFilter,
  });

  const handleSelectAll = () => {
    if (selectedTasks.length === paginatedTasks.length) {
      setSelectedTasks([]);
    } else {
      setSelectedTasks(paginatedTasks.map((t) => t.id));
    }
  };

  const handleSelectTask = (taskId: string) => {
    if (selectedTasks.includes(taskId)) {
      setSelectedTasks(selectedTasks.filter((id) => id !== taskId));
    } else {
      setSelectedTasks([...selectedTasks, taskId]);
    }
  };

  const canBulkApprove =
    isManagerOrAdmin ||
    (selectedTasks.length > 0 &&
      selectedTasks.some((id) => {
        const t = safeTasks.find((task) => task.id === id);
        return t && t.createdBy === activeUserId;
      }));

  const handleBulkStatusChange = async (newStatus: string) => {
    if (selectedTasks.length === 0) return;

    const token = getAccessToken();
    const isCompletedAction =
      String(newStatus).toLowerCase() === "completed";
    const tasksToProcess =
      isCompletedAction && !isManagerOrAdmin
        ? selectedTasks.filter((taskId) => {
            const t = safeTasks.find((task) => task.id === taskId);
            return t && t.createdBy === activeUserId;
          })
        : selectedTasks;

    if (tasksToProcess.length === 0) return;

    await runBulk(tasksToProcess, "tasks.success_update_selectedTaskslength_task_4e85", (taskId) =>
      fetch(buildApiUrl(`tasks/${taskId}/status`), {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      })
    );
  };

  const runBulk = async (
    taskIds: string[],
    successKey: string,
    send: (taskId: string) => Promise<Response>
  ) => {
    const failed: string[] = [];
    let firstError = "";
    for (const taskId of taskIds) {
      try {
        const response = await send(taskId);
        const data = await response.json();
        if (data.success) continue;
        firstError = firstError || data.error;
      } catch (error) {
        firstError = firstError || "تعذر الاتصال بالخادم";
      }
      failed.push(taskId);
    }

    await reloadAfterChange();
    // Whatever failed stays selected, so it can be retried.
    setSelectedTasks(failed);
    const done = taskIds.length - failed.length;
    if (done > 0) toast.success(i18n.t(successKey, { length: done }));
    if (failed.length > 0) {
      toast.error(`تعذر تنفيذ الإجراء على ${failed.length} مهمة: ${firstError}`);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedTasks.length === 0) return;
    requestConfirm(`هل أنت متأكد من حذف ${selectedTasks.length} مهمة؟`, async () => {
      const token = getAccessToken();
      await runBulk(selectedTasks, "tasks.success_delete_selectedTaskslength_task_9484", (taskId) =>
        fetch(buildApiUrl(`tasks/${taskId}`), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token}` },
        })
      );
    });
  };

  const exportToCSV = async () => {
    let exportedTasks = filteredAndSortedTasks;
    if (serverTotalPages > 1) {
      try {
        const response = await fetch(
          buildApiUrl(buildTaskListPath(1, serverTotalTasks)),
          { headers: { Authorization: `Bearer ${getAccessToken()}` } }
        );
        const data = await response.json();
        if (!data.success) throw new Error(data.error);
        exportedTasks = ensureArray<Task>(data.data).map(normalizeTask);
      } catch (error) {
        toast.error("تعذر تصدير كل المهام. حاول مرة أخرى.");
        return;
      }
    }

    const headers = [
      "العنوان",
      "الوصف",
      "المشروع",
      "المسؤول",
      "الحالة",
      "الأولوية",
      "التقدم",
      "تاريخ الاستحقاق",
    ];
    const rows = exportedTasks.map((task) => [
      task.title,
      task.description,
      task.projectName,
      task.assignedToName,
      getStatusText(task.status),
      getPriorityText(task.priority),
      `${task.progress}%`,
      task.dueDate ? formatDate(task.dueDate) : "غير محدد",
    ]);

    const csvContent =
      "\uFEFF" +
      [headers, ...rows].map((row) => row.map(toCsvCell).join(",")).join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `tasks_${toLocalDay()}.csv`;
    link.click();
  };

  const activeFiltersCount = Object.values(filters).filter(Boolean).length;
  const hasCommandState =
    searchQuery.trim().length > 0 ||
    activeFiltersCount > 0 ||
    taskFilter !== "all" ||
    !hideCompleted;
  const selectedTasksCount = selectedTasks.length;
  const operatorHeadline =
    selectedTasksCount > 0
      ? `تم تحديد ${selectedTasksCount} مهمة وجاهزة لإجراء سريع`
      : workspaceSettings.highlightOverdue && taskStats.overdue > 0
        ? `${taskStats.overdue} مهام متأخرة تحتاج متابعة الآن`
        : taskStats.inProgress > 0
          ? `${taskStats.inProgress} مهام قيد التنفيذ على السطح الآن`
          : taskStats.pending > 0
            ? `${taskStats.pending} مهام مفتوحة وجاهزة للبدء`
            : "ابدأ بإضافة مهمة جديدة وبناء سير العمل اليومي";
  const operatorDescription =
    selectedTasksCount > 0
      ? "الإجراءات الجماعية قريبة منك، ويمكنك الإلغاء أو التنفيذ دون الرجوع لأعلى الصفحة."
      : hasCommandState
        ? "العرض الحالي مخصص حسب بحثك وفلاترك، ويمكنك تعديل النتيجة أو إضافة مهمة جديدة فورًا."
        : "القائمة تعرض المهام المفتوحة افتراضيًا، مع وصول سريع للفلاتر والإنشاء والتصدير قرب منطقة التنفيذ.";

  const scrollToBulkActions = () => {
    bulkActionsRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  };

  const saveWorkspacePreferences = (nextSettings: TaskWorkspaceSettings) => {
    const persisted = saveTaskWorkspaceSettings(
      typeof window !== "undefined" ? window.localStorage : null,
      activeCompanyId,
      activeUserId,
      nextSettings
    );

    applyWorkspaceSettings(persisted);
    tToast.success("tasks.success_save_36c3");
  };

  const resetWorkspacePreferences = () => {
    const persisted = saveTaskWorkspaceSettings(
      typeof window !== "undefined" ? window.localStorage : null,
      activeCompanyId,
      activeUserId,
      DEFAULT_TASK_WORKSPACE_SETTINGS
    );

    applyWorkspaceSettings(persisted);
    tToast.success("tasks.msg_c991");
  };

  const setActiveTab = (tab: TaskPageTab) => {
    if (tab === "integrations" && !canManageIntegrations) {
      if (embeddedInModal) {
        setModalActiveTab("tasks");
        return;
      }
      navigate(TASK_PAGE_ROUTES.tasks);
      return;
    }

    if (embeddedInModal) {
      setModalActiveTab(tab);
      return;
    }
    navigate(TASK_PAGE_ROUTES[tab]);
  };

  // URL search ?edit=taskId
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const editTaskId = searchParams.get("edit");
    if (!editTaskId) return;

    const existing = tasks.find((t) => t.id === editTaskId);
    if (existing) {
      // The list reloads in the background; do not wipe what is being typed.
      if (!showEditTaskModal) {
        setEditingTask(existing);
        setShowEditTaskModal(true);
      }
      return;
    }

    const token = getAccessToken();
    if (!token) return;

    fetch(buildApiUrl(`tasks/${editTaskId}`), {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          setEditingTask(normalizeTask(data.data));
          setShowEditTaskModal(true);
        }
      })
      .catch((err) =>
        console.error("Error opening edit modal from URL param:", err)
      );
  }, [location.search, tasks]);

  // Reset currentPage to 1 when filters, scope, quickFilter, or search change
  const isFirstFiltersMountRef = useRef(true);
  useEffect(() => {
    if (isFirstFiltersMountRef.current) {
      isFirstFiltersMountRef.current = false;
      return;
    }
    setCurrentPage(1);
  }, [taskFilter, filters, unifiedFilters, quickFilter, debouncedSearch]);

  // Data refresh on workspace controls
  useEffect(() => {
    if (!activeCompanyId && !getAccessToken()) {
      setLoading(false);
      return;
    }

    reloadAll();
  }, [ // eslint-disable-line react-hooks/exhaustive-deps
    activeCompanyId,
    filters,
    unifiedFilters,
    taskFilter,
    hideCompleted,
    currentPage,
    itemsPerPage,
    debouncedSearch,
    sortBy,
    sortOrder,
    workspaceProjectId,
  ]);

  // Auxiliary data on mount/company change
  useEffect(() => {
    if (!activeCompanyId && !getAccessToken()) {
      return;
    }

    fetchProjects();
    fetchGoals();
    fetchUsers();
    fetchCategories();
    fetchTemplates();
  }, [activeCompanyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Company change reset
  useEffect(() => {
    if (!activeCompanyId) {
      return;
    }

    const previousCompanyId = previousCompanyIdRef.current;
    previousCompanyIdRef.current = activeCompanyId;

    if (!previousCompanyId || previousCompanyId === activeCompanyId) {
      return;
    }

    setSelectedTask(null);
    setShowTaskModal(false);
    setShowCreateTaskModal(false);
    setEditingTask(null);
    setShowEditTaskModal(false);
    setSelectedProject(null);
    setShowProjectModal(false);
    setShowCreateProjectModal(false);
    setEditingProject(null);
    setShowEditProjectModal(false);
    setShowCategoryModal(false);
    setEditingCategory(null);
    setShowTemplateSelector(false);
    setShowFilterSidebar(false);
    setSelectedTasks([]);
    setCurrentPage(1);
  }, [activeCompanyId]);

  return {
    user,
    formatDate,
    formatPrice,
    activeTab,
    setActiveTab,
    canManageIntegrations,
    isApprover: canBulkApprove,
    isManagerOrAdmin,
    activeUserId,
    // Data
    tasks,
    safeTasks,
    serverStats,
    projects,
    goals,
    users,
    categories,
    templates,
    loading,
    loadError,
    // View state
    viewMode,
    quickFilter,
    setQuickFilter,
    isTodayStripOpen,
    setIsTodayStripOpen,
    isGoalsStripOpen,
    setIsGoalsStripOpen,
    handleViewModeChange,
    activeProjectWorkspace,
    handleOpenProjectWorkspace,
    handleCloseProjectWorkspace,
    handleApplyPresetTemplate,
    // Selected task/project
    selectedTask,
    setSelectedTask,
    showTaskModal,
    setShowTaskModal,
    showCreateTaskModal,
    setShowCreateTaskModal,
    showCreateGoalModal,
    setShowCreateGoalModal,
    showCreateProjectModal,
    setShowCreateProjectModal,
    selectedProject,
    setSelectedProject,
    showProjectModal,
    setShowProjectModal,
    editingTask,
    setEditingTask,
    showEditTaskModal,
    setShowEditTaskModal,
    editingProject,
    setEditingProject,
    showEditProjectModal,
    setShowEditProjectModal,
    showCategoryModal,
    setShowCategoryModal,
    editingCategory,
    setEditingCategory,
    newCategory,
    setNewCategory,
    showFilterSidebar,
    setShowFilterSidebar,
    showTemplateSelector,
    setShowTemplateSelector,
    confirmState,
    setConfirmState,
    requestConfirm,
    newProject,
    setNewProject,
    newTask,
    setNewTask,
    recurringConfig,
    setRecurringConfig,
    // Filtering and sorting
    filters,
    setFilters,
    unifiedFilters,
    setUnifiedFilters,
    taskFilter,
    setTaskFilter,
    hideCompleted,
    setHideCompleted,
    searchQuery,
    setSearchQuery,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    currentPage,
    setCurrentPage,
    itemsPerPage,
    setItemsPerPage,
    totalPages,
    serverTotalTasks,
    selectedTasks,
    setSelectedTasks,
    // Computed
    filteredAndSortedTasks,
    quickFilteredTasks,
    paginatedTasks,
    taskStats,
    activeFiltersCount,
    hasCommandState,
    selectedTasksCount,
    operatorHeadline,
    operatorDescription,
    workspaceSettings,
    todayTasks,
    bulkActionsRef,
    // Actions
    scrollToBulkActions,
    handleSelectAll,
    handleSelectTask,
    handleBulkStatusChange,
    handleBulkDelete,
    exportToCSV,
    saveWorkspacePreferences,
    resetWorkspacePreferences,
    closeEditModal,
    applyTemplate,
    createCategory,
    updateCategory,
    deleteCategory,
    fetchTasks,
    fetchTaskStats,
    reloadAll: reloadAfterChange,
    taskGate,
    fetchProjects,
    fetchGoals,
    createTask,
    updateTaskStatus,
    createProject,
    updateTask,
    duplicateTask,
    deleteTask,
    updateProject,
    deleteProject,
  };
}
