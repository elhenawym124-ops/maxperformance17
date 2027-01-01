import { CalendarPlus, History, MessageCircle, MoreHorizontal, PhoneCall, PhoneMissed, XCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import type { LeadActionHandlers, QueueItem } from "./types";
import { isConfirmedItem, leadNames, noAnswerWaitMinutes } from "./format";
import { LEAD_BTN, LeadCallButton } from "./LeadCallButton";

const LEAD_ICON_BTN =
  "grid size-10 place-items-center rounded-lg border border-border/70 bg-card transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 @4xl:size-8";

interface LeadActionsProps {
  item: QueueItem;
  isEn: boolean;
  now: number;
  busy: boolean;
  actions: LeadActionHandlers;
}

export function LeadActions({
  item,
  isEn,
  now,
  busy,
  actions,
}: LeadActionsProps) {
  const waitMinutes = noAnswerWaitMinutes(item, now);
  const maxReached = Boolean(item.maxNoAnswerReached);
  const confirmed = isConfirmedItem(item);
  const canPlace = item.kind === "DEMO_REQUEST";
  const { title } = leadNames(item, isEn);
  const noAnswerDisabled = busy || maxReached || waitMinutes > 0;
  const noAnswerLabel = maxReached
    ? isEn
      ? "Limit reached"
      : "وصل للحد"
    : waitMinutes > 0
      ? isEn
        ? `No answer (${waitMinutes}m)`
        : `لم يرد (${waitMinutes} د)`
      : isEn
        ? "No answer"
        : "لم يرد";

  const callButton = (
    <LeadCallButton
      item={item}
      isEn={isEn}
      busy={busy}
      primary={!confirmed}
      onCallStarted={actions.onCallStarted}
    />
  );

  const noAnswerButton = (
    <button
      type="button"
      onClick={() => actions.onNoAnswer(item)}
      disabled={noAnswerDisabled}
      title={
        maxReached
          ? isEn
            ? "Use the menu to cancel or schedule a callback"
            : "استخدم القائمة للإلغاء أو معاودة الاتصال"
          : undefined
      }
      className={`${LEAD_BTN} border-border/70 bg-card text-foreground hover:bg-muted`}
    >
      {noAnswerLabel}
    </button>
  );

  const confirmButton = (
    <button
      type="button"
      onClick={() => actions.onConfirm(item)}
      disabled={busy}
      className={`${LEAD_BTN} border-success/30 bg-success/10 text-success hover:bg-success/20`}
    >
      {isEn ? "Confirm" : "تأكيد"}
    </button>
  );

  const placeButton = (
    <button
      type="button"
      onClick={() => actions.onPlaceEvent(item)}
      disabled={busy}
      className={`${LEAD_BTN} col-span-2 border-transparent bg-primary text-primary-foreground hover:bg-primary/90`}
    >
      <CalendarPlus className="size-3.5" aria-hidden="true" />
      {isEn ? "Place in event" : "تسكين في فعالية"}
    </button>
  );

  const whatsappButton = (
    <button
      type="button"
      onClick={() => actions.onWhatsApp(item)}
      disabled={busy}
      title={isEn ? "WhatsApp chat" : "محادثة واتساب"}
      aria-label={isEn ? `WhatsApp ${title}` : `واتساب ${title}`}
      className={`${LEAD_ICON_BTN} col-start-4 text-success`}
    >
      <MessageCircle className="size-4" aria-hidden="true" />
    </button>
  );

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          disabled={busy}
          aria-label={isEn ? "More actions" : "إجراءات إضافية"}
          className={`${LEAD_ICON_BTN} text-muted-foreground hover:text-foreground`}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" dir={isEn ? "ltr" : "rtl"} className="w-44">
        <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onOpenCallback(item)} disabled={busy}>
          <PhoneCall className="size-3.5" aria-hidden="true" />
          {isEn ? "Schedule callback" : "معاودة اتصال"}
        </DropdownMenuItem>
        {confirmed ? (
          <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onNoAnswer(item)} disabled={noAnswerDisabled}>
            <PhoneMissed className="size-3.5" aria-hidden="true" />
            {noAnswerLabel}
          </DropdownMenuItem>
        ) : null}
        {canPlace && !confirmed ? (
          <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onPlaceEvent(item)} disabled={busy}>
            <CalendarPlus className="size-3.5" aria-hidden="true" />
            {isEn ? "Place in event" : "تسكين في فعالية"}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onOpenHistory(item)} disabled={busy}>
          <History className="size-3.5" aria-hidden="true" />
          {isEn ? "Contact history" : "سجل التواصل"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          className="gap-2 text-xs"
          onClick={() => actions.onOpenCancel(item)}
          disabled={busy}
        >
          <XCircle className="size-3.5" aria-hidden="true" />
          {isEn ? "Cancel lead" : "إلغاء"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto] gap-1.5 @xl:grid-cols-[7rem_7rem_7rem_2.5rem_2.5rem] @4xl:grid-cols-[4.75rem_5.5rem_4rem_2rem_2rem]">
      {confirmed ? (
        canPlace ? placeButton : null
      ) : (
        <>
          {callButton}
          {noAnswerButton}
          {confirmButton}
        </>
      )}
      {confirmed ? <div className={canPlace ? "" : "col-span-3 @4xl:col-span-1"}>{callButton}</div> : null}
      {whatsappButton}
      {menu}
    </div>
  );
}

export type { LeadActionsProps };
