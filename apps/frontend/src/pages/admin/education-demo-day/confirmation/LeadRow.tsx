import { Checkbox } from "../../../../components/ui/checkbox";
import type { CallCycleConfig, LeadActionHandlers, QueueItem, WorkloadEmployee } from "./types";
import { leadNames } from "./format";
import { LeadActions } from "./LeadActions";
import { LeadIdentity, LeadNote, LeadPlace, LeadStatus } from "./LeadMeta";
import { OwnerSelect } from "./OwnerSelect";

interface LeadRowProps {
  item: QueueItem;
  isEn: boolean;
  callCycle: CallCycleConfig;
  now: number;
  isSupervisor: boolean;
  employees: WorkloadEmployee[];
  selected: boolean;
  busy: boolean;
  actions: LeadActionHandlers;
  onToggleSelect: (item: QueueItem) => void;
  onShowSamePhone?: (phone: string) => void;
}

/** One lead: a single line of columns when the list is wide, a compact card when it is not. */
export function LeadRow({
  item,
  isEn,
  callCycle,
  now,
  isSupervisor,
  employees,
  selected,
  busy,
  actions,
  onToggleSelect,
  onShowSamePhone,
}: LeadRowProps) {
  const { title } = leadNames(item, isEn);
  return (
    <li
      className={`grid items-start gap-x-3 gap-y-1.5 border-b border-border/70 px-3 py-3 last:border-b-0 @4xl:items-center @4xl:py-2.5 ${
        isSupervisor
          ? "grid-cols-[auto_minmax(0,1fr)_auto] @4xl:grid-cols-[1rem_minmax(0,1.3fr)_minmax(0,1fr)_7.5rem_8rem_auto]"
          : "grid-cols-[minmax(0,1fr)_auto] @4xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_7.5rem_auto]"
      } ${selected ? "bg-primary/5" : ""}`}
    >
      {isSupervisor ? (
        <Checkbox
          className="mt-0.5 @4xl:mt-0"
          aria-label={isEn ? `Select ${title}` : `اختيار ${title}`}
          checked={selected}
          onCheckedChange={() => onToggleSelect(item)}
        />
      ) : null}

      <LeadIdentity item={item} isEn={isEn} onShowSamePhone={onShowSamePhone} />

      <div className={`order-2 min-w-0 self-center @4xl:order-none ${isSupervisor ? "col-span-2" : "col-span-full"} @4xl:col-span-1`}>
        <LeadPlace item={item} isEn={isEn} />
      </div>

      <div className="order-1 max-w-36 @4xl:order-none @4xl:max-w-none">
        <LeadStatus item={item} callCycle={callCycle} now={now} isEn={isEn} />
      </div>

      {isSupervisor ? (
        <div className="order-2 w-32 @4xl:order-none @4xl:w-full">
          <OwnerSelect
            item={item}
            isEn={isEn}
            employees={employees}
            busy={busy}
            onAssignOwner={actions.onAssignOwner}
          />
        </div>
      ) : null}

      <div className="order-4 col-span-full mt-1 @4xl:order-none @4xl:col-span-1 @4xl:mt-0">
        <LeadActions item={item} isEn={isEn} now={now} busy={busy} actions={actions} />
      </div>

      {item.notes ? (
        <div className={`order-3 col-span-full @4xl:order-none ${isSupervisor ? "@4xl:col-start-2" : ""}`}>
          <LeadNote notes={item.notes} isEn={isEn} />
        </div>
      ) : null}
    </li>
  );
}
