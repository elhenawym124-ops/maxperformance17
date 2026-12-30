import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { toast } from "sonner";
import i18n from "../../../i18n";
import { tToast } from "../../../utils/i18n-toast";
import { buildApiUrl } from "../../../utils/urlHelper";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useCurrency } from "../../../hooks/useCurrency";
import { useDateFormat } from "../../../hooks/useDateFormat";
import type { WorkCompanies } from "../../../hooks/useWorkCompanies";
import { companyHeaders } from "../../../services/companyApi";
import { tokenManager } from "../../../utils/tokenManager";
import {
  UnifiedTaskFilters,
  parseUnifiedFiltersFromUrl,
  matchesUnifiedFilter,
} from "../../../components/tasks/taskFilterEngine";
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
  normalizeTaskStatus,
  createInitialTaskDraft,
} from "./types";
import { useTaskGateModals } from "../components/task-table/useTaskGateModals";
import {
  isOverdue,
  toLocalDay,
  computeTaskStats,
  type ServerTaskStatsPayload,
} from "./helpers";
import {
  fetchCompanyTaskStats,
  fetchCompanyTasks,
  fetchCompanyTodayTasks,
  isManagerRole,
  roleInCompany,
  tagTask,
  type TargetCompany,
} from "./companyTasks";
import { useTaskLookups } from "./useTaskLookups";
import {
  EMPTY_PROJECT_DRAFT,
  EMPTY_RECURRING_CONFIG,
  useTaskActions,
} from "./useTaskActions";

const getAccessToken = (): string | null => tokenManager.getAccessToken();
const noopSetScope = () => {};

export function useTasksPageController(
  embeddedInModal?: boolean,
  rawWork?: WorkCompanies,
) {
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

  const singleCompanyOnly = Boolean(
    embeddedInModal ||
      !rawWork ||
      rawWork.mine.length === 0 ||
      user?.role === "MERCHANT" ||
      user?.role === "AFFILIATE",
  );

  const work = useMemo<WorkCompanies>(
    () =>
      singleCompanyOnly
        ? {
            mine: [],
            shown: [],
            openId: rawWork?.openId ?? activeCompanyId,
            scope: "",
            setScope: rawWork?.setScope ?? noopSetScope,
            feed: null,
          }
        : rawWork!,
    [singleCompanyOnly, rawWork, activeCompanyId],
  );

  const isMultiCompany = work.mine.length > 0;
  const targets = useMemo<TargetCompany[]>(
    () => (isMultiCompany ? work.shown : [{ id: undefined, name: undefined }]),
    [isMultiCompany, work.shown],
  );
  const targetsKey = targets.map((t) => t.id ?? "").join(",");
  const companyNameOf = useCallback(
    (companyId: string) => work.mine.find((c) => c.id === companyId)?.name,
    [work.mine],
  );

  const roleIn = useCallback(
    (companyId?: string | null) => roleInCompany(user, companyId),
    [user],
  );
  const isManagerIn = useCallback(
    (companyId?: string | null) => isManagerRole(roleIn(companyId)),
    [roleIn],
  );
  const canApproveTask = useCallback(
    (task: Pick<Task, "companyId" | "createdBy">) =>
      isManagerIn(task.companyId) ||
      Boolean(activeUserId && task.createdBy === activeUserId),
    [isManagerIn, activeUserId],
  );
  const canDeleteTask = useCallback(
    (task: Pick<Task, "companyId" | "createdBy">) =>
      isManagerIn(task.companyId) ||
      Boolean(activeUserId && task.createdBy === activeUserId),
    [isManagerIn, activeUserId],
  );
  const canManageIntegrations = [
    "OWNER",
    "COMPANY_ADMIN",
    "SUPER_ADMIN",
  ].includes(user?.role || "");
  const isManagerOrAdmin = isManagerIn(undefined);
  const canCreateGoal = isMultiCompany
    ? work.shown.some((c) => isManagerIn(c.id))
    : isManagerOrAdmin;

  const [tasks, setTasks] = useState<Task[]>([]);
  const [todayTasks, setTodayTasks] = useState<Task[]>([]);
  const latestTodayRequestRef = useRef(0);
  const latestStatsRequestRef = useRef(0);
  const latestTasksRequestRef = useRef(0);
  const companyTotalsRef = useRef<Record<string, number>>({});
  // A selection can hold tasks of an earlier page; their company must still be known.
  const seenTasksRef = useRef(new Map<string, Task>());
  const deliveryGateSetterRef = useRef<(task: Task | null) => void>(() => {});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [partialError, setPartialError] = useState<string | null>(null);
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
  const [createTaskCompanyId, setCreateTaskCompanyId] = useState<string>("");
  const [createProjectCompanyId, setCreateProjectCompanyId] = useState<string>("");
  const [createGoalCompanyId, setCreateGoalCompanyId] = useState<string>("");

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
      typeof window !== "undefined" ? window.location.search : "",
    ),
  );
  const [taskFilter, setTaskFilter] = useState<TaskScopeFilter>("all");
  const [hideCompleted, setHideCompleted] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<TaskSortBy>("createdAt");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(50);
  const [serverTotalPages, setServerTotalPages] = useState(1);
  const [serverTotalTasks, setServerTotalTasks] = useState(0);
  const [serverStats, setServerStats] = useState<ServerTaskStatsPayload | null>(null);
  const [selectedTasks, setSelectedTasks] = useState<string[]>([]);

  const [showCreateProjectModal, setShowCreateProjectModal] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const [showProjectModal, setShowProjectModal] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [showEditTaskModal, setShowEditTaskModal] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [showEditProjectModal, setShowEditProjectModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [editingCategory, setEditingCategory] = useState<TaskCategory | null>(null);
  const [newCategory, setNewCategory] = useState<CategoryDraft>({
    name: "",
    description: "",
    color: "var(--color-primary)",
  });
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

  const [newProject, setNewProject] = useState<ProjectDraft>(EMPTY_PROJECT_DRAFT);
  const [newTask, setNewTask] = useState<TaskDraft>(() =>
    createInitialTaskDraft(activeUserId || "", activeUserName),
  );
  const [recurringConfig, setRecurringConfig] =
    useState<RecurringTaskConfig>(EMPTY_RECURRING_CONFIG);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const previousCompanyIdRef = useRef<string | null>(null);
  const previousScopeRef = useRef<string | null>(null);

  const onSingleCompanyDefaultAssignee = useCallback((firstUser: TaskUser) => {
    setNewTask((prev) =>
      prev.assignedTo
        ? prev
        : {
            ...prev,
            assignedTo: firstUser.id,
            assignedToName:
              firstUser.name ||
              `${firstUser.firstName || ""} ${firstUser.lastName || ""}`.trim(),
          },
    );
  }, []);

  const lookups = useTaskLookups({
    targets,
    isMultiCompany,
    activeUserId,
    getAccessToken,
    onSingleCompanyDefaultAssignee,
    companyNameOf,
  });

  const {
    projects,
    goals,
    users,
    categories,
    templates,
    openCategories,
    openUsers,
    filterProjects,
    filterCategories,
    projectsPartialError,
    lookupsFor,
    fetchProjects,
    fetchGoals,
    fetchUsers,
    fetchCategories,
    fetchTemplates,
    fetchOpenCategories,
    fetchOpenUsers,
    ensureCompanyLookups,
  } = lookups;

  const defaultCompanyForModal = () =>
    !isMultiCompany ? "" : work.shown.length === 1 ? (work.shown[0]?.id ?? "") : "";

  const defaultAssigneeFor = (companyId: string) => {
    const companyUsers = lookupsFor(companyId).users;
    const match = companyUsers.find((u) => u.id === activeUserId) || companyUsers[0];
    return {
      assignedTo: match ? match.id : "",
      assignedToName: match
        ? match.name || `${match.firstName || ""} ${match.lastName || ""}`.trim()
        : "",
    };
  };

  /** Without `opts` an unfinished draft is kept, as long as it stays in the same company. */
  const openCreateTaskModal = (opts?: { projectId?: string; companyId?: string }) => {
    const targetCo = !isMultiCompany
      ? ""
      : opts?.companyId ||
        (opts?.projectId
          ? projects.find((p) => p.id === opts.projectId)?.companyId
          : undefined) ||
        defaultCompanyForModal();
    if (!opts) {
      if (targetCo !== createTaskCompanyId) handleCreateTaskCompanyChange(targetCo);
      setShowCreateTaskModal(true);
      return;
    }
    setCreateTaskCompanyId(targetCo);
    if (isMultiCompany) {
      const assignee = targetCo
        ? defaultAssigneeFor(targetCo)
        : { assignedTo: "", assignedToName: "" };
      setNewTask({
        ...createInitialTaskDraft("", ""),
        createdBy: activeUserId || "",
        createdByName: activeUserName,
        ...assignee,
        projectId: opts?.projectId || "",
      });
    } else {
      setNewTask({
        ...createInitialTaskDraft(activeUserId || "", activeUserName),
        projectId: opts?.projectId || "",
      });
    }
    setShowCreateTaskModal(true);
  };

  const handleCreateTaskCompanyChange = (nextCompanyId: string) => {
    setCreateTaskCompanyId(nextCompanyId);
    const assignee = nextCompanyId
      ? defaultAssigneeFor(nextCompanyId)
      : { assignedTo: "", assignedToName: "" };
    setNewTask((prev) => ({
      ...prev,
      projectId: "",
      goalId: "",
      categoryId: "",
      ...assignee,
    }));
  };

  const openCreateProjectModal = () => {
    setCreateProjectCompanyId(defaultCompanyForModal());
    setShowCreateProjectModal(true);
  };

  const handleCreateProjectCompanyChange = (nextCompanyId: string) => {
    setCreateProjectCompanyId(nextCompanyId);
    setNewProject((prev) => ({ ...prev, managerId: "" }));
  };

  const openCreateGoalModal = () => {
    setCreateGoalCompanyId(defaultCompanyForModal());
    setShowCreateGoalModal(true);
  };

  const handleCreateGoalCompanyChange = (nextCompanyId: string) => {
    setCreateGoalCompanyId(nextCompanyId);
  };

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
    const handler = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const applyWorkspaceSettings = (settings: TaskWorkspaceSettings) => {
    setWorkspaceSettings(settings);
    setTaskFilter(settings.defaultScope);
    setSortBy(settings.defaultSortBy);
    setSortOrder(settings.defaultSortOrder);
    setItemsPerPage(settings.pageSize);
    setHideCompleted(settings.hideCompletedByDefault);
    if (settings.viewMode) setViewMode(settings.viewMode);
    setCurrentPage(1);
  };

  useEffect(() => {
    applyWorkspaceSettings(
      loadTaskWorkspaceSettings(
        typeof window !== "undefined" ? window.localStorage : null,
        activeCompanyId,
        activeUserId,
      ),
    );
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
      updatedSettings,
    );
    setWorkspaceSettings(updatedSettings);
  };

  const urlParams = new URLSearchParams(location.search);
  const workspaceProjectId = urlParams.get("projectId") || urlParams.get("project");
  const workspaceProjectCompanyId = workspaceProjectId
    ? projects.find((p) => p.id === workspaceProjectId)?.companyId
    : undefined;

  useEffect(() => {
    if (workspaceProjectId && projects.length > 0) {
      const match = projects.find((p) => p.id === workspaceProjectId);
      if (match) setActiveProjectWorkspace(match);
    } else if (!workspaceProjectId && activeProjectWorkspace) {
      setActiveProjectWorkspace(null);
    }
  }, [location.search, projects]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleOpenProjectWorkspace = (proj: Project) => {
    setActiveProjectWorkspace(proj);
    const params = new URLSearchParams(location.search);
    params.set("projectId", proj.id);
    navigate(
      { pathname: location.pathname, search: `?${params.toString()}` },
      { replace: false },
    );
  };

  const handleCloseProjectWorkspace = () => {
    setActiveProjectWorkspace(null);
    const params = new URLSearchParams(location.search);
    params.delete("projectId");
    params.delete("project");
    const nextSearch = params.toString() ? `?${params.toString()}` : "";
    navigate({ pathname: location.pathname, search: nextSearch }, { replace: true });
  };

  const closeEditModal = () => {
    setShowEditTaskModal(false);
    setEditingTask(null);
    const params = new URLSearchParams(location.search);
    if (params.has("edit") || params.has("co")) {
      params.delete("edit");
      params.delete("co");
      const nextSearch = params.toString() ? `?${params.toString()}` : "";
      navigate({ pathname: location.pathname, search: nextSearch }, { replace: true });
    }
  };

  const applyTemplate = (template: TaskTemplate) => {
    setNewTask((draft) => ({
      ...draft,
      title: template.name,
      description: template.description || "",
      priority: normalizeTaskStatus(
        template.defaultPriority || "medium",
      ) as TaskDraft["priority"],
      estimatedHours: template.estimatedHours || 0,
      tags: template.tags || [],
    }));
    setShowTemplateSelector(false);
  };

  useEffect(() => {
    const state = location.state as
      | { openCreateModal?: boolean; template?: TaskTemplate }
      | null;
    if (!state?.openCreateModal) return;
    if (state.template) applyTemplate(state.template);
    setCreateTaskCompanyId(defaultCompanyForModal());
    setShowCreateTaskModal(true);
    navigate(
      { pathname: location.pathname, search: location.search },
      { replace: true, state: null },
    );
  }, [location.state]); // eslint-disable-line react-hooks/exhaustive-deps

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
        if (isMultiCompany) void fetchOpenCategories();
        void fetchCategories();
        setShowCategoryModal(false);
        setNewCategory({ name: "", description: "", color: "var(--color-primary)" });
        tToast.success("tasks.success_create_d422");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_cae9"));
      }
    } catch {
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
        if (isMultiCompany) void fetchOpenCategories();
        void fetchCategories();
        setEditingCategory(null);
        tToast.success("tasks.success_update_6b8e");
      } else {
        toast.error(data.error || i18n.t("tasks.msg_8581"));
      }
    } catch {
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
          },
        );
        const data = await response.json();
        if (data.success) {
          if (isMultiCompany) void fetchOpenCategories();
          void fetchCategories();
          tToast.success("tasks.success_delete_904a");
        } else {
          toast.error(data.error || i18n.t("tasks.msg_c6d3"));
        }
      } catch {
        tToast.error("tasks.failed_delete_93ed");
      }
    });
  };

  const taskScopePath =
    taskFilter === "my-tasks" || taskFilter === "assigned-by-me"
      ? `tasks/${taskFilter}`
      : "tasks";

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

  const fetchTasks = async () => {
    const requestId = ++latestTasksRequestRef.current;
    const isStale = () => requestId !== latestTasksRequestRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      setPartialError(null);
      const token = getAccessToken();

      if (!token) {
        setLoadError(
          "لم يتم العثور على جلسة تسجيل دخول صالحة. يرجى تسجيل الدخول مجدداً.",
        );
        return;
      }

      const wsProject = workspaceProjectId
        ? projects.find((p) => p.id === workspaceProjectId) || activeProjectWorkspace
        : null;
      const listTargets: TargetCompany[] =
        isMultiCompany && wsProject?.companyId
          ? [
              work.mine.find((c) => c.id === wsProject.companyId) ?? {
                id: wsProject.companyId,
                name: wsProject.companyName,
              },
            ]
          : targets;

      const result = await fetchCompanyTasks({
        targets: listTargets,
        buildPath: buildTaskListPath,
        page: currentPage,
        limit: itemsPerPage,
        sortBy,
        sortOrder,
        token,
      });
      if (isStale()) return;

      companyTotalsRef.current = result.companyTotals;

      if (result.allFailed) {
        if (result.unauthorized) {
          tToast.error("tasks.expired_session_please_5957");
          setLoadError("انتهت جلستك الحالية. يرجى إعادة تسجيل الدخول.");
        } else {
          tToast.error("tasks.unable_load_tasks_f3df");
          setLoadError(
            "تعذر تحميل المهام مؤقتاً من الخادم. اضغط إعادة المحاولة.",
          );
        }
        return;
      }

      if (result.ignoredUnsuccessful) return;

      setPartialError(
        result.failedNames.length > 0
          ? `تعذر التحميل من: ${result.failedNames.join("، ")}`
          : null,
      );
      setTasks(result.tasks);
      result.tasks.forEach((task) => seenTasksRef.current.set(task.id, task));
      setServerTotalPages(result.totalPages);
      setServerTotalTasks(result.total);
      if (!workspaceProjectId && currentPage > result.totalPages) {
        setCurrentPage(result.totalPages);
      }
    } catch {
      if (isStale()) return;
      tToast.error("tasks.unable_connect_check_ccf9");
      setLoadError(
        "تعذر الاتصال بالخادم. تحقق من اتصالك بالإنترنت ثم حاول مرة أخرى.",
      );
    } finally {
      if (!isStale()) setLoading(false);
    }
  };

  const fetchTaskStats = async () => {
    const requestId = ++latestStatsRequestRef.current;
    const token = getAccessToken();
    if (!token) return;
    const queryParams = buildFilterParams();
    if (taskFilter && taskFilter !== "all") {
      queryParams.append("scope", taskFilter);
    }
    const queryString = queryParams.toString();
    const path = queryString
      ? `tasks/dashboard-stats?${queryString}`
      : "tasks/dashboard-stats";
    const merged = await fetchCompanyTaskStats({ targets, path, token });
    if (merged && requestId === latestStatsRequestRef.current) {
      setServerStats(merged);
    }
  };

  const fetchTodayTasks = async () => {
    const requestId = ++latestTodayRequestRef.current;
    const token = getAccessToken();
    if (!token) return;
    const path = `${taskScopePath}?dueDateTo=${toLocalDay()}&excludeCompleted=true&limit=100&sortBy=dueDate&sortOrder=asc`;
    const rows = await fetchCompanyTodayTasks({ targets, path, token });
    if (rows && requestId === latestTodayRequestRef.current) {
      setTodayTasks(rows);
    }
  };

  const reloadAll = async () => {
    await Promise.all([fetchTasks(), fetchTaskStats(), fetchTodayTasks()]);
  };

  const reloadAfterChange = async () => {
    await Promise.all([reloadAll(), fetchProjects()]);
  };

  const safeTasks = ensureArray<Task>(tasks);

  const findTaskById = (taskId: string): Task | undefined =>
    [...safeTasks, ...todayTasks, selectedTask, editingTask].find(
      (t): t is Task => Boolean(t && t.id === taskId),
    ) ?? seenTasksRef.current.get(taskId);

  const filteredAndSortedTasks = safeTasks.filter((task) => {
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
  });

  const quickFilteredTasks = useMemo(() => {
    if (quickFilter === "all") return filteredAndSortedTasks;
    const today = toLocalDay();
    const oneWeekLater = new Date();
    oneWeekLater.setDate(oneWeekLater.getDate() + 7);
    return filteredAndSortedTasks.filter((t) => {
      if (!t.dueDate) return false;
      const dueDay = toLocalDay(t.dueDate);
      if (quickFilter === "today") return dueDay === today;
      if (quickFilter === "week") return dueDay >= today && dueDay <= toLocalDay(oneWeekLater);
      if (quickFilter === "overdue") return isOverdue(t.dueDate, t.status);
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
    setSelectedTasks((prev) =>
      prev.includes(taskId) ? prev.filter((id) => id !== taskId) : [...prev, taskId],
    );
  };

  const canBulkApprove =
    selectedTasks.length > 0
      ? selectedTasks.some((id) => {
          const t = findTaskById(id);
          return Boolean(t && canApproveTask(t));
        })
      : isManagerOrAdmin;

  const actions = useTaskActions({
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
    setDeliveryGateTask: (task) => deliveryGateSetterRef.current(task),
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
  });

  const taskGate = useTaskGateModals({
    onReloadTasks: reloadAfterChange,
    updateTaskStatus: actions.updateTaskStatus,
  });
  deliveryGateSetterRef.current = taskGate.setDeliveryGateTask;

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
    bulkActionsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const saveWorkspacePreferences = (nextSettings: TaskWorkspaceSettings) => {
    applyWorkspaceSettings(
      saveTaskWorkspaceSettings(
        typeof window !== "undefined" ? window.localStorage : null,
        activeCompanyId,
        activeUserId,
        nextSettings,
      ),
    );
    tToast.success("tasks.success_save_36c3");
  };

  const resetWorkspacePreferences = () => {
    applyWorkspaceSettings(
      saveTaskWorkspaceSettings(
        typeof window !== "undefined" ? window.localStorage : null,
        activeCompanyId,
        activeUserId,
        DEFAULT_TASK_WORKSPACE_SETTINGS,
      ),
    );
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

  // URL search ?edit=taskId&co=companyId
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const editTaskId = searchParams.get("edit");
    if (!editTaskId) return;

    const existing = tasks.find((t) => t.id === editTaskId);
    if (existing) {
      if (!showEditTaskModal) {
        setEditingTask(existing);
        setShowEditTaskModal(true);
      }
      return;
    }

    const token = getAccessToken();
    if (!token) return;
    const coParam = searchParams.get("co");
    const targetCo = isMultiCompany && coParam ? coParam : undefined;
    if (targetCo) void ensureCompanyLookups(targetCo);

    let active = true;
    fetch(buildApiUrl(`tasks/${editTaskId}`), {
      headers: {
        Authorization: `Bearer ${token}`,
        ...companyHeaders(targetCo),
      },
    })
      .then((res) => res.json())
      .then((data) => {
        if (active && data.success && data.data) {
          setEditingTask(
            tagTask(data.data, targetCo, targetCo ? companyNameOf(targetCo) : undefined),
          );
          setShowEditTaskModal(true);
        }
      })
      .catch((err) => console.error("Error opening edit modal from URL param:", err));
    return () => {
      active = false;
    };
  }, [location.search, tasks, isMultiCompany]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFirstFiltersMountRef = useRef(true);
  useEffect(() => {
    if (isFirstFiltersMountRef.current) {
      isFirstFiltersMountRef.current = false;
      return;
    }
    setCurrentPage(1);
  }, [taskFilter, filters, unifiedFilters, quickFilter, debouncedSearch]);

  useEffect(() => {
    if (!activeCompanyId && !getAccessToken()) {
      setLoading(false);
      return;
    }
    void reloadAll();
  }, [ // eslint-disable-line react-hooks/exhaustive-deps
    activeCompanyId,
    targetsKey,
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
    workspaceProjectCompanyId,
  ]);

  useEffect(() => {
    if (!activeCompanyId && !getAccessToken()) return;
    void fetchProjects();
    void fetchGoals();
    void fetchUsers();
    void fetchCategories();
    void fetchTemplates();
    if (isMultiCompany) {
      void fetchOpenCategories();
      void fetchOpenUsers();
    }
  }, [activeCompanyId, targetsKey, isMultiCompany]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isMultiCompany) {
      previousScopeRef.current = null;
      return;
    }
    const prev = previousScopeRef.current;
    previousScopeRef.current = work.scope;
    if (prev === null || prev === work.scope) return;

    setCurrentPage(1);
    setSelectedTasks([]);
    const shownIds = new Set(work.shown.map((c) => c.id));
    const hidden = (cid?: string | null) => Boolean(cid && !shownIds.has(cid));

    if (hidden(selectedTask?.companyId)) {
      setSelectedTask(null);
      setShowTaskModal(false);
    }
    if (hidden(editingTask?.companyId)) closeEditModal();
    if (hidden(selectedProject?.companyId)) {
      setSelectedProject(null);
      setShowProjectModal(false);
    }
    if (hidden(editingProject?.companyId)) {
      setEditingProject(null);
      setShowEditProjectModal(false);
    }
    if (hidden(activeProjectWorkspace?.companyId)) handleCloseProjectWorkspace();
    if (hidden(taskGate.deliveryGateTask?.companyId)) taskGate.setDeliveryGateTask(null);
    if (hidden(taskGate.approvalGateTask?.companyId)) taskGate.setApprovalGateTask(null);
    if (showCreateTaskModal && hidden(createTaskCompanyId)) setShowCreateTaskModal(false);
    if (showCreateProjectModal && hidden(createProjectCompanyId)) setShowCreateProjectModal(false);
    if (showCreateGoalModal && hidden(createGoalCompanyId)) setShowCreateGoalModal(false);
  }, [isMultiCompany, work.scope]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!activeCompanyId) return;
    const previousCompanyId = previousCompanyIdRef.current;
    previousCompanyIdRef.current = activeCompanyId;
    if (!previousCompanyId || previousCompanyId === activeCompanyId) return;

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
    work,
    isMultiCompany,
    roleIn,
    canApproveTask,
    canDeleteTask,
    canCreateGoal,
    formatDate,
    formatPrice,
    activeTab,
    setActiveTab,
    canManageIntegrations,
    isApprover: canBulkApprove,
    isManagerOrAdmin,
    activeUserId,
    tasks,
    safeTasks,
    serverStats,
    projects,
    goals,
    users,
    categories,
    templates,
    openCategories,
    openUsers,
    filterProjects,
    filterCategories,
    projectsPartialError,
    lookupsFor,
    loading,
    loadError,
    partialError,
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
    selectedTask,
    setSelectedTask,
    showTaskModal,
    setShowTaskModal,
    showCreateTaskModal,
    setShowCreateTaskModal,
    openCreateTaskModal,
    createTaskCompanyId,
    handleCreateTaskCompanyChange,
    showCreateGoalModal,
    setShowCreateGoalModal,
    openCreateGoalModal,
    createGoalCompanyId,
    handleCreateGoalCompanyChange,
    showCreateProjectModal,
    setShowCreateProjectModal,
    openCreateProjectModal,
    createProjectCompanyId,
    handleCreateProjectCompanyChange,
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
    scrollToBulkActions,
    handleSelectAll,
    handleSelectTask,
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
    ...actions,
  };
}
