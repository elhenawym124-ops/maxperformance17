import React from "react";
import { PlusIcon, TargetIcon, ZapIcon, ChevronUp } from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import type { GoalOption } from "../types";

export interface GoalProgressStripProps {
  goals: GoalOption[];
  /** Left out for people who may not create goals. */
  onOpenCreateGoal?: () => void;
  isExpanded?: boolean;
  onToggleExpand?: () => void;
  collapsible?: boolean;
}

const goalTypeBadgeMap: Record<string, { label: string; className: string }> = {
  DAILY: { label: "يومي", className: "border-info/30 bg-info/10 text-info dark:text-info" },
  WEEKLY: { label: "أسبوعي", className: "border-primary/30 bg-primary/10 text-primary dark:text-primary" },
  MONTHLY: { label: "شهري", className: "border-primary/30 bg-primary/10 text-primary dark:text-primary" },
  STRATEGIC: { label: "استراتيجي", className: "border-warning/30 bg-warning/10 text-warning dark:text-warning" },
  COMPANY: { label: "شركة", className: "border-success/30 bg-success/10 text-success dark:text-success" },
  DEPARTMENT: { label: "قسم", className: "border-primary/30 bg-primary/10 text-primary dark:text-primary" },
  PROJECT: { label: "مشروع", className: "border-success/30 bg-success/10 text-success dark:text-success" },
  EMPLOYEE: { label: "موظف", className: "border-destructive/30 bg-destructive/10 text-destructive dark:text-destructive" },
};

export const GoalProgressStrip: React.FC<GoalProgressStripProps> = ({
  goals,
  onOpenCreateGoal,
  isExpanded = true,
  onToggleExpand,
  collapsible = false,
}) => {
  if (isExpanded === false) {
    return null;
  }

  if (!goals || goals.length === 0) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border/70 bg-card/60 px-3.5 py-2 backdrop-blur-sm">
        <div className="flex items-center gap-2">
          <div className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <TargetIcon className="size-3.5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">
              أهداف العمل ومؤشرات الأداء
            </p>
            <p className="text-[10px] text-muted-foreground">
              اربط مهامك اليومية بأهداف محددة وتتبع التقدم التلقائي.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            hidden={!onOpenCreateGoal}
            onClick={onOpenCreateGoal}
            className="h-6.5 shrink-0 rounded-lg border-primary/30 bg-primary/5 px-2 text-[11px] font-medium text-primary hover:bg-primary/10"
          >
            <PlusIcon className="me-1 size-3" />
            أنشئ هدف
          </Button>
          {(collapsible || onToggleExpand) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleExpand}
              className="h-6.5 px-1.5 text-muted-foreground hover:text-foreground"
              title="طي أهداف العمل"
            >
              <ChevronUp className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <TargetIcon className="size-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            أهداف العمل النشطة ({goals.length})
          </span>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            hidden={!onOpenCreateGoal}
            onClick={onOpenCreateGoal}
            className="h-6 gap-1 px-2 text-[11px] font-medium text-primary hover:bg-primary/10 hover:text-primary"
          >
            <PlusIcon className="size-3" />
            أنشئ هدف
          </Button>
          {(collapsible || onToggleExpand) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onToggleExpand}
              className="h-6 px-1.5 text-muted-foreground hover:text-foreground"
              title="طي أهداف العمل"
            >
              <ChevronUp className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-thin">
        {goals.map((goal) => {
          const rawProgress = typeof goal.progress === "number" ? goal.progress : 0;
          const progress = Math.min(100, Math.max(0, Math.round(rawProgress)));
          const typeMeta = goalTypeBadgeMap[goal.goalType] || {
            label: goal.goalType,
            className: "border-border/60 bg-muted/50 text-foreground",
          };

          const targetNum = goal.targetValue ?? goal.target ?? 0;
          const currentNum = goal.currentValue ?? 0;
          const unitStr = goal.unit ? ` ${goal.unit}` : "";

          return (
            <div
              key={goal.id}
              className="flex min-w-[200px] max-w-[260px] shrink-0 flex-col justify-between rounded-xl border border-border/60 bg-card/80 p-2 shadow-xs transition-all hover:border-border"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-1.5">
                  <span
                    className="truncate text-xs font-medium text-foreground"
                    title={goal.title}
                  >
                    {goal.title}
                  </span>
                  <Badge
                    variant="outline"
                    className={`shrink-0 rounded-full px-1.5 py-0 text-[9px] font-medium leading-4 ${typeMeta.className}`}
                  >
                    {typeMeta.label}
                  </Badge>
                </div>

                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span className="tabular-nums font-mono font-medium text-foreground">
                    {currentNum} / {targetNum}
                    <span className="text-muted-foreground">{unitStr}</span>
                  </span>
                  <span className="tabular-nums font-mono font-semibold text-primary">
                    {progress}%
                  </span>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-muted/60">
                <div
                  className="h-full rounded-full bg-primary transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
