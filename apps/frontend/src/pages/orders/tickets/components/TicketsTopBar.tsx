import React from "react";
import { Plus, Search, X } from "lucide-react";
import type { TFn } from "../helpers";
import { BTN_PRIMARY, FIELD } from "../styles";
import { TICKET_KINDS, TICKET_VIEWS, type TicketKind, type TicketList, type TicketView } from "../types";

interface TopBarProps {
  t: TFn;
  className?: string;
  view: TicketView;
  kind: TicketKind | "";
  search: string;
  counts?: TicketList["counts"];
  onView: (view: TicketView) => void;
  onKind: (kind: TicketKind | "") => void;
  onSearch: (value: string) => void;
  onNew: () => void;
}

export const TicketsTopBar: React.FC<TopBarProps> = ({ t, className = "", view, kind, search, counts, onView, onKind, onSearch, onNew }) => (
  <div className={`space-y-3 border-b border-border/70 p-4 ${className}`}>
    <div className="flex items-center justify-between gap-3">
      <h1 className="text-lg font-semibold text-foreground">{t("orderTickets.title")}</h1>
      <button type="button" className={BTN_PRIMARY} onClick={onNew}>
        <Plus className="size-4" aria-hidden="true" />
        {t("orderTickets.newTicket")}
      </button>
    </div>
    <div role="tablist" className="no-scrollbar flex gap-1 overflow-x-auto">
      {TICKET_VIEWS.map((v) => {
        const count = v === "solved" ? undefined : counts?.[v];
        return (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            onClick={() => onView(v)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:min-h-9 ${
              view === v ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"
            }`}
          >
            {t(`orderTickets.views.${v}`)}
            {count !== undefined ? (
              <bdi dir="ltr" className={`font-mono text-xs tabular-nums ${v === "late" && count > 0 ? "text-destructive" : ""}`}>
                {count}
              </bdi>
            ) : null}
          </button>
        );
      })}
    </div>
    <div className="flex flex-col gap-2 sm:flex-row">
      <select
        value={kind}
        onChange={(e) => onKind(e.target.value as TicketKind | "")}
        aria-label={t("orderTickets.problem")}
        className={`${FIELD} sm:w-48`}
      >
        <option value="">{t("orderTickets.allKinds")}</option>
        {TICKET_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`orderTickets.kinds.${k}`)}
          </option>
        ))}
      </select>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-muted-foreground" aria-hidden="true" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t("orderTickets.search")}
          aria-label={t("orderTickets.search")}
          className={`${FIELD} ps-9`}
        />
        {search ? (
          <button
            type="button"
            onClick={() => onSearch("")}
            aria-label={t("orderTickets.cancel")}
            className="absolute inset-y-0 end-1 my-auto flex size-9 items-center justify-center rounded-lg text-muted-foreground transition active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </div>
  </div>
);
