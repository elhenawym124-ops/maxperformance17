import React, { Suspense, lazy, useState } from "react";
import { Link } from "react-router-dom";
import { startTicket, solveTicket, reopenTicket, waitTicket } from "../api";
import { useCompanyApi } from "../../../../services/companyApi";
import type { RunJob } from "../helpers";
import { BTN, BTN_PRIMARY, useT } from "../styles";
import { WAITING_FOR, type TicketDetail } from "../types";
import ReturnDialog from "./ReturnDialog";
import SolveDialog from "./SolveDialog";

const CreateTicketModal = lazy(() => import("../../shipments/CreateTicketModal"));

const EXCHANGEABLE = ["DELIVERED", "PARTIALLY_DELIVERED", "SHIPPED"];

interface TicketActionsProps {
  detail: TicketDetail;
  busy: boolean;
  run: RunJob;
  onRefresh: () => void;
}

export const TicketActions: React.FC<TicketActionsProps> = ({ detail, busy, run, onRefresh }) => {
  const { t } = useT();
  const api = useCompanyApi();
  const [waitOpen, setWaitOpen] = useState(false);
  const [solveOpen, setSolveOpen] = useState(false);
  const [returnOpen, setReturnOpen] = useState(false);
  const [carrierOpen, setCarrierOpen] = useState(false);
  const { ticket, links } = detail;
  const { order } = ticket;

  if (ticket.status === "SOLVED") {
    return (
      <div className="flex border-t border-border/70 p-3">
        <button type="button" className={BTN} disabled={busy} onClick={() => void run(() => reopenTicket(api, ticket.id))}>
          {t("orderTickets.actions.reopen")}
        </button>
      </div>
    );
  }

  const exchangeTo = `/orders/manual?exchangeOrderNumber=${encodeURIComponent(order.orderNumber)}&phone=${encodeURIComponent(order.customerPhone ?? "")}`;
  const closeCarrier = () => {
    setCarrierOpen(false);
    onRefresh();
  };

  return (
    <>
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-t border-border/70 p-3">
        {ticket.status === "NEW" ? (
          <button type="button" className={BTN} disabled={busy} onClick={() => void run(() => startTicket(api, ticket.id))}>
            {t("orderTickets.actions.start")}
          </button>
        ) : null}
        {ticket.status === "WAITING" ? (
          <button type="button" className={BTN} disabled={busy} onClick={() => void run(() => startTicket(api, ticket.id))}>
            {t("orderTickets.actions.back")}
          </button>
        ) : null}
        {ticket.conversationId ? (
          <Link className={BTN} to={`/unified-inbox?conversation=${encodeURIComponent(ticket.conversationId)}`}>
            {t("orderTickets.actions.chat")}
          </Link>
        ) : null}
        {EXCHANGEABLE.includes(order.status) ? (
          <Link className={BTN} to={exchangeTo}>
            {t("orderTickets.actions.exchange")}
          </Link>
        ) : null}
        {/* One return or exchange per order is what the returns allow. */}
        {links.some((l) => l.kind !== "CARRIER") ? null : (
          <button type="button" className={BTN} onClick={() => setReturnOpen(true)}>
            {t("orderTickets.actions.return")}
          </button>
        )}
        {order.turboTrackingNumber ? (
          <button type="button" className={BTN} onClick={() => setCarrierOpen(true)}>
            {t("orderTickets.actions.carrier")}
          </button>
        ) : null}
        <button type="button" className={BTN} aria-expanded={waitOpen} onClick={() => setWaitOpen((v) => !v)}>
          {t("orderTickets.actions.wait")}
        </button>
        {waitOpen
          ? WAITING_FOR.map((who) => (
              <button
                key={who}
                type="button"
                className={`${BTN} bg-muted/60`}
                disabled={busy}
                onClick={() =>
                  void run(() => waitTicket(api, ticket.id, who)).then((ok) => ok && setWaitOpen(false))
                }
              >
                {t(`orderTickets.waitingFor.${who}`)}
              </button>
            ))
          : null}
        <button type="button" className={BTN_PRIMARY} onClick={() => setSolveOpen(true)}>
          {t("orderTickets.actions.solve")}
        </button>
      </div>

      <SolveDialog
        open={solveOpen}
        busy={busy}
        onClose={() => setSolveOpen(false)}
        onSolve={(text) => void run(() => solveTicket(api, ticket.id, text)).then((ok) => ok && setSolveOpen(false))}
      />
      <ReturnDialog open={returnOpen} orderNumber={order.orderNumber} onClose={() => setReturnOpen(false)} onDone={onRefresh} />
      {carrierOpen ? (
        <Suspense fallback={null}>
          <CreateTicketModal
            isOpen
            orderNumber={order.orderNumber}
            shipmentCode={order.turboTrackingNumber ?? undefined}
            onClose={closeCarrier}
            // Waiting for the carrier from now on: its answer brings the ticket back.
            onSuccess={() => void run(() => waitTicket(api, ticket.id, "CARRIER"))}
          />
        </Suspense>
      ) : null}
    </>
  );
};

export default TicketActions;
