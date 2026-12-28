import React from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "../../../components/ui/button";
import { TaskWorkspaceControlBar } from "../components/TaskWorkspaceControlBar";
import { GoalProgressStrip } from "../components/GoalProgressStrip";
import { TaskTable } from "../components/TaskTable";
import { TaskTablePagination } from "../components/task-table/TaskTablePagination";
import { TodayTasksFocusStrip } from "../components/TodayTasksFocusStrip";
import { TaskProjectGroupView } from "../components/TaskProjectGroupView";
import { TaskWorkspaceEmptyState } from "../components/TaskWorkspaceEmptyState";
import {
  createInitialTaskDraft,
} from "./types";
import {
  getStatusIcon,
  getStatusColor,
  getStatusText,
  getPriorityColor,
  getPriorityText,
  isOverdue,
  toLocalDay,
} from "./helpers";
import type { useTasksPageController } from "./useTasksPageController";

interface TasksMainTabProps {
  controller: ReturnType<typeof useTasksPageController>;
}

export const TasksMainTab: React.FC<TasksMainTabProps> = ({ controller }) => {
  const {
    safeTasks,
    updateTaskStatus,
    setSelectedTask,
    setShowTaskModal,
    setQuickFilter,
    loadError,
    fetchTasks,
    reloadAll,
    taskFilter,
    hasCommandState,
    selectedTasksCount,
    filteredAndSortedTasks,
    operatorHeadline,
    operatorDescription,
    taskStats,
    setShowFilterSidebar,
    setShowCreateTaskModal,
    setShowCreateProjectModal,
    setShowCreateGoalModal,
    exportToCSV,
    scrollToBulkActions,
    workspaceSettings,
    users,
    loading,
    searchQuery,
    setSearchQuery,
    setCurrentPage,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
    filters,
    setFilters,
    projects,
    categories,
    setTaskFilter,
    hideCompleted,
    setHideCompleted,
    itemsPerPage,
    setItemsPerPage,
    selectedTasks,
    bulkActionsRef,
    handleBulkStatusChange,
    handleBulkDelete,
    setSelectedTasks,
    isApprover,
    goals,
    handleApplyPresetTemplate,
    viewMode,
    quickFilteredTasks,
    quickFilter,
    handleOpenProjectWorkspace,
    setEditingTask,
    setShowEditTaskModal,
    deleteTask,
    activeUserId,
    user,
    setNewTask,
    handleViewModeChange,
    isManagerOrAdmin,
    serverStats,
    formatDate,
    formatPrice,
    handleSelectTask,
    handleSelectAll,
    duplicateTask,
    currentPage,
    totalPages,
    serverTotalTasks,
    isTodayStripOpen,
    setIsTodayStripOpen,
    isGoalsStripOpen,
    setIsGoalsStripOpen,
    todayTasks,
  } = controller;

  // The loaded page alone misses tasks that are due today but further down the list.
  const stripTasks = React.useMemo(() => {
    const loaded = new Set(safeTasks.map((t) => t.id));
    return [...safeTasks, ...todayTasks.filter((t) => !loaded.has(t.id))];
  }, [safeTasks, todayTasks]);

  const todayDueCount = React.useMemo(() => {
    const today = toLocalDay();
    return stripTasks.filter((t) => {
      if (!t.dueDate) return false;
      const isOpen = t.status !== "completed" && t.status !== "cancelled";
      return toLocalDay(t.dueDate) <= today && isOpen;
    }).length;
  }, [stripTasks]);

  const showTodayTasks = () => {
    const today = toLocalDay();
    setQuickFilter("today");
    setFilters({ ...filters, status: "", dueDateFrom: today, dueDateTo: today });
  };

  const isFiltered = hasCommandState || quickFilter !== "all";
  // Only finished tasks are left and they are hidden: this is not a new, empty workspace.
  const onlyHiddenTasks = !isFiltered && (serverStats?.totalTasks ?? 0) > 0;
  const resetFilters = () => {
    setSearchQuery("");
    setTaskFilter("all");
    setQuickFilter("all");
    setFilters({
      projectId: "",
      categoryId: "",
      status: "",
      priority: "",
      assignedTo: "",
      dueDateFrom: "",
      dueDateTo: "",
    });
    setHideCompleted(!onlyHiddenTasks);
    setCurrentPage(1);
  };

  return (
    <section className="space-y-2.5">
      {loadError && (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 p-3 text-center">
          <p className="text-sm font-medium text-destructive dark:text-destructive mb-1.5">
            {loadError}
          </p>
          <Button
            size="sm"
            variant="outline"
            onClick={fetchTasks}
            className="gap-1.5 rounded-xl border-destructive/30 text-destructive hover:bg-destructive/15"
          >
            <ArrowPathIcon className="h-4 w-4" />
            إعادة المحاولة
          </Button>
        </div>
      )}

      {/* Unified Single-Surface Cockpit Bar (Zero Duplicate Headers) */}
      <TaskWorkspaceControlBar
        headline={operatorHeadline}
        taskStats={taskStats}
        visibleTasksCount={filteredAndSortedTasks.length}
        selectedTasksCount={selectedTasksCount}
        showOverdueIndicators={workspaceSettings.highlightOverdue}
        onExportToCSV={exportToCSV}
        onScrollToBulkActions={scrollToBulkActions}
        onOpenCreateProject={
          workspaceSettings.showProjectShortcut
            ? () => setShowCreateProjectModal(true)
            : undefined
        }
        onOpenCreateGoal={
          setShowCreateGoalModal
            ? () => setShowCreateGoalModal(true)
            : undefined
        }
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        setCurrentPage={setCurrentPage}
        taskFilter={taskFilter}
        setTaskFilter={setTaskFilter}
        quickFilter={quickFilter}
        setQuickFilter={setQuickFilter}
        filters={filters}
        setFilters={setFilters}
        projects={projects}
        categories={categories}
        users={users}
        hideCompleted={hideCompleted}
        setHideCompleted={setHideCompleted}
        viewMode={viewMode}
        onViewModeChange={handleViewModeChange}
        sortBy={sortBy}
        setSortBy={setSortBy}
        sortOrder={sortOrder}
        setSortOrder={setSortOrder}
        todayTasksCount={todayDueCount}
        showTodayStrip={isTodayStripOpen}
        onToggleTodayStrip={() => setIsTodayStripOpen?.(!isTodayStripOpen)}
        goalsCount={goals?.length || 0}
        showGoalsStrip={isGoalsStripOpen}
        onToggleGoalsStrip={() => setIsGoalsStripOpen?.(!isGoalsStripOpen)}
        onCreateTask={() => setShowCreateTaskModal(true)}
        setShowCreateTaskModal={setShowCreateTaskModal}
        onOpenFilters={() => setShowFilterSidebar(true)}
      />

      {isTodayStripOpen && (
        <TodayTasksFocusStrip
          tasks={stripTasks}
          onTaskStatusChange={updateTaskStatus}
          onOpenTaskDetails={(t) => {
            setSelectedTask(t);
            setShowTaskModal(true);
          }}
          onSelectTodayFilter={showTodayTasks}
          isExpanded={isTodayStripOpen}
          onToggleExpand={() => setIsTodayStripOpen?.(false)}
          collapsible
        />
      )}

      {isGoalsStripOpen && (
        <GoalProgressStrip
          goals={goals}
          onOpenCreateGoal={
            isManagerOrAdmin ? () => setShowCreateGoalModal(true) : undefined
          }
          isExpanded={isGoalsStripOpen}
          onToggleExpand={() => setIsGoalsStripOpen?.(false)}
          collapsible
        />
      )}

      {selectedTasks.length > 0 ? (
        <div
          ref={bulkActionsRef}
          className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 animate-in fade-in-50 duration-150"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-foreground tabular-nums">
              تم تحديد {selectedTasks.length} مهمة
            </span>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7.5 rounded-lg px-2.5 text-xs"
                onClick={() => handleBulkStatusChange("in_progress")}
              >
                بدء التنفيذ
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7.5 rounded-lg border-success/30 bg-success/10 px-2.5 text-xs text-success hover:bg-success/15 dark:text-success"
                onClick={() => handleBulkStatusChange("completed")}
              >
                إكمال
              </Button>
              {isApprover && (
                <Button
                  type="button"
                  size="sm"
                  className="h-7.5 rounded-lg bg-success hover:bg-success text-white px-2.5 text-xs font-medium"
                  onClick={() => handleBulkStatusChange("completed")}
                  title="اعتماد المهام المحددة"
                >
                  اعتماد
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7.5 rounded-lg border-destructive/30 bg-destructive/10 px-2.5 text-xs text-destructive hover:bg-destructive/15 dark:text-destructive"
                onClick={handleBulkDelete}
              >
                حذف
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7.5 rounded-lg px-2.5 text-xs text-muted-foreground"
                onClick={() => setSelectedTasks([])}
              >
                إلغاء التحديد
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {safeTasks.length === 0 && !loading ? (
        <TaskWorkspaceEmptyState
          onOpenCreateTask={() => setShowCreateTaskModal(true)}
          onOpenCreateProject={() => setShowCreateProjectModal(true)}
          onApplyPresetTemplate={handleApplyPresetTemplate}
          hasActiveFilters={isFiltered || onlyHiddenTasks}
          onResetFilters={resetFilters}
        />
      ) : viewMode === "grouped" ? (
        <>
        <TaskProjectGroupView
          comfortable={workspaceSettings.density === "comfortable"}
          projects={projects}
          tasks={quickFilteredTasks}
          allTasks={safeTasks}
          quickFilter={quickFilter}
          onQuickFilterChange={setQuickFilter}
          onOpenProject={handleOpenProjectWorkspace}
          onTaskStatusChange={updateTaskStatus}
          onOpenTaskDetails={(t) => {
            setSelectedTask(t);
            setShowTaskModal(true);
          }}
          onEditTask={(t) => {
            setEditingTask(t);
            setShowEditTaskModal(true);
          }}
          onDeleteTask={deleteTask}
          onCreateTaskInProject={(projId) => {
            setNewTask({
              ...createInitialTaskDraft(
                activeUserId || "",
                user?.name || ""
              ),
              projectId: projId,
            });
            setShowCreateTaskModal(true);
          }}
          onOpenCreateTask={(projId) => {
            setNewTask({
              ...createInitialTaskDraft(
                activeUserId || "",
                user?.name || ""
              ),
              projectId: projId || "",
            });
            setShowCreateTaskModal(true);
          }}
          onCreateTaskStandalone={() => setShowCreateTaskModal(true)}
          onCreateProject={() => setShowCreateProjectModal(true)}
          viewMode={viewMode}
          onToggleViewMode={handleViewModeChange}
          isApprover={isApprover}
          formatDate={formatDate}
          formatPrice={formatPrice}
          hideToolbar={true}
        />
        <TaskTablePagination
          currentPage={currentPage}
          setCurrentPage={setCurrentPage}
          totalPages={totalPages}
        />
        </>
      ) : (
        <div className="space-y-2">
          <TaskTable
            comfortable={workspaceSettings.density === "comfortable"}
            canApprove={isManagerOrAdmin}
            approverUserId={user?.id}
            userRole={user?.role}
            onReloadTasks={reloadAll || fetchTasks}
            paginatedTasks={quickFilteredTasks}
            filteredAndSortedTasks={quickFilteredTasks}
            searchQuery={searchQuery}
            selectedTasks={selectedTasks}
            loading={loading}
            sortBy={sortBy}
            sortOrder={sortOrder}
            handleSelectTask={handleSelectTask}
            handleSelectAll={handleSelectAll}
            isOverdue={isOverdue}
            getStatusColor={getStatusColor}
            getStatusText={getStatusText}
            getStatusIcon={getStatusIcon}
            getPriorityColor={getPriorityColor}
            getPriorityText={getPriorityText}
            formatDate={formatDate}
            updateTaskStatus={updateTaskStatus}
            deleteTask={deleteTask}
            duplicateTask={duplicateTask}
            setSelectedTask={setSelectedTask}
            setShowTaskModal={setShowTaskModal}
            setEditingTask={setEditingTask}
            setShowEditTaskModal={setShowEditTaskModal}
            currentPage={currentPage}
            setCurrentPage={setCurrentPage}
            totalPages={totalPages}
            serverTotalTasks={serverTotalTasks}
          />
        </div>
      )}
    </section>
  );
};
