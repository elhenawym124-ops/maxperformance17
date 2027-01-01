import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import type { QueueItem, WorkloadEmployee } from "./types";

interface OwnerSelectProps {
  item: QueueItem;
  isEn: boolean;
  employees: WorkloadEmployee[];
  busy: boolean;
  onAssignOwner: (lead: QueueItem, userId: string | null) => void;
}

export function OwnerSelect({ item, isEn, employees, busy, onAssignOwner }: OwnerSelectProps) {
  const options = [...employees];
  if (item.assignedToId && !options.some((employee) => employee.id === item.assignedToId)) {
    options.unshift({
      id: item.assignedToId,
      name: item.assignedToName || item.assignedToId,
      online: false,
      availability: "",
      openCount: 0,
      todayConfirmedCount: 0,
      slaBreachedCount: 0,
      dailyAssignedCount: 0,
      dailyCap: 0,
      maxOpenLeads: 0,
    });
  }

  return (
    <Select
      value={item.assignedToId || "unassigned"}
      onValueChange={(value: string | null) =>
        onAssignOwner(item, value && value !== "unassigned" ? value : null)
      }
    >
      <SelectTrigger
        size="sm"
        disabled={busy}
        aria-label={isEn ? `Owner of ${item.studentName}` : `مسؤول ${item.studentName}`}
        className="h-8 w-full min-w-0 rounded-lg border-border/70 bg-card text-xs"
      >
        <SelectValue placeholder={isEn ? "Unassigned" : "غير موزّع"} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="unassigned">{isEn ? "Unassigned" : "غير موزّع"}</SelectItem>
        {options.map((employee) => (
          <SelectItem key={employee.id} value={employee.id}>
            {employee.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
