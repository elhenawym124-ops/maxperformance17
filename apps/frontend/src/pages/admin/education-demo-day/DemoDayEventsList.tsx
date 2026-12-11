import React, { useState } from "react";
import { toast } from "sonner";
import {
  Calendar,
  Clock,
  MapPin,
  Link2,
  Users,
  Copy,
  Plus,
  Edit2,
  Trash2,
  UserCheck,
  Timer,
  Filter,
} from "lucide-react";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { DemoDayEvent } from "./types";
import { BUSINESS_TIMEZONE } from "./dates";
import { demoDayTiming, phaseBadge, useNow } from "./lifecycle";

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
  const copyPublicLink = (eventId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/education/demo/${eventId}`;
    navigator.clipboard.writeText(url);
    toast.success(isEn ? "Public registration link copied!" : "تم نسخ رابط التسجيل الخارجي للمشاركة بالإعلانات!");
  };

  if (!events.length) {
    return (
      <div className="p-8 sm:p-12 text-center rounded-xl border border-dashed border-border bg-card/50 space-y-4">
        <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary border border-primary/20 flex items-center justify-center mx-auto">
          <Calendar className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-bold text-foreground">
            {hasFilters
              ? isEn ? "No events match these filters" : "مفيش فعاليات مطابقة للفلتر الحالي"
              : isEn ? "No Demo Day events scheduled yet" : "لا توجد فعاليات ديمو داي مجدولة بعد"}
          </h4>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            {hasFilters
              ? isEn ? "Clear the filters to see every session again." : "امسح الفلتر لعرض كل الجلسات تاني."
              : isEn ? "Schedule your first open day or trial workshop to start collecting student leads." : "قم بجدولة أول يوم تجريبي أو ورشة عمل تعريفية لبدء استقبال تسجيلات الطلاب والعملاء المحتملين."}
          </p>
        </div>
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {hasFilters && onClearFilters && (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-border bg-background text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Filter className="w-3.5 h-3.5" />
              {isEn ? "Clear filters" : "مسح الفلتر"}
            </button>
          )}
          {onCreateEvent && (
            <button
              type="button"
              onClick={onCreateEvent}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1"
            >
              <Plus className="w-3.5 h-3.5" />
              {isEn ? "Schedule Demo Day" : "جدولة ديمو داي"}
            </button>
          )}
        </div>
      </div>
    );
  }

  const formatDateTime = (dtStr: string) => {
    if (!dtStr) return "—";
    try {
      const d = new Date(dtStr);
      // التوقيت بتوقيت المركز (Africa/Cairo) مش بتوقيت جهاز المستخدم
      // -u-nu-latn keeps digits Latin so dates match the tabular KPI numerals
      return d.toLocaleDateString(isEn ? "en-US" : "ar-EG-u-nu-latn", {
        timeZone: BUSINESS_TIMEZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
    } catch {
      return dtStr;
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
      {events.map((evt) => {
        const isSelected = selectedEventId === evt.id;
        const total = evt.totalAttendees || 0;
        const capacity = evt.capacity || 20;
        const fillPercent = Math.min(100, Math.round((total / capacity) * 100));
        const { phase, text: timingText, urgent } = demoDayTiming(evt, now, isEn);
        const statusMeta = phaseBadge(phase, isEn);
        const isEnded = phase === "ENDED";
        const isUnscheduled = phase === "UNSCHEDULED";
        const converted = evt.convertedCount || 0;
        // القاعة بتتخزن أحيانًا نفس اسم الفرع → ما نكررش نفس الاسم مرتين
        const branchLabel = (evt.branchName || "").trim();
        const roomLabel = (evt.room || "").trim();
        const showRoom = Boolean(roomLabel) && roomLabel !== branchLabel;
        const placeLabel = branchLabel
          ? `${branchLabel}${showRoom ? ` - ${roomLabel}` : ""}`
          : (roomLabel || (isEn ? "In-Person Center" : "حضوري بالمقر"));

        return (
          <div
            key={evt.id}
            onClick={() => onSelectEvent(evt.id)}
            className={`group p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3.5 shadow-2xs hover:shadow-xs relative overflow-hidden ${
              isSelected
                ? "border-primary ring-1 ring-primary bg-primary/2"
                : isEnded
                  ? "border-border/50 bg-card/60 hover:border-border"
                  : "border-border/80 bg-card hover:border-primary/40"
            }`}
          >
            {/* Top Bar: Status + Actions */}
            <div className="flex items-center justify-between gap-2">
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium border ${statusMeta.cls}`}>
                {statusMeta.label}
              </span>

              <div className="flex items-center gap-0.5 opacity-90 group-hover:opacity-100 transition-opacity">
                <button
                  type="button"
                  onClick={(e) => copyPublicLink(evt.id, e)}
                  title={isEn ? "Copy public registration link" : "نسخ رابط التسجيل الخارجي"}
                  aria-label={isEn ? "Copy public registration link" : "نسخ رابط التسجيل الخارجي"}
                  className="grid place-items-center w-8 h-8 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditEvent(evt);
                  }}
                  title={isEn ? "Edit event" : "تعديل الفعالية"}
                  aria-label={isEn ? "Edit event" : "تعديل الفعالية"}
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
                  title={isEn ? "Delete event" : "حذف الفعالية"}
                  aria-label={isEn ? "Delete event" : "حذف الفعالية"}
                  className="grid place-items-center w-8 h-8 ms-1 ps-0 rounded-lg border-s border-border/60 text-destructive/80 hover:text-destructive hover:bg-destructive/10 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-destructive"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Event Title & Meta */}
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectEvent(evt.id);
                }}
                aria-label={`${evt.title}${isEn ? " - open attendees" : " - فتح قائمة الحضور"}`}
                className="block w-full text-start text-sm font-bold text-foreground line-clamp-1 group-hover:text-primary transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                <span className={isEnded ? "text-muted-foreground" : undefined}>{evt.title}</span>
              </button>
              {evt.description && (
                <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                  {evt.description}
                </p>
              )}
            </div>

            {/* Time & Location */}
            <div className="space-y-1 text-xs text-muted-foreground border-t border-border/40 pt-2.5">
              <div className="flex items-center gap-1.5 font-medium text-foreground">
                <Clock className="w-3.5 h-3.5 text-primary" />
                <span className={isEnded || isUnscheduled ? "text-muted-foreground" : undefined}>
                  {formatDateTime(evt.scheduledAt)}
                </span>
                {!isUnscheduled && (
                  <span className="text-[11px] text-muted-foreground font-normal">
                    ({evt.durationMinutes} {isEn ? "min" : "دقيقة"})
                  </span>
                )}
              </div>

              {timingText && (
                <div
                  className={`flex items-center gap-1.5 text-[11px] font-semibold ${
                    urgent ? "text-warning dark:text-warning" : "text-muted-foreground"
                  }`}
                >
                  <Timer className="w-3 h-3" />
                  <span className="tabular-nums">{timingText}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1">
                  {evt.locationType === "ONLINE" ? (
                    <>
                      <Link2 className="w-3 h-3 text-primary" />
                      <span>{isEn ? "Online (Webinar/Room)" : "أونلاين"}</span>
                    </>
                  ) : (
                    <>
                      <MapPin className="w-3 h-3 text-success shrink-0" />
                      <span className="truncate max-w-[160px]" title={placeLabel}>
                        {placeLabel}
                      </span>
                    </>
                  )}
                </span>
                {evt.teacherName && (
                  <span className="truncate max-w-[120px] text-muted-foreground">
                    {evt.teacherName}
                  </span>
                )}
              </div>
            </div>

            {/* Capacity & Lead Telemetry */}
            <div className="space-y-1.5 border-t border-border/40 pt-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1 text-muted-foreground text-[11px]">
                  <Users className="w-3.5 h-3.5" />
                  {isEn ? "Registrants:" : "المسجلين:"}
                </span>
                <span className="font-mono tabular-nums text-foreground">
                  {total} / {capacity}
                  <span className="text-[11px] text-muted-foreground me-1">({fillPercent}%)</span>
                </span>
              </div>

              {/* Progress Bar — ended sessions must not compete with live ones */}
              <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    isEnded
                      ? "bg-muted-foreground/40"
                      : fillPercent >= 100
                        ? "bg-destructive"
                        : fillPercent >= 80
                          ? "bg-warning"
                          : "bg-primary"
                  }`}
                  style={{ width: `${fillPercent}%` }}
                />
              </div>

              {/* Converted Leads Stats */}
              <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-0.5">
                <span
                  className={`flex items-center gap-1 font-medium ${
                    converted > 0 ? "text-success dark:text-success" : "text-muted-foreground"
                  }`}
                >
                  <UserCheck className="w-3 h-3" />
                  {isEn ? `${converted} Converted Students` : `${converted} تم تحويلهم لطلاب`}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddAttendee(evt);
                  }}
                  className="inline-flex items-center justify-center gap-1 min-h-8 px-2 rounded-lg border border-border bg-background text-[11px] font-semibold text-foreground hover:bg-muted active:scale-[0.97] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Plus className="w-3 h-3" />
                  {isEn ? "Add Attendee" : "تسجيل حاضر"}
                </button>
              </div>
            </div>
          </div>
        );
      })}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={isEn ? "Delete Demo Day event?" : "حذف فعالية الديمو داي؟"}
        content={
          isEn
            ? `This permanently removes "${pendingDelete?.title || ""}" and its attendees list.`
            : `سيتم حذف "${pendingDelete?.title || ""}" وقائمة الحضور المسجلين بها نهائيًا.`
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
    </div>
  );
}
