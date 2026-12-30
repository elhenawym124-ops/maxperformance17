import React from "react";
import {
  CheckCircle2,
  Circle,
  Clock,
  Sparkles,
  ArrowRight,
  Flame,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { CompanyTag } from "../../../components/common/CompanyScopeSelect";
import { isOverdue as isTaskOverdue, toLocalDay } from "../tasks-page/helpers";
import type { Task, TaskStatus } from "../types";

export interface TodayTasksFocusStripProps {
  tasks: Task[];
  onTaskStatusChange: (taskId: string, status: TaskStatus) => void;
  onOpenTaskDetails: (task: Task) => void;
  onSelectTodayFilter?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  collapsible?: boolean;
}

export const TodayTasksFocusStrip: React.FC<TodayTasksFocusStripProps> = ({
  tasks,
  onTaskStatusChange,
  onOpenTaskDetails,
  onSelectTodayFilter,
  isExpanded = true,
  onToggleExpand,
  collapsible = false,
}) => {
  const [internalExpanded, setInternalExpanded] = React.useState(true);
  const activeExpanded = isExpanded !== undefined ? isExpanded : internalExpanded;

  const todayStr = toLocalDay();

  // Filter tasks that are due today or overdue & still open
  const todayTasks = React.useMemo(() => {
    return tasks.filter((t) => {
      if (!t.dueDate) return false;
      const due = toLocalDay(t.dueDate);
      const isOpen = t.status !== "completed" && t.status !== "cancelled";
      return due === todayStr || (due < todayStr && isOpen);
    });
  }, [tasks, todayStr]);

  const completedTodayCount = todayTasks.filter((t) => t.status === "completed").length;
  const pendingTodayCount = todayTasks.filter((t) => t.status !== "completed" && t.status !== "cancelled").length;

  if (todayTasks.length === 0 || !activeExpanded) {
    return null;
  }

  const allDone = pendingTodayCount === 0 && todayTasks.length > 0;

  const handleToggle = () => {
    if (onToggleExpand) {
      onToggleExpand();
    } else {
      setInternalExpanded((prev) => !prev);
    }
  };

  return (
    <section
      aria-label="مهام اليوم"
      className="rounded-xl border border-primary/20 bg-gradient-to-r from-primary/[0.04] via-card to-card p-2.5 sm:p-3 shadow-xs transition-all"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        {/* Header / counter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex size-6.5 items-center justify-center rounded-lg bg-primary/10 text-primary">
            {allDone ? (
              <Sparkles className="size-3.5 text-success animate-spin-slow" />
            ) : (
              <Flame className="size-3.5 text-warning" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs sm:text-sm font-bold text-foreground">
                مهام اليوم المستحقة
              </h2>
              <Badge
                variant="outline"
                className={`rounded-full px-2 py-0 text-[10px] font-semibold tabular-nums font-mono ${
                  allDone
                    ? "border-success/20 bg-success/10 text-success dark:text-success"
                    : "border-primary/25 bg-primary/10 text-primary"
                }`}
              >
                {completedTodayCount} من {todayTasks.length} مكتمل
              </Badge>
            </div>
          </div>
        </div>

        {/* View all today action + collapse */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto">
          {onSelectTodayFilter ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onSelectTodayFilter}
              className="h-6.5 gap-1 text-[11px] text-primary hover:text-primary/80"
            >
              <span>عرض الكل ({todayTasks.length})</span>
              <ArrowRight className="size-3 rtl:rotate-180" />
            </Button>
          ) : null}

          {(collapsible || onToggleExpand) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleToggle}
              className="h-6.5 px-1.5 text-muted-foreground hover:text-foreground"
              title="طي مهام اليوم"
            >
              <ChevronUp className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Task pills list */}
      <div className="mt-2.5 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
        {todayTasks.slice(0, 6).map((task) => {
          const isDone = task.status === "completed";
          const isOverdue = isTaskOverdue(task.dueDate, task.status);

          return (
            <div
              key={task.id}
              className={`group flex items-center justify-between gap-2 rounded-xl border p-2 transition-all ${
                isDone
                  ? "border-border/40 bg-muted/30 opacity-70"
                  : isOverdue
                  ? "border-destructive/25 bg-destructive/[0.03] hover:border-destructive/40"
                  : "border-border/60 bg-card hover:border-primary/30 hover:bg-card/90"
              }`}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onTaskStatusChange(
                      task.id,
                      isDone ? "in_progress" : "completed",
                    )
                  }
                  title={isDone ? "تعليم كغير مكتمل" : "إنجاز المهمة الآن"}
                  className="shrink-0 text-muted-foreground hover:text-primary transition-colors focus:outline-none"
                >
                  {isDone ? (
                    <CheckCircle2 className="size-4 text-success" />
                  ) : (
                    <Circle className="size-4 hover:scale-110 transition-transform" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onOpenTaskDetails(task)}
                  className="min-w-0 flex-1 text-right focus:outline-none"
                >
                  <p
                    className={`truncate text-xs font-medium transition-colors ${
                      isDone
                        ? "line-through text-muted-foreground"
                        : "text-foreground group-hover:text-primary"
                    }`}
                  >
                    {task.title}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    <CompanyTag name={task.companyName} />
                    {task.projectName ? (
                      <span className="truncate max-w-[120px]">{task.projectName}</span>
                    ) : null}
                    {task.assignedToName ? (
                      <>
                        <span>•</span>
                        <span className="truncate">{task.assignedToName}</span>
                      </>
                    ) : null}
                  </div>
                </button>
              </div>

              {isOverdue ? (
                <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[9px] font-semibold text-destructive dark:text-destructive">
                  متأخرة
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
};
