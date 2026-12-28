import type { CallCycleConfig, QueueItem } from "./types";
import {
  callResultLabel,
  formatAttempts,
  formatWaitSince,
  isCallbackDue,
  isConfirmedItem,
} from "./format";
import { formatCairoDateTime } from "./time";

export function AttemptsCell({
  item,
  callCycle,
  isEn,
}: {
  item: QueueItem;
  callCycle: CallCycleConfig;
  isEn: boolean;
}) {
  if (!item.lastCallResult) return <span className="text-[11px] text-muted-foreground">{isEn ? "Not called" : "بدون اتصال"}</span>;
  return (
    <span className="inline-flex items-baseline gap-1.5 text-[11px]">
      <span className="font-medium text-foreground">{callResultLabel(item.lastCallResult, isEn)}</span>
      <span className="tabular-nums text-muted-foreground">{formatAttempts(item, callCycle, isEn)}</span>
    </span>
  );
}

export function NextStepCell({
  item,
  now,
  isEn,
}: {
  item: QueueItem;
  now: number;
  isEn: boolean;
}) {
  if (item.nextCallbackAt) {
    const due = isCallbackDue(item.nextCallbackAt, now);
    return (
      <span
        className={`text-[11px] ${due ? "font-semibold text-destructive" : "text-muted-foreground"}`}
        title={isEn ? "Next callback" : "موعد المعاودة"}
      >
        {isEn ? "Callback: " : "معاودة: "}
        {formatCairoDateTime(item.nextCallbackAt, isEn)}
      </span>
    );
  }
  if (isConfirmedItem(item)) {
    return (
      <span className="inline-flex w-fit items-center rounded-md border border-success/30 bg-success/10 px-1.5 py-0.5 text-[11px] font-semibold text-success">
        {isEn ? "Confirmed" : "مؤكد"}
      </span>
    );
  }
  const since = item.leadAssignedAt || item.createdAt;
  if (item.slaBreached) {
    return (
      <span className="inline-flex w-fit items-center rounded-md border border-destructive/30 bg-destructive/10 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-destructive">
        {isEn ? "Late " : "متأخر "}
        {formatWaitSince(since, now, isEn)}
      </span>
    );
  }
  return (
    <span className="text-[11px] text-muted-foreground">
      {isEn ? "Waiting " : "منتظر "}
      {formatWaitSince(since, now, isEn)}
    </span>
  );
}
