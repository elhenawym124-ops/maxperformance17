import React from "react";
import type { TFn } from "../helpers";
import { BTN } from "../styles";
import type { OrderTicket, TicketView } from "../types";
import TicketRow from "./TicketRow";

interface TicketListProps {
  t: TFn;
  view: TicketView;
  searching: boolean;
  tickets: OrderTicket[];
  activeId: string | null;
  isPending: boolean;
  isError: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onRetry: () => void;
  onMore: () => void;
  onOpen: (id: string) => void;
}

export const TicketList: React.FC<TicketListProps> = ({
  t,
  view,
  searching,
  tickets,
  activeId,
  isPending,
  isError,
  hasMore,
  loadingMore,
  onRetry,
  onMore,
  onOpen,
}) => {
  if (isPending) {
    return (
      <div className="divide-y divide-border/70" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-[76px] animate-pulse bg-muted/40" />
        ))}
      </div>
    );
  }
  if (isError) {
    return (
      <div className="flex flex-col items-center gap-3 p-8 text-sm text-muted-foreground">
        <span>{t("orderTickets.loadFailed")}</span>
        <button type="button" className={BTN} onClick={onRetry}>
          {t("orderTickets.retry")}
        </button>
      </div>
    );
  }
  if (tickets.length === 0) {
    return (
      <p className="p-8 text-center text-sm text-muted-foreground">
        {t(searching ? "orderTickets.empty.search" : `orderTickets.empty.${view}`)}
      </p>
    );
  }
  return (
    <div className="divide-y divide-border/70">
      {tickets.map((ticket) => (
        <TicketRow key={ticket.id} ticket={ticket} active={ticket.id === activeId} onOpen={onOpen} />
      ))}
      {hasMore ? (
        <div className="p-3">
          <button type="button" className={`${BTN} w-full`} disabled={loadingMore} onClick={onMore}>
            {t("orderTickets.more")}
          </button>
        </div>
      ) : null}
    </div>
  );
};

export default TicketList;
