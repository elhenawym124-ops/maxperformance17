import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";
import { inRecordCompany } from "../../services/companyApi";
import { CompanyScopeSelect, CompanyTag } from "../../components/common/CompanyScopeSelect";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowLeftIcon,
  PlusIcon,
  ClockIcon,
  UserCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { TaskUnifiedFilterBar } from "../../components/tasks/TaskUnifiedFilterBar";
import {
  UnifiedTaskFilters,
  parseUnifiedFiltersFromUrl,
  matchesUnifiedFilter,
  filterTasksWithUnifiedEngine,
} from "../../components/tasks/taskFilterEngine";
import { toast } from "sonner";
import { getStatusText, isOverdue, toLocalDay } from "./tasks-page/helpers";
import { useBoardWorkCompanies, fetchFromCompany } from "./board/companyBoard";

interface Task {
  id: string;
  companyId?: string;
  companyName?: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  dueDate: string | null;
  assignedToName: string;
  projectName: string;
  progress: number;
}

interface CalendarDay {
  date: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  tasks: Task[];
}

const CalendarView: React.FC = () => {
  const work = useBoardWorkCompanies();
  const isMulti = work.mine.length > 0;
  const [tasks, setTasks] = useState<Task[]>([]);
  const [missingCompanies, setMissingCompanies] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  // Only the first load replaces the page; later ones would throw the user out of the search box.
  const [hasLoaded, setHasLoaded] = useState(false);
  const [unifiedFilters, setUnifiedFilters] = useState<UnifiedTaskFilters>(() =>
    parseUnifiedFiltersFromUrl(typeof window !== "undefined" ? window.location.search : "")
  );
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<"month" | "week" | "day">("month");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const fetchSeqRef = useRef(0);
  const getAccessToken = (): string | null => tokenManager.getAccessToken();

  const monthNames = [
    "يناير",
    "فبراير",
    "مارس",
    "أبريل",
    "مايو",
    "يونيو",
    "يوليو",
    "أغسطس",
    "سبتمبر",
    "أكتوبر",
    "نوفمبر",
    "ديسمبر",
  ];

  const dayNames = [
    "الأحد",
    "الإثنين",
    "الثلاثاء",
    "الأربعاء",
    "الخميس",
    "الجمعة",
    "السبت",
  ];

  const fetchTasks = useCallback(async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      const token = getAccessToken();

      // The month grid also shows days of the months before and after it (up to 14 of them).
      const startDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        -6,
      );
      const endDate = new Date(
        currentDate.getFullYear(),
        currentDate.getMonth() + 1,
        14,
      );

      const queryParams = new URLSearchParams({ limit: "1000" });
      queryParams.set("dueDateFrom", toLocalDay(startDate));
      queryParams.set("dueDateTo", toLocalDay(endDate));

      if (unifiedFilters.search) queryParams.set("search", unifiedFilters.search);
      if (unifiedFilters.assignedTo && unifiedFilters.assignedTo !== "all") queryParams.set("assignedTo", unifiedFilters.assignedTo);
      if (unifiedFilters.status && unifiedFilters.status !== "all") queryParams.set("status", unifiedFilters.status);
      if (unifiedFilters.priority && unifiedFilters.priority !== "all") queryParams.set("priority", unifiedFilters.priority);
      if (unifiedFilters.tag && unifiedFilters.tag !== "all") queryParams.set("tag", unifiedFilters.tag);

      const url = buildApiUrl(`tasks?${queryParams.toString()}`);

      if (!isMulti) {
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (seq !== fetchSeqRef.current) return;

        const data = await response.json();
        setMissingCompanies([]);
        if (data.success) {
          // Statuses come in capitals; this page compares small letters.
          setTasks(
            data.data.map((task: Task) => ({ ...task, status: task.status.toLowerCase(), companyId: undefined })),
          );
          setHasLoaded(true);
        } else {
          toast.error(data.error || "تعذر تحميل المهام");
        }
        return;
      }

      const outcomes = await Promise.all(
        work.shown.map((company) => fetchFromCompany<Task[]>(url, token, company))
      );
      if (seq !== fetchSeqRef.current) return;

      const ok = outcomes.filter((o): o is Extract<typeof o, { status: "ok" }> => o.status === "ok");
      const failed = outcomes.filter((o): o is Extract<typeof o, { status: "failed" }> => o.status === "failed");
      setMissingCompanies(failed.map((f) => f.company.name));

      if (ok.length > 0) {
        const joined: Task[] = [];
        ok.forEach(({ company, data }) => {
          if (!Array.isArray(data)) return;
          data.forEach((task) => {
            joined.push({
              ...task,
              status: task.status.toLowerCase(),
              companyId: company.id,
              companyName: company.name,
            });
          });
        });
        setTasks(joined);
        setHasLoaded(true);
      } else if (failed.length > 0) {
        setTasks([]);
        toast.error(
          failed.every((f) => f.network)
            ? "تعذر الاتصال بالخادم"
            : failed.find((f) => f.error)?.error || "تعذر تحميل المهام"
        );
      } else {
        setTasks([]);
        setHasLoaded(true);
      }
    } catch (error) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Error fetching tasks:", error);
      toast.error("تعذر الاتصال بالخادم");
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [currentDate, unifiedFilters, isMulti, work.shown]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  useEffect(() => {
    if (
      selectedTask?.companyId &&
      isMulti &&
      !work.shown.some((company) => company.id === selectedTask.companyId)
    ) {
      setShowTaskModal(false);
      setSelectedTask(null);
    }
  }, [isMulti, selectedTask, work.shown]);

  const getCalendarDays = (): CalendarDay[] => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const lastDayOfMonth = new Date(year, month + 1, 0);

    const startDay = firstDayOfMonth.getDay();
    const daysInMonth = lastDayOfMonth.getDate();

    const days: CalendarDay[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    // Previous month days
    const prevMonth = new Date(year, month, 0);
    for (let i = startDay - 1; i >= 0; i--) {
      const date = new Date(year, month - 1, prevMonth.getDate() - i);
      days.push({
        date,
        isCurrentMonth: false,
        isToday: false,
        tasks: getTasksForDate(date),
      });
    }

    // Current month days
    for (let i = 1; i <= daysInMonth; i++) {
      const date = new Date(year, month, i);
      days.push({
        date,
        isCurrentMonth: true,
        isToday: date.getTime() === today.getTime(),
        tasks: getTasksForDate(date),
      });
    }

    // Next month days
    const remainingDays = 42 - days.length;
    for (let i = 1; i <= remainingDays; i++) {
      const date = new Date(year, month + 1, i);
      days.push({
        date,
        isCurrentMonth: false,
        isToday: false,
        tasks: getTasksForDate(date),
      });
    }

    return days;
  };

  const getTasksForDate = (date: Date): Task[] => {
    return tasks.filter((task) => {
      if (!matchesUnifiedFilter(task, unifiedFilters)) return false;
      if (!task.dueDate) return false;
      return toLocalDay(task.dueDate) === toLocalDay(date);
    });
  };

  const monthTasks = tasks.filter(
    (task) =>
      task.dueDate &&
      toLocalDay(task.dueDate).slice(0, 7) === toLocalDay(currentDate).slice(0, 7),
  );

  const getWeekDays = (): CalendarDay[] => {
    const days: CalendarDay[] = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const startOfWeek = new Date(currentDate);
    startOfWeek.setDate(currentDate.getDate() - currentDate.getDay());

    for (let i = 0; i < 7; i++) {
      const date = new Date(startOfWeek);
      date.setDate(startOfWeek.getDate() + i);
      days.push({
        date,
        isCurrentMonth: date.getMonth() === currentDate.getMonth(),
        isToday: date.getTime() === today.getTime(),
        tasks: getTasksForDate(date),
      });
    }

    return days;
  };

  const navigatePrev = () => {
    if (viewMode === "month") {
      setCurrentDate(
        new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1),
      );
    } else if (viewMode === "week") {
      const newDate = new Date(currentDate);
      newDate.setDate(currentDate.getDate() - 7);
      setCurrentDate(newDate);
    } else {
      const newDate = new Date(currentDate);
      newDate.setDate(currentDate.getDate() - 1);
      setCurrentDate(newDate);
    }
  };

  const navigateNext = () => {
    if (viewMode === "month") {
      setCurrentDate(
        new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1),
      );
    } else if (viewMode === "week") {
      const newDate = new Date(currentDate);
      newDate.setDate(currentDate.getDate() + 7);
      setCurrentDate(newDate);
    } else {
      const newDate = new Date(currentDate);
      newDate.setDate(currentDate.getDate() + 1);
      setCurrentDate(newDate);
    }
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case "urgent":
        return "bg-destructive";
      case "high":
        return "bg-warning";
      case "medium":
        return "bg-warning";
      case "low":
        return "bg-success";
      default:
        return "bg-muted";
    }
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case "pending":
        return "border-warning";
      case "in_progress":
        return "border-primary";
      case "completed":
        return "border-success";
      case "cancelled":
        return "border-destructive";
      default:
        return "border-border";
    }
  };

  const openTaskModal = (task: Task) => {
    setSelectedTask(task);
    setShowTaskModal(true);
  };

  if (loading && !hasLoaded) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary dark:border-primary"></div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link
              to="/tasks"
              className="flex items-center text-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
            >
              <ArrowLeftIcon className="h-5 w-5 ms-2" />
              العودة
            </Link>
            <h1 className="text-2xl font-bold text-foreground flex items-center">
              <CalendarIcon className="h-7 w-7 text-primary ms-2" />
              عرض التقويم
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            <CompanyScopeSelect work={work} className="w-full sm:w-48" />

            {/* View Mode Toggle */}
            <div className="flex bg-muted rounded-lg p-1">
              {(["month", "week", "day"] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setViewMode(mode)}
                  className={`px-4 py-2 text-sm font-medium rounded-md transition-colors ${
                    viewMode === mode
                      ? "bg-card text-primary shadow"
                      : "text-foreground dark:text-muted-foreground hover:text-foreground dark:hover:text-muted-foreground"
                  }`}
                >
                  {mode === "month"
                    ? "شهري"
                    : mode === "week"
                      ? "أسبوعي"
                      : "يومي"}
                </button>
              ))}
            </div>

            <Link
              to="/tasks"
              state={{ openCreateModal: true }}
              className="inline-flex items-center px-4 py-2 bg-primary text-white rounded-md hover:bg-primary"
            >
              <PlusIcon className="h-5 w-5 ms-2" />
              مهمة جديدة
            </Link>
          </div>
        </div>
      </div>

      {/* Unified Filter Bar */}
      <div className="mb-6">
        <TaskUnifiedFilterBar
          filters={unifiedFilters}
          onFiltersChange={setUnifiedFilters}
          companies={work.shown}
          onRefresh={fetchTasks}
          isLoading={loading}
          totalCount={tasks.length}
          filteredCount={filterTasksWithUnifiedEngine(tasks, unifiedFilters).length}
        />
      </div>

      {missingCompanies.length > 0 && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
        >
          تعذر التحميل من: {missingCompanies.join("، ")}
        </div>
      )}

      {/* Calendar Navigation */}
      <div className="bg-card rounded-lg shadow mb-6">
        <div className="flex items-center justify-between p-4 border-b border-border dark:border-border">
          <div className="flex items-center space-x-4 space-x-reverse">
            <button
              onClick={navigatePrev}
              className="p-2 hover:bg-muted rounded-lg"
            >
              <ChevronRightIcon className="h-5 w-5" />
            </button>
            <button
              onClick={navigateNext}
              className="p-2 hover:bg-muted rounded-lg"
            >
              <ChevronLeftIcon className="h-5 w-5" />
            </button>
            <button
              onClick={goToToday}
              className="px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10 dark:hover:bg-primary/20 rounded-lg"
            >
              اليوم
            </button>
          </div>

          <h2 className="text-xl font-bold text-foreground">
            {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
          </h2>

          <div className="flex items-center space-x-2 space-x-reverse text-sm text-muted-foreground">
            <span className="flex items-center">
              <span className="w-3 h-3 rounded-full bg-destructive ms-1"></span>
              عاجل
            </span>
            <span className="flex items-center">
              <span className="w-3 h-3 rounded-full bg-warning ms-1"></span>
              عالي
            </span>
            <span className="flex items-center">
              <span className="w-3 h-3 rounded-full bg-warning ms-1"></span>
              متوسط
            </span>
            <span className="flex items-center">
              <span className="w-3 h-3 rounded-full bg-success ms-1"></span>
              منخفض
            </span>
          </div>
        </div>

        {/* Month View */}
        {viewMode === "month" && (
          <div className="p-4">
            {/* Day Headers */}
            <div className="grid grid-cols-7 gap-1 mb-2">
              {dayNames.map((day) => (
                <div
                  key={day}
                  className="text-center text-sm font-medium text-muted-foreground py-2"
                >
                  {day}
                </div>
              ))}
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1">
              {getCalendarDays().map((day, index) => (
                <div
                  key={index}
                  className={`min-h-[120px] p-2 border rounded-lg ${
                    day.isCurrentMonth
                      ? "bg-card"
                      : "bg-muted dark:bg-muted"
                  } ${day.isToday ? "border-primary dark:border-primary border-2" : "border-border dark:border-border"}`}
                >
                  <div
                    className={`text-sm font-medium mb-1 ${
                      day.isToday
                        ? "text-primary"
                        : day.isCurrentMonth
                          ? "text-foreground"
                          : "text-muted-foreground/80"
                    }`}
                  >
                    {day.date.getDate()}
                  </div>

                  <div className="space-y-1">
                    {day.tasks.slice(0, 3).map((task) => (
                      <button
                        key={task.id}
                        onClick={() => openTaskModal(task)}
                        title={task.companyName ? `${task.title} — ${task.companyName}` : undefined}
                        className={`w-full text-right text-xs p-1 rounded border-r-2 ${getStatusColor(task.status)} bg-muted dark:bg-muted hover:bg-muted dark:hover:bg-muted truncate text-foreground`}
                      >
                        <span
                          className={`inline-block w-2 h-2 rounded-full ${getPriorityColor(task.priority)} ms-1`}
                        ></span>
                        {task.title}
                      </button>
                    ))}
                    {day.tasks.length > 3 && (
                      <div className="text-xs text-muted-foreground text-center">
                        +{day.tasks.length - 3} مهام أخرى
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Week View */}
        {viewMode === "week" && (
          <div className="p-4">
            <div className="grid grid-cols-7 gap-2">
              {getWeekDays().map((day, index) => (
                <div
                  key={index}
                  className={`min-h-[400px] p-3 border rounded-lg ${
                    day.isToday
                      ? "border-primary border-2 bg-primary/10"
                      : "border-border bg-card"
                  }`}
                >
                  <div className="text-center mb-3">
                    <div className="text-sm text-muted-foreground">
                      {dayNames[day.date.getDay()]}
                    </div>
                    <div
                      className={`text-2xl font-bold ${day.isToday ? "text-primary" : "text-foreground"}`}
                    >
                      {day.date.getDate()}
                    </div>
                  </div>

                  <div className="space-y-2">
                    {day.tasks.map((task) => (
                      <button
                        key={task.id}
                        onClick={() => openTaskModal(task)}
                        title={task.companyName ? `${task.title} — ${task.companyName}` : undefined}
                        className={`w-full text-right p-2 rounded-lg border-r-4 ${getStatusColor(task.status)} bg-card shadow-sm hover:shadow-md transition-shadow`}
                      >
                        <div className="flex items-center mb-1">
                          <span
                            className={`w-2 h-2 rounded-full ${getPriorityColor(task.priority)} ms-2`}
                          ></span>
                          <span className="text-sm font-medium text-foreground truncate">
                            {task.title}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                          <span className="truncate">{task.projectName}</span>
                          <CompanyTag name={task.companyName} className="shrink-0" />
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Day View */}
        {viewMode === "day" && (
          <div className="p-4">
            <div className="text-center mb-6">
              <div className="text-lg text-muted-foreground">
                {dayNames[currentDate.getDay()]}
              </div>
              <div className="text-4xl font-bold text-foreground">
                {currentDate.getDate()}
              </div>
              <div className="text-muted-foreground">
                {monthNames[currentDate.getMonth()]} {currentDate.getFullYear()}
              </div>
            </div>

            <div className="max-w-2xl mx-auto space-y-3">
              {getTasksForDate(currentDate).length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  <CalendarIcon className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
                  <p>لا توجد مهام في هذا اليوم</p>
                </div>
              ) : (
                getTasksForDate(currentDate).map((task) => (
                  <div
                    key={task.id}
                    onClick={() => openTaskModal(task)}
                    className={`p-4 rounded-lg border-r-4 ${getStatusColor(task.status)} bg-card shadow hover:shadow-md transition-shadow cursor-pointer`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-3 h-3 rounded-full ${getPriorityColor(task.priority)} shrink-0`}
                        ></span>
                        <h3 className="text-lg font-medium text-foreground truncate">
                          {task.title}
                        </h3>
                        <CompanyTag name={task.companyName} className="shrink-0" />
                      </div>
                      <span
                        className={`px-2 py-1 text-xs rounded-full ${
                          task.status === "completed"
                            ? "bg-success/10 text-success"
                            : task.status === "in_progress"
                              ? "bg-primary/10 text-primary"
                              : task.status === "pending"
                                ? "bg-warning/10 text-warning"
                                : "bg-muted text-foreground"
                        }`}
                      >
                        {getStatusText(task.status)}
                      </span>
                    </div>

                    {task.description && (
                      <p className="text-foreground text-sm mb-3 line-clamp-2">
                        {task.description}
                      </p>
                    )}

                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                      <div className="flex items-center">
                        <UserCircleIcon className="h-4 w-4 ms-1" />
                        {task.assignedToName}
                      </div>
                      <div className="flex items-center">
                        <span className="ms-2">التقدم: {task.progress}%</span>
                        <div className="w-20 bg-muted rounded-full h-2">
                          <div
                            className="bg-primary h-2 rounded-full"
                            style={{ width: `${task.progress}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {/* Task Stats */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-card rounded-lg shadow p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">مهام هذا الشهر</p>
              <p className="text-2xl font-bold text-foreground">{monthTasks.length}</p>
            </div>
            <CalendarIcon className="h-10 w-10 text-primary" />
          </div>
        </div>
        <div className="bg-card rounded-lg shadow p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">مكتملة</p>
              <p className="text-2xl font-bold text-success">
                {
                  monthTasks.filter((t) => t.status === "completed").length
                }
              </p>
            </div>
            <div className="h-10 w-10 bg-success/10 rounded-full flex items-center justify-center">
              <span className="text-success text-lg">✓</span>
            </div>
          </div>
        </div>
        <div className="bg-card rounded-lg shadow p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">قيد التنفيذ</p>
              <p className="text-2xl font-bold text-primary">
                {
                  monthTasks.filter((t) => t.status === "in_progress").length
                }
              </p>
            </div>
            <ClockIcon className="h-10 w-10 text-primary" />
          </div>
        </div>
        <div className="bg-card rounded-lg shadow p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">متأخرة</p>
              <p className="text-2xl font-bold text-destructive">
                {
                  monthTasks.filter((t) => isOverdue(t.dueDate, t.status)).length
                }
              </p>
            </div>
            <ExclamationTriangleIcon className="h-10 w-10 text-destructive" />
          </div>
        </div>
      </div>

      {/* Task Modal */}
      {showTaskModal && selectedTask && (
        <div className="fixed inset-0 bg-black/50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-lg shadow-lg rounded-md bg-card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-medium text-foreground">
                تفاصيل المهمة
              </h3>
              <button
                onClick={() => setShowTaskModal(false)}
                className="text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="text-xl font-bold text-foreground">
                    {selectedTask.title}
                  </h4>
                  <CompanyTag name={selectedTask.companyName} />
                </div>
                <p className="text-foreground mt-2">{selectedTask.description}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="bg-muted p-3 rounded-lg">
                  <span className="text-sm text-muted-foreground">المشروع</span>
                  <p className="font-medium">
                    {selectedTask.projectName || "غير محدد"}
                  </p>
                </div>
                <div className="bg-muted p-3 rounded-lg">
                  <span className="text-sm text-muted-foreground">المسؤول</span>
                  <p className="font-medium">{selectedTask.assignedToName}</p>
                </div>
                <div className="bg-muted p-3 rounded-lg">
                  <span className="text-sm text-muted-foreground">الحالة</span>
                  <p className="font-medium">
                    {getStatusText(selectedTask.status)}
                  </p>
                </div>
                <div className="bg-muted p-3 rounded-lg">
                  <span className="text-sm text-muted-foreground">التقدم</span>
                  <p className="font-medium">{selectedTask.progress}%</p>
                </div>
              </div>

              <div className="flex justify-end space-x-2 space-x-reverse">
                <button
                  onClick={() => setShowTaskModal(false)}
                  className="px-4 py-2 bg-muted text-foreground rounded-md hover:bg-muted"
                >
                  إغلاق
                </button>
                <Link
                  to={inRecordCompany(`/tasks/${selectedTask.id}`, selectedTask.companyId)}
                  className="px-4 py-2 bg-primary text-white rounded-md hover:bg-primary"
                >
                  عرض التفاصيل
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CalendarView;
