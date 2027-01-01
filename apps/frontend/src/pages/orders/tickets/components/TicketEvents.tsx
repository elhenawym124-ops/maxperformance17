import React from "react";
import { SYSTEM_ACTOR, formatDateTime, type TFn } from "../helpers";
import { useT } from "../styles";
import type { TicketEvent } from "../types";

interface Line {
  title: string;
  body: string | null;
}

const buildLine = (event: TicketEvent, t: TFn, lang: string): Line => {
  const name = event.actorName ?? "";
  const data = event.data;
  switch (event.type) {
    case "STATUS":
      // The system says why by itself ("the customer answered").
      if (event.actorName === SYSTEM_ACTOR && event.text) return { title: event.text, body: null };
      return data?.status === "WAITING"
        ? {
            title: t("orderTickets.events.STATUS_WAITING", {
              name,
              who: data.waitingFor ? t(`orderTickets.waitingFor.${data.waitingFor}`) : "",
            }),
            body: event.text,
          }
        : { title: t("orderTickets.events.STATUS_WORKING", { name }), body: event.text };
    case "ASSIGNED":
      return { title: t("orderTickets.events.ASSIGNED", { name, who: event.text ?? "" }), body: null };
    case "DUE":
      return {
        title: t("orderTickets.events.DUE", { name, date: data?.dueAt ? formatDateTime(data.dueAt, lang) : "" }),
        body: null,
      };
    case "LINK":
      return { title: t(`orderTickets.events.LINK_${data?.kind ?? "RETURN"}`), body: event.text };
    default:
      if (event.type === "SOLVED" && event.actorName === SYSTEM_ACTOR && event.text) return { title: event.text, body: null };
      return { title: t(`orderTickets.events.${event.type}`, { name }), body: event.text };
  }
};

export const TicketEvents: React.FC<{ events: TicketEvent[] }> = ({ events }) => {
  const { t, lang } = useT();
  if (events.length === 0) return null;
  return (
    <ul className="divide-y divide-border/70 border-t border-border/70">
      {events.map((event) => {
        const line = buildLine(event, t, lang);
        return (
          <li key={event.id} className="px-4 py-2.5 text-sm">
            <div className="flex items-start justify-between gap-3">
              <span className="text-foreground">{line.title}</span>
              <time
                dir="ltr"
                dateTime={event.createdAt}
                className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground"
              >
                {formatDateTime(event.createdAt, lang)}
              </time>
            </div>
            {line.body ? <p className="mt-1 whitespace-pre-wrap text-muted-foreground">{line.body}</p> : null}
          </li>
        );
      })}
    </ul>
  );
};

export default TicketEvents;
