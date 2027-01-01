import { useState } from "react";
import { toast } from "sonner";
import { copyToClipboard } from "../../../../utils/clipboard";
import type { CallCycleConfig, QueueItem } from "./types";
import { formatAge, leadNames, leadState, localPhone, locationLabel, sourceLabel, splitNote } from "./format";
import { formatCairoDateTime } from "./time";

const STATE_TONE = {
  new: "text-primary",
  danger: "text-destructive",
  success: "text-success",
  plain: "text-foreground",
} as const;

export function LeadStatus({
  item,
  callCycle,
  now,
  isEn,
}: {
  item: QueueItem;
  callCycle: CallCycleConfig;
  now: number;
  isEn: boolean;
}) {
  const state = leadState(item, callCycle, now, isEn);
  return (
    <div className="min-w-0 text-end @4xl:text-start">
      <div className={`truncate text-xs font-semibold tabular-nums ${STATE_TONE[state.tone]}`}>{state.label}</div>
      <div
        className="truncate text-[11px] tabular-nums text-muted-foreground"
        title={formatCairoDateTime(item.nextCallbackAt || item.createdAt, isEn)}
      >
        {state.detail}
      </div>
    </div>
  );
}

export function LeadIdentity({
  item,
  isEn,
  onShowSamePhone,
}: {
  item: QueueItem;
  isEn: boolean;
  onShowSamePhone?: (phone: string) => void;
}) {
  const { title, subtitle } = leadNames(item, isEn);
  const phone = localPhone(item.phone);
  const family = Number(item.samePhoneCount || 1);

  const copyPhone = async () => {
    if (await copyToClipboard(phone)) toast.success(isEn ? "Number copied" : "تم نسخ الرقم");
  };

  return (
    <div className="min-w-0">
      <div className="flex min-w-0 flex-wrap items-baseline gap-x-1.5 @4xl:flex-nowrap">
        <span className="min-w-0 break-words text-sm font-semibold text-foreground @4xl:truncate" title={title}>
          {title}
        </span>
        {item.age ? (
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">{formatAge(item.age, isEn)}</span>
        ) : null}
        {family > 1 && onShowSamePhone ? (
          <button
            type="button"
            onClick={() => onShowSamePhone(item.phone)}
            title={isEn ? "Leads with the same number" : "كل الحجوزات بنفس الرقم"}
            className="shrink-0 rounded bg-warning/15 px-1.5 text-[11px] font-semibold text-warning hover:bg-warning/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {isEn ? "Same number " : "نفس الرقم "}
            <span className="font-mono tabular-nums">{family}</span>
          </button>
        ) : null}
      </div>
      <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
        {phone ? (
          <button
            type="button"
            dir="ltr"
            onClick={() => void copyPhone()}
            title={isEn ? "Copy number" : "نسخ الرقم"}
            aria-label={isEn ? `Copy ${phone}` : `نسخ الرقم ${phone}`}
            className="shrink-0 rounded font-mono text-xs tabular-nums text-foreground hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {phone}
          </button>
        ) : null}
        {subtitle ? <span className="max-w-full truncate">{subtitle}</span> : null}
      </div>
    </div>
  );
}

export function LeadPlace({ item, isEn }: { item: QueueItem; isEn: boolean }) {
  const place = locationLabel(item, isEn);
  const source = item.sourceChannel ? sourceLabel(item.sourceChannel, isEn) : "";
  const details = item.demoDayTitle
    ? [item.demoDayAt ? formatCairoDateTime(item.demoDayAt, isEn) : "", place, source]
    : [source];
  const main = item.demoDayTitle || place;
  const detail = details.filter(Boolean).join(" · ");
  return (
    <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 @4xl:block">
      <div className="max-w-full truncate text-xs text-foreground" title={main}>
        {main}
      </div>
      {detail ? (
        <div className="max-w-full truncate text-[11px] tabular-nums text-muted-foreground" title={detail}>
          {detail}
        </div>
      ) : null}
    </div>
  );
}

const LONG_NOTE = 110;

/** One line on a wide screen, two on a phone; the rest opens in place. */
export function LeadNote({ notes, isEn }: { notes: string; isEn: boolean }) {
  const [open, setOpen] = useState(false);
  const { urgent, text } = splitNote(notes);
  const long = text.length > LONG_NOTE || text.includes("\n");
  return (
    <div className="flex min-w-0 items-start gap-2 text-xs leading-5 text-muted-foreground">
      {urgent ? (
        <span className="shrink-0 rounded bg-destructive/10 px-1.5 text-[11px] font-semibold text-destructive">
          {isEn ? "Urgent" : "عاجل"}
        </span>
      ) : null}
      <p
        className={`min-w-0 break-words ${
          open ? "max-w-[90ch] flex-1 whitespace-pre-line text-foreground" : long ? "line-clamp-2 flex-1 @4xl:line-clamp-1" : ""
        }`}
      >
        {text}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="shrink-0 rounded px-1 font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          {open ? (isEn ? "Less" : "أقل") : isEn ? "More" : "المزيد"}
        </button>
      ) : null}
    </div>
  );
}
