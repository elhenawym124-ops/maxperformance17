import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Skeleton } from "../../../../components/ui/skeleton";
import { FormSheet } from "../../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  focusAndScroll,
} from "../../education-management/forms/fieldStyles";
import { fetchDemoDays } from "../api";
import type { DemoDayEvent } from "../types";
import { formatEventTypeLabel } from "../helpers";
import { assignRequestsToEventApi } from "./api";
import type { AssignTarget } from "./types";
import { errorMessage } from "./format";
import { formatCairoDateTime } from "./time";

interface PlaceInEventDialogProps {
  open: boolean;
  leads: AssignTarget[];
  isEn: boolean;
  onClose: () => void;
  onDone: () => void;
}

interface AssignResult {
  assignedCount: number;
  skipped: Array<{ requestId: string; studentName?: string; reason?: string }>;
}

function seatsLeft(event: DemoDayEvent): number {
  const capacity = Number(event.capacity || 0);
  if (capacity <= 0) return Number.POSITIVE_INFINITY;
  return capacity - Number(event.totalAttendees || 0);
}

export function PlaceInEventDialog({ open, leads, isEn, onClose, onDone }: PlaceInEventDialogProps) {
  const [events, setEvents] = useState<DemoDayEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssignResult | null>(null);
  const savingRef = useRef(false);
  const firstEventRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedId("");
    setError(null);
    setResult(null);
    setLoadError(null);
    setLoading(true);
    let alive = true;
    const now = Date.now();
    fetchDemoDays()
      .then((list) => {
        if (!alive) return;
        const available = (Array.isArray(list) ? list : [])
          .filter((event) => {
            if (event.status === "CANCELLED" || event.status === "COMPLETED") return false;
            const at = new Date(event.scheduledAt).getTime();
            if (!Number.isFinite(at) || at < now) return false;
            return seatsLeft(event) > 0;
          })
          .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
        setEvents(available);
      })
      .catch((err) => {
        if (alive) setLoadError(errorMessage(err, isEn ? "Could not load events" : "فشل جلب الفعاليات"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, isEn]);

  if (!open) return null;

  const handleClose = () => {
    if (!savingRef.current) onClose();
  };

  const handleSubmit = async () => {
    if (savingRef.current) return;
    if (!selectedId) {
      setError(isEn ? "Select an event" : "اختر فعالية");
      focusAndScroll(firstEventRef.current);
      return;
    }
    if (leads.length === 0) return;

    savingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const res = await assignRequestsToEventApi(
        selectedId,
        leads.map((lead) => lead.id),
      );
      setResult({ assignedCount: res.assignedCount, skipped: res.skipped || [] });
      onDone();
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not place leads in the event" : "فشل تسكين الطلبات في الفعالية"));
    } finally {
      savingRef.current = false;
      setSubmitting(false);
    }
  };

  const footer = result ? (
    <div className="flex items-center justify-end">
      <button type="button" onClick={handleClose} className={BTN_PRIMARY_CLS}>
        {isEn ? "Close" : "إغلاق"}
      </button>
    </div>
  ) : (
    <div className="flex items-center justify-end gap-2">
      <button type="button" onClick={handleClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Cancel" : "إلغاء"}
      </button>
      <button
        type="button"
        disabled={submitting}
        onClick={() => void handleSubmit()}
        className={BTN_PRIMARY_CLS}
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
        <span>
          {submitting
            ? isEn ? "Placing..." : "جارٍ التسكين..."
            : isEn ? "Place" : "تسكين"}
        </span>
      </button>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Place in event" : "تسكين في فعالية"}
      onClose={handleClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3">
        <div className="border-b border-border/70 pb-2 text-xs text-muted-foreground">
          {isEn ? "Requests: " : "عدد الطلبات: "}
          <span className="font-mono tabular-nums text-foreground">{leads.length}</span>
          {result
            ? null
            : isEn
              ? " · WhatsApp confirmation will be sent"
              : " · بيتبعت تأكيد واتساب"}
        </div>

        {result ? (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-success">
              {isEn ? "Placed: " : "تم التسكين: "}
              <span className="font-mono tabular-nums">{result.assignedCount}</span>
            </p>
            {result.skipped.length > 0 ? (
              <div className="space-y-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  {isEn ? "Skipped" : "تم تخطيهم"}
                </span>
                <ul className="divide-y divide-border/70 border-t border-border/70">
                  {result.skipped.map((entry) => {
                    const lead = leads.find((item) => item.id === entry.requestId);
                    return (
                      <li
                        key={`${entry.requestId}-${entry.reason || ""}`}
                        className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                      >
                        <span className="font-medium text-foreground">
                          {entry.studentName || lead?.studentName || entry.requestId}
                        </span>
                        <span className="text-destructive">{entry.reason || "—"}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : loadError ? (
              <p role="alert" className={ERROR_CLS}>
                {loadError}
              </p>
            ) : events.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {isEn ? "No available events" : "لا توجد فعاليات متاحة"}
              </p>
            ) : (
              <div
                role="radiogroup"
                aria-label={isEn ? "Events" : "الفعاليات"}
                className="divide-y divide-border/70"
              >
                {events.map((event, idx) => {
                  const active = selectedId === event.id;
                  const left = seatsLeft(event);
                  return (
                    <button
                      key={event.id}
                      ref={idx === 0 ? firstEventRef : undefined}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setSelectedId(event.id);
                        if (error) setError(null);
                      }}
                      className={`flex min-h-11 w-full flex-col gap-1 px-2 py-2.5 text-start transition-colors hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        active ? "bg-primary/10" : ""
                      }`}
                    >
                      <span className="text-xs font-semibold text-foreground">{event.title}</span>
                      <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span>{formatCairoDateTime(event.scheduledAt, isEn)}</span>
                        {event.branchName ? <span>{event.branchName}</span> : null}
                        <span>{formatEventTypeLabel(event.eventType, event.price, isEn, event.agePrices)}</span>
                        <span>
                          {isEn ? "Seats left: " : "المقاعد المتبقية: "}
                          <span className="font-mono tabular-nums">
                            {Number.isFinite(left) ? left : "—"}
                          </span>
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {error ? (
              <p role="alert" className={ERROR_CLS}>
                {error}
              </p>
            ) : null}
          </>
        )}
      </div>
    </FormSheet>
  );
}
