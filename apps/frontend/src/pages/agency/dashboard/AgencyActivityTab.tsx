import React, { useMemo, useState } from "react";
import { History } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { AgencyTabId } from "./tabs";
import { ACTIVITY_KIND_META, ActivityEvent, ActivityKind } from "./activityFeed";
import { formatLongDate, formatTime } from "./format";
import {
  AgencyEmptyState,
  AgencyFilterBar,
  AgencyList,
  AgencySurface,
  AgencySurfaceHeader,
  AgencyToneChip,
  Money,
  ROW,
} from "./ui/AgencySurface";

interface AgencyActivityTabProps {
  events: ActivityEvent[];
  currency: string;
  onNavigate: (tab: AgencyTabId) => void;
}

/** The feed is a recent-activity view, not an archive: keep the surface bounded. */
const FEED_LIMIT = 60;

export const AgencyActivityTab: React.FC<AgencyActivityTabProps> = ({
  events,
  currency,
  onNavigate,
}) => {
  const [filter, setFilter] = useState<"all" | ActivityKind>("all");

  const counts = useMemo(() => {
    const base: Record<"all" | ActivityKind, number> = {
      all: events.length,
      client: 0,
      invoice: 0,
      approval: 0,
      proposal: 0,
      sync: 0,
    };
    events.forEach((event) => {
      base[event.kind] += 1;
    });
    return base;
  }, [events]);

  const visible = useMemo(() => {
    const scoped = filter === "all" ? events : events.filter((event) => event.kind === filter);
    return scoped.slice(0, FEED_LIMIT);
  }, [events, filter]);

  const grouped = useMemo(() => {
    const buckets: { day: string; items: ActivityEvent[] }[] = [];
    visible.forEach((event) => {
      const day = formatLongDate(event.at);
      const last = buckets[buckets.length - 1];
      if (last && last.day === day) last.items.push(event);
      else buckets.push({ day, items: [event] });
    });
    return buckets;
  }, [visible]);

  return (
    <AgencySurface aria-label="سجل النشاط">
      <AgencySurfaceHeader
        icon={<History className="size-4" />}
        title="سجل النشاط"
        count={events.length}
      >
        <AgencyFilterBar
          aria-label="تصفية السجل"
          value={filter}
          onChange={(value) => setFilter(value as "all" | ActivityKind)}
          options={[
            { value: "all", label: "الكل", count: counts.all },
            { value: "client", label: "عملاء", count: counts.client },
            { value: "invoice", label: "تحصيل", count: counts.invoice },
            { value: "approval", label: "موافقات", count: counts.approval },
            { value: "proposal", label: "عروض", count: counts.proposal },
            { value: "sync", label: "مزامنة", count: counts.sync },
          ]}
        />
      </AgencySurfaceHeader>

      {visible.length === 0 ? (
        <AgencyEmptyState
          icon={<History className="size-9" />}
          title="لا يوجد نشاط مسجل بعد"
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigate("clients")}
              className="h-10 text-xs font-bold"
            >
              إضافة عميل
            </Button>
          }
        />
      ) : (
        grouped.map((bucket) => (
          <section key={bucket.day} aria-label={bucket.day}>
            <h3 className="px-3.5 sm:px-5 py-2 text-[11px] font-bold text-muted-foreground bg-muted/25 border-b border-border/60">
              {bucket.day}
            </h3>
            <AgencyList>
              {bucket.items.map((event) => {
                const meta = ACTIVITY_KIND_META[event.kind];
                return (
                  <li key={event.id} className={ROW}>
                    <button
                      type="button"
                      onClick={() => onNavigate(event.tab)}
                      className="flex-1 min-w-0 text-start space-y-0.5"
                    >
                      <span className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-bold text-foreground truncate">
                          {event.title}
                        </span>
                        <AgencyToneChip tone={meta.tone} dot={false}>
                          {meta.label}
                        </AgencyToneChip>
                      </span>
                      {event.detail && (
                        <span className="block text-[11px] text-muted-foreground truncate">
                          {event.detail}
                        </span>
                      )}
                    </button>
                    <span className="shrink-0 text-end space-y-0.5">
                      {typeof event.amount === "number" && event.amount > 0 && (
                        <Money value={event.amount} currency={currency} tone="success" />
                      )}
                      <span className="block text-[11px] font-mono tabular-nums text-muted-foreground">
                        {formatTime(event.at)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </AgencyList>
          </section>
        ))
      )}
    </AgencySurface>
  );
};
