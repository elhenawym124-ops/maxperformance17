import { CalendarPlus, RefreshCw, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import type { QueueItem, WorkloadEmployee } from "./types";

interface BatchBarProps {
  isEn: boolean;
  selectedItems: QueueItem[];
  employees: WorkloadEmployee[];
  busy: boolean;
  onAssign: (userId: string) => void;
  onAutoDistribute: () => void;
  onPlaceEvent: () => void;
  onClear: () => void;
}

export function BatchBar({
  isEn,
  selectedItems,
  employees,
  busy,
  onAssign,
  onAutoDistribute,
  onPlaceEvent,
  onClear,
}: BatchBarProps) {
  const count = selectedItems.length;
  if (count === 0) return null;
  const allRequests = selectedItems.every((item) => item.kind === "DEMO_REQUEST");

  // 2.625rem, app shell only: the phone bottom nav (66px) minus the shell padding (24px).
  return (
    <div className="sticky bottom-0 z-20 sm:-bottom-12 lg:-bottom-6 max-lg:[.app-shell-content_&]:bottom-[calc(2.625rem+max(env(safe-area-inset-bottom,0px),var(--app-safe-bottom,0px)))] flex flex-wrap items-center gap-2 border-t border-border/70 bg-card px-3 py-2.5">
      <span className="text-xs font-semibold text-foreground">
        {isEn ? "Selected" : "محدد"}{" "}
        <span className="font-mono tabular-nums">{count}/100</span>
      </span>

      <Select value="" onValueChange={(value: string | null) => value && onAssign(value)}>
        <SelectTrigger
          size="sm"
          disabled={busy || count === 0}
          aria-label={isEn ? "Assign selected leads to an employee" : "تعيين اللحجوزات المحددة لموظف"}
          className="h-8 w-40 rounded-lg border-border/70 bg-card text-xs"
        >
          <SelectValue placeholder={isEn ? "Assign to employee" : "تعيين إلى موظف"} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="" disabled>
            {isEn ? "Assign to employee" : "تعيين إلى موظف"}
          </SelectItem>
          {employees.map((employee) => (
            <SelectItem key={employee.id} value={employee.id}>
              {employee.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <button
        type="button"
        disabled={busy}
        onClick={onAutoDistribute}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <RefreshCw className="size-3.5" aria-hidden="true" />
        <span>{isEn ? "Auto distribute" : "توزيع تلقائي"}</span>
      </button>

      {allRequests ? (
        <button
          type="button"
          disabled={busy}
          onClick={onPlaceEvent}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CalendarPlus className="size-3.5" aria-hidden="true" />
          <span>{isEn ? "Place in event" : "تسكين في فعالية"}</span>
        </button>
      ) : null}

      <button
        type="button"
        disabled={busy}
        onClick={onClear}
        className="ms-auto inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X className="size-3.5" aria-hidden="true" />
        <span>{isEn ? "Clear" : "مسح"}</span>
      </button>
    </div>
  );
}

export type { BatchBarProps };
