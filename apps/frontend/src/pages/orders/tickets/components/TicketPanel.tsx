import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "../../../../hooks/useAuthSimple";
import { inRecordCompany, useCompanyApi, useRecordCompanyId } from "../../../../services/companyApi";
import {
  addTicketNote,
  assignTicket,
  fetchTicket,
  fetchTicketStaff,
  setTicketDue,
  ticketErrorMessage,
} from "../api";
import { TICKETS_KEY, formatDateTime, formatTotal, fromLocalInput, ticketTiming, toLocalInput } from "../helpers";
import { AREA, BTN, BTN_PRIMARY, FIELD, MONO, STATUS_TONE, useT } from "../styles";
import TicketActions from "./TicketActions";
import TicketEvents from "./TicketEvents";
import TicketLinks from "./TicketLinks";

interface TicketPanelProps {
  id: string;
  onBack: () => void;
}

export const TicketPanel: React.FC<TicketPanelProps> = ({ id, onBack }) => {
  const { t, lang } = useT();
  const api = useCompanyApi();
  const qc = useQueryClient();
  const recordCompanyId = useRecordCompanyId();
  const companyId = useAuth().user?.companyId ?? "";
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [due, setDue] = useState("");

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [TICKETS_KEY, companyId, "detail", id],
    queryFn: () => fetchTicket(api, id),
  });
  const canWork = data?.canWork ?? false;
  const staff = useQuery({
    queryKey: [TICKETS_KEY, companyId, "staff"],
    queryFn: () => fetchTicketStaff(api),
    enabled: canWork,
    staleTime: 5 * 60_000,
  });

  const dueAt = data?.ticket.dueAt;
  useEffect(() => {
    if (dueAt) setDue(toLocalInput(dueAt));
  }, [dueAt]);

  const refresh = useCallback(() => void qc.invalidateQueries({ queryKey: [TICKETS_KEY] }), [qc]);

  const run = useCallback(
    async (job: () => Promise<unknown>): Promise<boolean> => {
      setBusy(true);
      try {
        await job();
        await qc.invalidateQueries({ queryKey: [TICKETS_KEY] });
        return true;
      } catch (error) {
        toast.error(ticketErrorMessage(error, t("orderTickets.failed")));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [qc, t],
  );

  if (isPending) {
    return <div className="m-4 h-40 animate-pulse rounded-lg bg-muted/50" aria-busy="true" />;
  }
  if (isError || !data) {
    return (
      <div className="flex flex-col items-center gap-3 p-8 text-sm text-muted-foreground">
        <span>{t("orderTickets.loadFailed")}</span>
        <button type="button" className={BTN} onClick={() => void refetch()}>
          {t("orderTickets.retry")}
        </button>
      </div>
    );
  }

  const { ticket, events, links } = data;
  const { order } = ticket;
  const people = staff.data ?? [];
  // Whoever left the company still holds the ticket until somebody else is picked.
  const holderListed = people.some((p) => p.id === ticket.assignedTo);
  const dueIso = fromLocalInput(due);
  const dueChanged = canWork && dueIso !== "" && due !== toLocalInput(ticket.dueAt);

  const sendNote = async () => {
    const text = note.trim();
    if (text && (await run(() => addTicketNote(api, ticket.id, text)))) setNote("");
  };

  return (
    <div className="min-w-0">
      <div className="flex items-start gap-2 p-4">
        <button
          type="button"
          onClick={onBack}
          aria-label={t("orderTickets.backToList")}
          className={`${BTN} size-11 px-0 sm:size-9 lg:hidden`}
        >
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-semibold text-foreground">{t(`orderTickets.kinds.${ticket.kind}`)}</span>
            <bdi dir="ltr" className={`text-sm text-muted-foreground ${MONO}`}>
              #{ticket.number}
            </bdi>
            <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${STATUS_TONE[ticket.status]}`}>
              {ticket.status === "WAITING" ? ticketTiming(ticket, t).text : t(`orderTickets.status.${ticket.status}`)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <Link
              to={inRecordCompany(`/orders/${encodeURIComponent(order.orderNumber)}`, recordCompanyId)}
              className={`rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${MONO}`}
            >
              <bdi dir="ltr">#{order.orderNumber}</bdi>
            </Link>
            <span className="text-foreground">{order.customerName}</span>
            {order.customerPhone ? (
              <a
                href={`tel:${order.customerPhone}`}
                aria-label={t("orderTickets.call")}
                className={`rounded text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${MONO}`}
              >
                <bdi dir="ltr">{order.customerPhone}</bdi>
              </a>
            ) : null}
            <bdi dir="ltr" className={`text-muted-foreground ${MONO}`}>
              {formatTotal(order.total, order.currency)}
            </bdi>
          </div>
        </div>
      </div>

      {ticket.status === "SOLVED" ? (
        <div className="space-y-1 border-t border-border/70 p-4 text-sm">
          {ticket.resolution ? <p className="whitespace-pre-wrap text-foreground">{ticket.resolution}</p> : null}
          <p className="text-xs text-muted-foreground">
            {[ticket.solvedByName, ticket.solvedAt ? formatDateTime(ticket.solvedAt, lang) : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      ) : (
        <div className="grid gap-3 border-t border-border/70 p-4 sm:grid-cols-2">
          <label className="grid gap-1 text-xs text-muted-foreground">
            {t("orderTickets.owner")}
            {canWork ? (
              <select
                className={FIELD}
                value={ticket.assignedTo ?? ""}
                disabled={busy}
                onChange={(e) => e.target.value && void run(() => assignTicket(api, ticket.id, e.target.value))}
              >
                {holderListed ? null : (
                  <option value={ticket.assignedTo ?? ""}>{ticket.assignedToName ?? t("orderTickets.noOwner")}</option>
                )}
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-sm text-foreground">{ticket.assignedToName ?? t("orderTickets.noOwner")}</span>
            )}
          </label>
          <div className="grid gap-1 text-xs text-muted-foreground">
            <label htmlFor={`due-${ticket.id}`}>{t("orderTickets.due")}</label>
            {canWork ? (
              <div className="flex gap-2">
                <input
                  id={`due-${ticket.id}`}
                  type="datetime-local"
                  dir="ltr"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                  className={`${FIELD} ${MONO}`}
                />
                {dueChanged ? (
                  <button
                    type="button"
                    className={BTN_PRIMARY}
                    disabled={busy}
                    onClick={() => void run(() => setTicketDue(api, ticket.id, dueIso))}
                  >
                    {t("orderTickets.save")}
                  </button>
                ) : null}
              </div>
            ) : (
              <bdi dir="ltr" className={`text-sm text-foreground ${MONO}`}>
                {formatDateTime(ticket.dueAt, lang)}
              </bdi>
            )}
          </div>
        </div>
      )}

      <TicketLinks links={links} />
      <TicketEvents events={events} />
      {canWork ? <TicketActions detail={data} busy={busy} run={run} onRefresh={refresh} /> : null}

      <div className="flex items-end gap-2 border-t border-border/70 p-3">
        <textarea
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("orderTickets.notePlaceholder")}
          aria-label={t("orderTickets.notePlaceholder")}
          className={AREA}
        />
        <button type="button" className={BTN} disabled={busy || !note.trim()} onClick={() => void sendNote()}>
          {t("orderTickets.addNote")}
        </button>
      </div>
    </div>
  );
};

export default TicketPanel;
