import React from "react";
import { ticketTiming } from "../helpers";
import { MONO, useT } from "../styles";
import type { OrderTicket } from "../types";

interface TicketRowProps {
  ticket: OrderTicket;
  active?: boolean;
  onOpen: (id: string) => void;
  now?: number;
}

export const TicketRow: React.FC<TicketRowProps> = ({ ticket, active, onOpen, now }) => {
  const { t } = useT();
  const timing = ticketTiming(ticket, t, now);
  return (
    <button
      type="button"
      onClick={() => onOpen(ticket.id)}
      aria-current={active ? "true" : undefined}
      className={`flex min-h-11 w-full flex-col gap-1 px-4 py-3 text-start transition active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 ${
        active ? "bg-primary/10" : "hover:bg-muted/50"
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold text-foreground">{t(`orderTickets.kinds.${ticket.kind}`)}</span>
        <bdi dir="ltr" className={`shrink-0 text-xs text-muted-foreground ${MONO}`}>
          #{ticket.order.orderNumber}
        </bdi>
      </span>
      <span className="truncate text-sm text-foreground">{ticket.order.customerName}</span>
      <span className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate text-muted-foreground">{ticket.assignedToName ?? t("orderTickets.noOwner")}</span>
        {timing.text ? (
          <span className={`shrink-0 font-medium ${timing.late ? "text-destructive" : "text-muted-foreground"}`}>
            {timing.text}
          </span>
        ) : null}
      </span>
    </button>
  );
};

export default TicketRow;
