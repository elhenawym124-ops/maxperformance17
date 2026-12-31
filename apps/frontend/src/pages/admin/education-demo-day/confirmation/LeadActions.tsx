import { CalendarPlus, History, MessageCircle, MoreHorizontal, PhoneCall, XCircle } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../../components/ui/dropdown-menu";
import type { LeadActionHandlers, QueueItem } from "./types";
import { isConfirmedItem, noAnswerWaitMinutes } from "./format";
import { LeadCallButton } from "./LeadCallButton";

interface LeadActionsProps {
  item: QueueItem;
  isEn: boolean;
  now: number;
  busy: boolean;
  stacked?: boolean;
  actions: LeadActionHandlers;
}

export function LeadActions({
  item,
  isEn,
  now,
  busy,
  stacked = false,
  actions,
}: LeadActionsProps) {
  const waitMinutes = noAnswerWaitMinutes(item, now);
  const maxReached = Boolean(item.maxNoAnswerReached);
  const confirmed = isConfirmedItem(item);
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
      stacked={stacked}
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
      className={`inline-flex items-center justify-center rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        stacked ? "min-h-10 w-full" : "h-8"
      }`}
    >
      {noAnswerLabel}
    </button>
  );

  const confirmButton = (
    <button
      type="button"
      onClick={() => actions.onConfirm(item)}
      disabled={busy || confirmed}
      className={`inline-flex items-center justify-center rounded-lg border border-transparent bg-primary px-2.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        stacked ? "min-h-10 w-full" : "h-8"
      }`}
    >
      {confirmed ? (isEn ? "Confirmed" : "مؤكد") : isEn ? "Confirm" : "تأكيد"}
    </button>
  );

  const whatsappButton = (
    <button
      type="button"
      onClick={() => actions.onWhatsApp(item)}
      disabled={busy}
      title={isEn ? "WhatsApp chat" : "محادثة واتساب"}
      aria-label={isEn ? `WhatsApp ${item.studentName}` : `واتساب ${item.studentName}`}
      className={`grid place-items-center rounded-lg border border-success/30 bg-success/10 text-success transition-colors hover:bg-success/20 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
        stacked ? "size-10" : "size-8"
      }`}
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
          className={`grid place-items-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 ${
            stacked ? "size-10" : "size-8"
          }`}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" dir={isEn ? "ltr" : "rtl"} className="w-44">
        <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onOpenCallback(item)} disabled={busy}>
          <PhoneCall className="size-3.5" aria-hidden="true" />
          {isEn ? "Schedule callback" : "معاودة اتصال"}
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2 text-xs" onClick={() => actions.onWhatsApp(item)} disabled={busy}>
          <MessageCircle className="size-3.5" aria-hidden="true" />
          {isEn ? "WhatsApp" : "واتساب"}
        </DropdownMenuItem>
        {item.kind === "DEMO_REQUEST" ? (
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

  if (stacked) {
    return (
      <div className="grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto_auto] gap-1.5">
        {callButton}
        {noAnswerButton}
        {confirmButton}
        {whatsappButton}
        {menu}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-end gap-1.5">
      {callButton}
      {whatsappButton}
      {noAnswerButton}
      {confirmButton}
      {menu}
    </div>
  );
}

export type { LeadActionsProps };
