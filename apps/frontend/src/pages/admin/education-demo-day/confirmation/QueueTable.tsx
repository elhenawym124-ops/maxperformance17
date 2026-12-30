import { Fragment } from "react";
import { Checkbox } from "../../../../components/ui/checkbox";
import type { CallCycleConfig, LeadActionHandlers, QueueItem, WorkloadEmployee } from "./types";
import { leadKey, sourceLabel } from "./format";
import { formatCairoDateTime } from "./time";
import { LeadActions } from "./LeadActions";
import { AttemptsCell, NextStepCell } from "./LeadMeta";
import { OwnerSelect } from "./OwnerSelect";

interface QueueTableProps {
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
}

function locationLabel(item: QueueItem, isEn: boolean): string {
  if (item.branchName) return item.branchName;
  if (item.locationType === "ONLINE") return isEn ? "Online" : "أونلاين";
  if (item.locationType === "OFFLINE") return isEn ? "Offline" : "أوفلاين";
  return "—";
}

export function QueueTable({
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
}: QueueTableProps) {
  const allSelected = items.length > 0 && items.every((item) => Boolean(selected[leadKey(item)]));
  const someSelected = !allSelected && items.some((item) => Boolean(selected[leadKey(item)]));

  return (
    <div className="hidden w-full overflow-x-auto md:block">
      <table className="w-full min-w-[960px] border-collapse text-start" dir={isEn ? "ltr" : "rtl"}>
        <thead>
          <tr className="border-b border-border/70 bg-muted/30 text-[11px] font-semibold text-muted-foreground">
            {isSupervisor ? (
              <th className="w-9 px-3 py-2 text-start">
                <Checkbox
                  aria-label={isEn ? "Select visible leads" : "اختيار اللحجوزات الظاهرة"}
                  checked={allSelected}
                  indeterminate={someSelected}
                  onCheckedChange={onSelectAll}
                />
              </th>
            ) : null}
            <th className="px-3 py-2 text-start">{isEn ? "Student" : "الطالب"}</th>
            <th className="px-3 py-2 text-start">{isEn ? "Branch / Event" : "الفرع / الفعالية"}</th>
            <th className="px-3 py-2 text-start">{isEn ? "Source" : "المصدر"}</th>
            <th className="px-3 py-2 text-start">{isEn ? "Owner" : "المسؤول"}</th>
            <th className="px-3 py-2 text-start">{isEn ? "Last call" : "آخر اتصال"}</th>
            <th className="px-3 py-2 text-start">{isEn ? "Next step" : "الخطوة التالية"}</th>
            <th className="px-3 py-2 text-end">{isEn ? "Actions" : "الإجراءات"}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const key = leadKey(item);
            const busy = busyKeys.has(key);
            return (
              <Fragment key={key}>
              <tr className={item.notes ? "" : "border-b border-border/70 last:border-b-0"}>
                {isSupervisor ? (
                  <td className="px-3 py-2.5 align-middle">
                    <Checkbox
                      aria-label={isEn ? `Select ${item.studentName}` : `اختيار ${item.studentName}`}
                      checked={Boolean(selected[key])}
                      onCheckedChange={() => onToggleSelect(item)}
                    />
                  </td>
                ) : null}
                <td className="px-3 py-2.5 align-middle">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="truncate text-xs font-semibold text-foreground">{item.studentName}</span>
                    {item.guardianName ? (
                      <span className="truncate text-[11px] text-muted-foreground">{item.guardianName}</span>
                    ) : null}
                    <span className="text-[11px] text-muted-foreground">
                      <span dir="ltr" className="font-mono tabular-nums">
                        {item.phone}
                      </span>
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <div className="flex flex-col gap-0.5">
                    <span className="text-xs text-foreground">{locationLabel(item, isEn)}</span>
                    {item.demoDayTitle ? (
                      <>
                        <span className="text-[11px] text-muted-foreground">{item.demoDayTitle}</span>
                        {item.demoDayAt ? (
                          <span className="text-[11px] text-muted-foreground">
                            {formatCairoDateTime(item.demoDayAt, isEn)}
                          </span>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-2.5 align-middle text-xs text-muted-foreground">
                  {sourceLabel(item.sourceChannel, isEn)}
                </td>
                <td className="px-3 py-2.5 align-middle">
                  {isSupervisor ? (
                    <OwnerSelect
                      item={item}
                      isEn={isEn}
                      employees={employees}
                      busy={busy}
                      onAssignOwner={actions.onAssignOwner}
                    />
                  ) : (
                    <span className="text-xs text-foreground">{item.assignedToName || "—"}</span>
                  )}
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <AttemptsCell item={item} callCycle={callCycle} isEn={isEn} />
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <NextStepCell item={item} now={now} isEn={isEn} />
                </td>
                <td className="px-3 py-2.5 align-middle">
                  <LeadActions
                    item={item}
                    isEn={isEn}
                    now={now}
                    busy={busy}
                    actions={actions}
                  />
                </td>
              </tr>
              {item.notes ? (
                <tr className="border-b border-border/70 last:border-b-0">
                  {isSupervisor ? <td /> : null}
                  <td colSpan={7} className="px-3 pb-3 text-xs leading-relaxed text-foreground">
                    <p className="max-w-[90ch] whitespace-pre-line break-words">{item.notes}</p>
                  </td>
                </tr>
              ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
