import React, { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  Timer,
  MapPin,
  Link2,
  Copy,
  Edit2,
  Trash2,
  UserPlus,
  Filter,
  Plus,
} from "lucide-react";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { DemoDayEvent } from "./types";
import { BUSINESS_TIMEZONE } from "./dates";
import { formatEventTypeLabel, resolveEventType } from "./helpers";
import { demoDayTiming, resolveDemoDayPhase, useNow, type DemoDayPhase } from "./lifecycle";

interface DemoDayEventsListProps {
  events: DemoDayEvent[];
  selectedEventId: string | null;
  onSelectEvent: (id: string) => void;
  onEditEvent: (event: DemoDayEvent) => void;
  onDeleteEvent: (id: string) => void;
  onAddAttendee: (event: DemoDayEvent) => void;
  onCreateEvent?: () => void;
  onClearFilters?: () => void;
  hasFilters?: boolean;
  isEn?: boolean;
}

// Agenda order: what is happening now, then what comes next, then the archive.
const SECTION_ORDER: DemoDayPhase[] = ["LIVE", "SCHEDULED", "UNSCHEDULED", "ENDED", "CANCELLED"];

const SECTION: Record<DemoDayPhase, { ar: string; en: string; dot: string }> = {
  LIVE: { ar: "جارية الآن", en: "Live now", dot: "bg-success" },
  SCHEDULED: { ar: "قادمة", en: "Upcoming", dot: "bg-primary" },
  UNSCHEDULED: { ar: "بدون موعد", en: "No time set", dot: "bg-warning" },
  ENDED: { ar: "منتهية", en: "Ended", dot: "bg-muted-foreground/60" },
  CANCELLED: { ar: "ملغاة", en: "Cancelled", dot: "bg-destructive" },
};

const fmtTime = (iso: string, isEn: boolean) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(isEn ? "en-GB" : "ar-EG-u-nu-latn", {
    timeZone: BUSINESS_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

const fmtDay = (iso: string, isEn: boolean) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(isEn ? "en-GB" : "ar-EG-u-nu-latn", {
    timeZone: BUSINESS_TIMEZONE,
    day: "numeric",
    month: "short",
  }).format(date);
};

export function DemoDayEventsList({
  events,
  selectedEventId,
  onSelectEvent,
  onEditEvent,
  onDeleteEvent,
  onAddAttendee,
  onCreateEvent,
  onClearFilters,
  hasFilters = false,
  isEn = false,
}: DemoDayEventsListProps) {
  const [pendingDelete, setPendingDelete] = useState<DemoDayEvent | null>(null);
  const now = useNow(30_000);

  const sections = useMemo(() => {
    const buckets = new Map<DemoDayPhase, DemoDayEvent[]>();
    events.forEach((event) => {
      const phase = resolveDemoDayPhase(event, now);
      buckets.set(phase, [...(buckets.get(phase) || []), event]);
    });
    return SECTION_ORDER.map((phase) => ({ phase, rows: buckets.get(phase) || [] })).filter((group) => group.rows.length);
  }, [events, now]);

  const copyPublicLink = (eventId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    navigator.clipboard.writeText(`${window.location.origin}/education/demo/${eventId}`);
    toast.success(isEn ? "Public link copied" : "تم نسخ رابط التسجيل");
  };

  if (!events.length) {
    return (
      <div className="px-6 py-14 text-center space-y-3">
        <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary border border-primary/20 grid place-items-center mx-auto">
          <Calendar className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-foreground">
            {hasFilters
              ? isEn ? "No sessions match these filters" : "مفيش جلسات مطابقة للفلتر"
              : isEn ? "No Demo Day sessions yet" : "لسه مفيش جلسات ديمو داي"}
          </h4>
          <p className="text-xs text-muted-foreground">
            {hasFilters
              ? isEn ? "Clear the filters to see every session." : "امسح الفلتر لعرض كل الجلسات."
              : isEn ? "Schedule the first open day to start collecting leads." : "جدول أول يوم تجريبي وابدأ تجميع العملاء المحتملين."}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap pt-1">
          {hasFilters && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-lg text-xs font-semibold border border-border bg-background text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Filter className="w-3.5 h-3.5" />
              {isEn ? "Clear filters" : "مسح الفلتر"}
            </button>
          )}
          {onCreateEvent && (
            <button
              type="button"
              onClick={onCreateEvent}
              className="inline-flex items-center gap-1.5 min-h-9 px-3.5 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {isEn ? "Schedule session" : "جدولة جلسة"}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="divide-y divide-border/60">
        {sections.map(({ phase, rows }) => {
          const meta = SECTION[phase];
          const ended = phase === "ENDED" || phase === "CANCELLED";
          return (
            <React.Fragment key={phase}>
              <div className="flex items-center gap-2 px-3.5 sm:px-4 py-1.5 bg-muted/50">
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} aria-hidden />
                <span className="text-[11px] font-bold text-foreground">{isEn ? meta.en : meta.ar}</span>
                <span className="text-[11px] text-muted-foreground font-mono tabular-nums">{rows.length}</span>
              </div>

              {rows.map((evt) => {
                const timing = demoDayTiming(evt, now, isEn);
                const total = evt.totalAttendees || 0;
                const capacity = evt.capacity || 20;
                const fillPercent = Math.min(100, Math.round((total / capacity) * 100));
                const converted = evt.convertedCount || 0;
                const branch = (evt.branchName || "").trim();
                const room = (evt.room || "").trim();
                const place = evt.locationType === "ONLINE"
                  ? (isEn ? "Online" : "أونلاين")
                  : [branch, room && room !== branch ? room : ""].filter(Boolean).join(" · ") || (isEn ? "In person" : "حضوري");
                const isSelected = selectedEventId === evt.id;
                const barCls = ended
                  ? "bg-muted-foreground/40"
                  : fillPercent >= 100
                    ? "bg-destructive"
                    : fillPercent >= 80
                      ? "bg-warning"
                      : "bg-primary";

                return (
                  <div
                    key={evt.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectEvent(evt.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectEvent(evt.id);
                      }
                    }}
                    aria-label={`${evt.title}${isEn ? " — open attendees" : " — فتح الحضور"}`}
                    className={`group flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-x-4 gap-y-1.5 px-3.5 sm:px-4 py-2.5 cursor-pointer transition-colors hover:bg-muted/50 focus:outline-none focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary ${
                      isSelected ? "bg-primary/[0.04]" : ""
                    }`}
                  >
                    {/* Time gutter */}
                    <div className="flex sm:flex-col items-baseline sm:items-start gap-x-2 gap-y-0.5 w-full sm:w-[92px] shrink-0 min-w-0">
                      <span className={`font-mono tabular-nums text-[13px] font-semibold leading-tight ${ended ? "text-muted-foreground" : "text-foreground"}`}>
                        {resolveDemoDayPhase(evt, now) === "UNSCHEDULED" ? "—" : fmtTime(evt.scheduledAt, isEn)}
                      </span>
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {resolveDemoDayPhase(evt, now) === "UNSCHEDULED" ? (isEn ? "no time" : "بدون موعد") : fmtDay(evt.scheduledAt, isEn)}
                      </span>
                    </div>

                    {/* Title + meta + countdown */}
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`text-sm font-semibold truncate ${ended ? "text-muted-foreground" : "text-foreground"}`} title={evt.description || evt.title}>
                          {evt.title}
                        </span>
                        {(() => {
                          const eventType = resolveEventType(evt.eventType);
                          if (eventType === "DEMO") return null;
                          const badgeCls =
                            eventType === "CAMP"
                              ? "border-warning/30 bg-warning/10 text-warning"
                              : "border-info/30 bg-info/10 text-info";
                          return (
                            <span className={`shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-semibold tabular-nums ${badgeCls}`}>
                              {formatEventTypeLabel(eventType, evt.price, isEn)}
                            </span>
                          );
                        })()}
                        {converted > 0 && (
                          <span className="shrink-0 text-[11px] font-semibold text-success dark:text-success tabular-nums">
                            {converted} {isEn ? "enrolled" : "محوّل"}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
                        {evt.locationType === "ONLINE" ? <Link2 className="w-3 h-3 shrink-0" /> : <MapPin className="w-3 h-3 shrink-0" />}
                        <span className="truncate">{place}</span>
                        <span className="text-border" aria-hidden>|</span>
                        <span className="shrink-0 tabular-nums">{evt.durationMinutes} {isEn ? "min" : "دقيقة"}</span>
                        {evt.teacherName && (
                          <>
                            <span className="text-border" aria-hidden>|</span>
                            <span className="truncate">{evt.teacherName}</span>
                          </>
                        )}
                      </div>
                      {timing.text && (
                        <div
                          className={`flex items-center gap-1 text-[11px] font-semibold tabular-nums ${
                            timing.urgent ? "text-warning dark:text-warning" : "text-muted-foreground"
                          }`}
                        >
                          <Timer className="w-3 h-3" />
                          {timing.text}
                        </div>
                      )}
                    </div>

                    {/* Capacity + actions */}
                    <div className="flex items-center justify-between gap-3 w-full sm:w-[196px] shrink-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono tabular-nums text-[11px] text-muted-foreground">
                          <span className={ended ? "" : "text-foreground font-semibold"}>{total}</span>/{capacity}
                        </span>
                        <span className="h-1 w-14 rounded-full bg-muted overflow-hidden" aria-hidden>
                          <span className={`block h-full transition-[width] duration-300 ${barCls}`} style={{ width: `${fillPercent}%` }} />
                        </span>
                      </div>

                      <div className="flex items-center gap-0.5 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={(e) => copyPublicLink(evt.id, e)}
                          title={isEn ? "Copy public link" : "نسخ رابط التسجيل"}
                          aria-label={isEn ? "Copy public link" : "نسخ رابط التسجيل"}
                          className="grid place-items-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {!ended && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddAttendee(evt);
                            }}
                            title={isEn ? "Register attendee" : "تسجيل حاضر"}
                            aria-label={isEn ? "Register attendee" : "تسجيل حاضر"}
                            className="grid place-items-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onEditEvent(evt);
                          }}
                          title={isEn ? "Edit session" : "تعديل الجلسة"}
                          aria-label={isEn ? "Edit session" : "تعديل الجلسة"}
                          className="grid place-items-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPendingDelete(evt);
                          }}
                          title={isEn ? "Delete session" : "حذف الجلسة"}
                          aria-label={isEn ? "Delete session" : "حذف الجلسة"}
                          className="grid place-items-center w-8 h-8 ms-0.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </React.Fragment>
          );
        })}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title={isEn ? "Delete this session?" : "حذف الجلسة؟"}
        content={
          isEn
            ? `This permanently removes "${pendingDelete?.title || ""}" and its attendee list.`
            : `هيتم حذف "${pendingDelete?.title || ""}" وقائمة الحضور المسجلين فيها نهائيًا.`
        }
        confirmLabel={isEn ? "Delete" : "حذف"}
        cancelLabel={isEn ? "Cancel" : "إلغاء"}
        confirmColor="error"
        onConfirm={() => {
          if (pendingDelete) onDeleteEvent(pendingDelete.id);
          setPendingDelete(null);
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
