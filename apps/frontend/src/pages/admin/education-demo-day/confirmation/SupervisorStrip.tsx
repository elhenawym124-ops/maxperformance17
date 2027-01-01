import { useState } from "react";
import { BarChart3, MoreVertical, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import type { WorkloadEmployee, WorkloadResponse } from "./types";

interface SupervisorStripProps {
  isEn: boolean;
  workload: WorkloadResponse | null;
  activeAssignee: string;
  reportOpen: boolean;
  onToggleReport: () => void;
  onFilterAssignee: (assignee: string) => void;
  onRunDistribution: () => Promise<void>;
  onRebalance: (employee: WorkloadEmployee) => Promise<void>;
}

export function SupervisorStrip({
  isEn,
  workload,
  activeAssignee,
  reportOpen,
  onToggleReport,
  onFilterAssignee,
  onRunDistribution,
  onRebalance,
}: SupervisorStripProps) {
  const [distributing, setDistributing] = useState(false);
  const [rebalanceTarget, setRebalanceTarget] = useState<WorkloadEmployee | null>(null);
  const [rebalancing, setRebalancing] = useState(false);

  const unassignedCount = Number(workload?.unassignedCount || 0);
  const employees = workload?.employees || [];

  const handleRun = async () => {
    if (distributing || unassignedCount <= 0) return;
    setDistributing(true);
    try {
      await onRunDistribution();
    } catch {
      // Parent already reports the failure.
    } finally {
      setDistributing(false);
    }
  };

  const handleRebalance = async () => {
    if (!rebalanceTarget || rebalancing) return;
    setRebalancing(true);
    try {
      await onRebalance(rebalanceTarget);
      setRebalanceTarget(null);
    } catch {
      // Parent already reports the failure.
    } finally {
      setRebalancing(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto scrollbar-none">
          {unassignedCount > 0 || activeAssignee === "unassigned" ? (
            <>
              <button
                type="button"
                onClick={() => onFilterAssignee(activeAssignee === "unassigned" ? "all" : "unassigned")}
                aria-pressed={activeAssignee === "unassigned"}
                className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  activeAssignee === "unassigned"
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-warning/40 bg-warning/10 text-foreground hover:bg-warning/20"
                }`}
              >
                <span>{isEn ? "Unassigned" : "غير موزّع"}</span>
                <span className="font-mono tabular-nums">{unassignedCount}</span>
              </button>

              <button
                type="button"
                onClick={handleRun}
                disabled={distributing || unassignedCount <= 0}
                className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-transparent bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw className={`size-3.5 ${distributing ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{isEn ? "Distribute now" : "وزّع الآن"}</span>
              </button>

              <span className="h-6 w-px shrink-0 bg-border" aria-hidden="true" />
            </>
          ) : null}

          {employees.map((employee) => {
            const active = activeAssignee === employee.id;
            const openText =
              Number(employee.maxOpenLeads || 0) > 0
                ? `${employee.openCount}/${employee.maxOpenLeads}`
                : String(employee.openCount);
            const chipLabel = isEn
              ? `${employee.name}: ${openText} open, ${employee.todayConfirmedCount} confirmed today`
              : `${employee.name}: ${openText} مفتوح، ${employee.todayConfirmedCount} مؤكد اليوم`;
            return (
              <div
                key={employee.id}
                className={`flex shrink-0 items-stretch rounded-lg border bg-card transition-colors ${
                  active ? "border-primary" : "border-border/70"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onFilterAssignee(active ? "all" : employee.id)}
                  aria-pressed={active}
                  aria-label={chipLabel}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-s-lg px-2.5 text-xs transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    active ? "bg-primary/10 text-foreground" : "text-foreground"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    title={employee.online ? (isEn ? "Online" : "متصل") : isEn ? "Offline" : "غير متصل"}
                    className={`size-2 shrink-0 rounded-full ${employee.online ? "bg-success" : "bg-muted-foreground"}`}
                  />
                  <span className="max-w-32 truncate font-medium">{employee.name}</span>
                  <span className="font-mono tabular-nums text-foreground" title={isEn ? "Open leads" : "حجوزات مفتوحة"}>
                    {openText}
                  </span>
                  {employee.todayConfirmedCount > 0 ? (
                    <span className="tabular-nums text-success">
                      {employee.todayConfirmedCount} {isEn ? "confirmed" : "مؤكد"}
                    </span>
                  ) : null}
                  {employee.slaBreachedCount > 0 ? (
                    <span className="font-semibold tabular-nums text-destructive">
                      {employee.slaBreachedCount} {isEn ? "late" : "متأخر"}
                    </span>
                  ) : null}
                </button>
                <span className="w-px bg-border/70" aria-hidden="true" />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label={isEn ? `Options for ${employee.name}` : `خيارات ${employee.name}`}
                      className="grid w-7 place-items-center rounded-e-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <MoreVertical className="size-3.5" aria-hidden="true" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" dir={isEn ? "ltr" : "rtl"} className="w-56">
                    <DropdownMenuItem
                      className="gap-2 text-xs"
                      disabled={employee.openCount <= 0}
                      onClick={() => setRebalanceTarget(employee)}
                    >
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                      {isEn ? "Move their leads to teammates" : "نقل الحجوزات لباقي الفريق"}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onToggleReport}
          aria-expanded={reportOpen}
          aria-label={isEn ? "Team report" : "تقرير الفريق"}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
            reportOpen
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border/70 bg-card text-foreground hover:bg-muted"
          }`}
        >
          <BarChart3 className="size-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">{isEn ? "Team report" : "تقرير الفريق"}</span>
        </button>
      </div>

      <Dialog
        open={rebalanceTarget !== null}
        onOpenChange={(open: boolean) => {
          if (!open && !rebalancing) setRebalanceTarget(null);
        }}
      >
        <DialogContent className="rounded-xl border border-border/70 bg-card p-4 text-foreground sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">
              {isEn ? "Move leads to teammates" : "نقل الحجوزات لباقي الفريق"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isEn
              ? `Move ${rebalanceTarget?.openCount || 0} leads from ${rebalanceTarget?.name || ""} to teammates?`
              : `نقل ${rebalanceTarget?.openCount || 0} حجز من ${rebalanceTarget?.name || ""} لباقي الفريق؟`}
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={rebalancing}
              onClick={() => setRebalanceTarget(null)}
              className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] disabled:opacity-50"
            >
              {isEn ? "Cancel" : "إلغاء"}
            </button>
            <button
              type="button"
              disabled={rebalancing}
              onClick={handleRebalance}
              className="inline-flex h-8 items-center rounded-lg border border-transparent bg-primary px-3 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] disabled:opacity-50"
            >
              {isEn ? "Move" : "نقل"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
