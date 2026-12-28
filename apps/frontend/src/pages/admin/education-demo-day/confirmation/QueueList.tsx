import { Checkbox } from "../../../../components/ui/checkbox";
import type { CallCycleConfig, LeadActionHandlers, QueueItem, WorkloadEmployee } from "./types";
import { leadKey } from "./format";
import { formatCairoDateTime } from "./time";
import { LeadActions } from "./LeadActions";
import { AttemptsCell, NextStepCell } from "./LeadMeta";
import { OwnerSelect } from "./OwnerSelect";

interface QueueListProps {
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
}

function locationLabel(item: QueueItem, isEn: boolean): string {
  if (item.branchName) return item.branchName;
  if (item.locationType === "ONLINE") return isEn ? "Online" : "أونلاين";
  if (item.locationType === "OFFLINE") return isEn ? "Offline" : "أوفلاين";
  return "—";
}

export function QueueList({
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
}: QueueListProps) {
  return (
    <div className="md:hidden">
      {items.map((item) => {
        const key = leadKey(item);
        const busy = busyKeys.has(key);
        return (
          <div key={key} className="border-t border-border/70 p-3 first:border-t-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 items-start gap-2">
                {isSupervisor ? (
                  <Checkbox
                    className="mt-0.5"
                    aria-label={isEn ? `Select ${item.studentName}` : `اختيار ${item.studentName}`}
                    checked={Boolean(selected[key])}
                    onCheckedChange={() => onToggleSelect(item)}
                  />
                ) : null}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground">{item.studentName}</div>
                  {item.guardianName ? (
                    <div className="truncate text-[11px] text-muted-foreground">{item.guardianName}</div>
                  ) : null}
                </div>
              </div>
              <NextStepCell item={item} now={now} isEn={isEn} />
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
              <span dir="ltr" className="font-mono tabular-nums">
                {item.phone}
              </span>
              <span aria-hidden="true">·</span>
              <span>{locationLabel(item, isEn)}</span>
              {item.demoDayTitle ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{item.demoDayTitle}</span>
                  {item.demoDayAt ? <span>{formatCairoDateTime(item.demoDayAt, isEn)}</span> : null}
                </>
              ) : null}
              <span aria-hidden="true">·</span>
              <AttemptsCell item={item} callCycle={callCycle} isEn={isEn} />
            </div>

            {item.notes ? (
              <p className="mt-2 whitespace-pre-line break-words text-xs leading-relaxed text-foreground">{item.notes}</p>
            ) : null}

            {isSupervisor ? (
              <div className="mt-2">
                <OwnerSelect
                  item={item}
                  isEn={isEn}
                  employees={employees}
                  busy={busy}
                  onAssignOwner={actions.onAssignOwner}
                />
              </div>
            ) : null}

            <div className="mt-3">
              <LeadActions
                item={item}
                isEn={isEn}
                now={now}
                busy={busy}
                stacked
                actions={actions}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
