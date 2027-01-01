import React, { useEffect } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../../hooks/useAuthSimple";
import { socketService } from "../../../services/socketService";
import { useCompanyApi, useRecordCompanyId } from "../../../services/companyApi";
import { fetchOrderTickets } from "./api";
import { TICKETS_KEY, ticketPath, ticketTiming } from "./helpers";
import { useT } from "./styles";

const OrderTicketsStrip: React.FC<{ orderNumber: string }> = ({ orderNumber }) => {
  const { t } = useT();
  const api = useCompanyApi();
  const recordCompanyId = useRecordCompanyId();
  const qc = useQueryClient();
  const companyId = useAuth().user?.companyId ?? "";
  const key = [TICKETS_KEY, companyId, "order", orderNumber];

  const { data, isError } = useQuery({
    queryKey: key,
    queryFn: () => fetchOrderTickets(api, orderNumber),
    // An order that is not complete yet has no tickets: one refusal is the answer.
    retry: false,
  });

  useEffect(() => {
    const onEvent = (payload?: { orderNumber?: string | number }) => {
      if (payload?.orderNumber !== undefined && String(payload.orderNumber) !== orderNumber) return;
      void qc.invalidateQueries({ queryKey: [TICKETS_KEY, companyId, "order", orderNumber] });
    };
    socketService.on("order:ticket", onEvent);
    return () => socketService.off("order:ticket", onEvent);
  }, [qc, companyId, orderNumber]);

  const open = (data ?? []).filter((ticket) => ticket.status !== "SOLVED");
  if (isError || open.length === 0) return null;

  return (
    <ul className="mb-3 divide-y divide-border/70 rounded-xl border border-border/70 bg-card">
      {open.map((ticket) => {
        const timing = ticketTiming(ticket, t);
        return (
          <li key={ticket.id}>
            <Link
              to={ticketPath(ticket.id, recordCompanyId)}
              className="flex min-h-11 items-center justify-between gap-3 px-4 py-2.5 text-sm transition hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="font-semibold text-foreground">{t(`orderTickets.kinds.${ticket.kind}`)}</span>
                <span className="truncate text-muted-foreground">
                  {ticket.assignedToName ?? t("orderTickets.noOwner")}
                </span>
              </span>
              <span className={`shrink-0 text-xs font-medium ${timing.late ? "text-destructive" : "text-muted-foreground"}`}>
                {timing.text}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
};

export default OrderTicketsStrip;
