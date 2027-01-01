import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { RecordCompanyFromAddress } from "../../../contexts/RecordCompany";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useDebounce } from "../../../hooks/useDebounce";
import { useCompanyApi } from "../../../services/companyApi";
import { socketService } from "../../../services/socketService";
import { fetchTickets } from "./api";
import TicketList from "./components/TicketList";
import TicketPanel from "./components/TicketPanel";
import { TicketsTopBar } from "./components/TicketsTopBar";
import NewTicketDialog from "./NewTicketDialog";
import { TICKETS_KEY } from "./helpers";
import { useT } from "./styles";
import { TICKET_KINDS, TICKET_VIEWS, type OrderTicket, type TicketKind, type TicketView } from "./types";

const REFRESH_MS = 60_000;

const OrderTickets: React.FC = () => {
  const { t } = useT();
  const api = useCompanyApi();
  const qc = useQueryClient();
  const companyId = useAuth().user?.companyId ?? "";
  const [params, setParams] = useSearchParams();
  const [newOpen, setNewOpen] = useState(false);

  const viewParam = params.get("view");
  const view: TicketView = TICKET_VIEWS.find((v) => v === viewParam) ?? "mine";
  const kindParam = params.get("kind");
  const kind: TicketKind | "" = TICKET_KINDS.find((k) => k === kindParam) ?? "";
  const q = params.get("q") ?? "";
  const id = params.get("id");

  const patch = useCallback(
    (changes: Record<string, string>, push = false) =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value);
            else next.delete(key);
          }
          return next;
        },
        { replace: !push },
      ),
    [setParams],
  );

  const [search, setSearch] = useState(q);
  const debounced = useDebounce(search, 300);
  const currentQ = useRef(q);
  currentQ.current = q;
  useEffect(() => {
    if (debounced.trim() !== currentQ.current) patch({ q: debounced.trim() });
  }, [debounced, patch]);

  const list = useInfiniteQuery({
    queryKey: [TICKETS_KEY, companyId, "list", view, kind, q],
    queryFn: ({ pageParam }) => fetchTickets(api, { view, kind, q, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length + 1 : undefined),
    refetchInterval: REFRESH_MS,
  });

  useEffect(() => {
    const refresh = () => void qc.invalidateQueries({ queryKey: [TICKETS_KEY] });
    socketService.on("order:ticket", refresh);
    return () => socketService.off("order:ticket", refresh);
  }, [qc]);

  const tickets = useMemo(() => {
    const seen = new Set<string>();
    const all: OrderTicket[] = [];
    for (const page of list.data?.pages ?? []) {
      for (const ticket of page.tickets) {
        if (!seen.has(ticket.id)) {
          seen.add(ticket.id);
          all.push(ticket);
        }
      }
    }
    return all;
  }, [list.data]);

  const lastPage = list.data?.pages[list.data.pages.length - 1];

  return (
    <div className="overflow-x-clip rounded-xl border border-border/70 bg-card">
      {/* On a phone an open ticket takes the whole page. */}
      <TicketsTopBar
        t={t}
        className={id ? "hidden lg:block" : ""}
        view={view}
        kind={kind}
        search={search}
        counts={list.data?.pages[0]?.counts}
        onView={(v) => patch({ view: v })}
        onKind={(k) => patch({ kind: k })}
        onSearch={setSearch}
        onNew={() => setNewOpen(true)}
      />
      <div className="lg:flex">
        <div
          className={`min-w-0 lg:block lg:w-[340px] lg:shrink-0 lg:border-e lg:border-border/70 ${id ? "hidden" : ""}`}
        >
          <TicketList
            t={t}
            view={view}
            searching={q !== ""}
            tickets={tickets}
            activeId={id}
            isPending={list.isPending}
            isError={list.isError && tickets.length === 0}
            hasMore={lastPage?.hasMore ?? false}
            loadingMore={list.isFetchingNextPage}
            onRetry={() => void list.refetch()}
            onMore={() => void list.fetchNextPage()}
            onOpen={(ticketId) => patch({ id: ticketId }, true)}
          />
        </div>
        <div className={`min-w-0 lg:block lg:flex-1 ${id ? "" : "hidden"}`}>
          {id ? (
            <TicketPanel key={id} id={id} onBack={() => patch({ id: "" })} />
          ) : (
            <p className="p-8 text-center text-sm text-muted-foreground">{t("orderTickets.pick")}</p>
          )}
        </div>
      </div>
      <NewTicketDialog
        open={newOpen}
        onClose={() => setNewOpen(false)}
        source="STAFF"
        onCreated={(ticketId) => patch({ id: ticketId }, true)}
      />
    </div>
  );
};

/** A ticket of another of the person's companies opens in that company (`?co=`). */
const OrderTicketsPage: React.FC = () => (
  <RecordCompanyFromAddress>
    <OrderTickets />
  </RecordCompanyFromAddress>
);

export default OrderTicketsPage;
