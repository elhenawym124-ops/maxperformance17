import { Checkbox } from "../../../../components/ui/checkbox";
import type { CallCycleConfig, LeadActionHandlers, QueueItem, WorkloadEmployee } from "./types";
import { leadKey } from "./format";
import { LeadRow } from "./LeadRow";

interface QueueRowsProps {
  items: QueueItem[];
  isEn: boolean;
  callCycle: CallCycleConfig;
  now: number;
  isSupervisor: boolean;
  employees: WorkloadEmployee[];
  selected: Record<string, QueueItem>;
  busyKeys: Set<string>;
  actions: LeadActionHandlers;
  onToggleSelect: (item: QueueItem) => void;
  onSelectAll: () => void;
  onShowSamePhone?: (phone: string) => void;
}

export function QueueRows({
  items,
  isEn,
  callCycle,
  now,
  isSupervisor,
  employees,
  selected,
  busyKeys,
  actions,
  onToggleSelect,
  onSelectAll,
  onShowSamePhone,
}: QueueRowsProps) {
  const selectedCount = items.filter((item) => Boolean(selected[leadKey(item)])).length;
  const allSelected = items.length > 0 && selectedCount === items.length;

  return (
    <>
      {isSupervisor ? (
        <div className="flex items-center gap-3 border-b border-border/70 bg-muted/30 px-3 py-1.5 text-[11px] font-semibold text-muted-foreground">
          <Checkbox
            aria-label={isEn ? "Select visible leads" : "اختيار الحجوزات الظاهرة"}
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            onCheckedChange={onSelectAll}
          />
          <span aria-hidden="true">{isEn ? "Select page" : "تحديد الصفحة"}</span>
        </div>
      ) : null}
      <ul>
        {items.map((item) => {
          const key = leadKey(item);
          return (
            <LeadRow
              key={key}
              item={item}
              isEn={isEn}
              callCycle={callCycle}
              now={now}
              isSupervisor={isSupervisor}
              employees={employees}
              selected={Boolean(selected[key])}
              busy={busyKeys.has(key)}
              actions={actions}
              onToggleSelect={onToggleSelect}
              onShowSamePhone={onShowSamePhone}
            />
          );
        })}
      </ul>
    </>
  );
}
