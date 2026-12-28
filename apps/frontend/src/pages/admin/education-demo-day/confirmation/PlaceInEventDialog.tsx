import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Skeleton } from "../../../../components/ui/skeleton";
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

  const handleSubmit = async () => {
    if (submitting || !selectedId || leads.length === 0) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await assignRequestsToEventApi(
        selectedId,
        leads.map((lead) => lead.id)
      );
      setResult({ assignedCount: res.assignedCount, skipped: res.skipped || [] });
      onDone();
    } catch (err) {
      setError(errorMessage(err, isEn ? "Could not place leads in the event" : "فشل تسكين الطلبات في الفعالية"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen: boolean) => {
        if (!nextOpen && !submitting) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto rounded-xl border border-border/70 bg-card p-4 text-foreground sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-foreground">
            {isEn ? "Place in event" : "تسكين في فعالية"}
          </DialogTitle>
        </DialogHeader>
        <div className="text-xs text-muted-foreground">
          {isEn ? "Requests: " : "عدد الطلبات: "}
          <span className="font-mono tabular-nums text-foreground">{leads.length}</span>
          {result ? null : isEn ? " · parents get a WhatsApp confirmation" : " · بيتبعت تأكيد واتساب لولي الأمر"}
        </div>

        {result ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-success">
              {isEn ? `Placed: ${result.assignedCount}` : `تم التسكين: ${result.assignedCount}`}
            </p>
            {result.skipped.length > 0 ? (
              <div className="flex flex-col gap-1">
                <span className="text-xs font-semibold text-muted-foreground">
                  {isEn ? "Skipped" : "تم تخطيهم"}
                </span>
                <ul className="flex flex-col gap-1 border-t border-border/70">
                  {result.skipped.map((entry) => {
                    const lead = leads.find((item) => item.id === entry.requestId);
                    return (
                      <li
                        key={`${entry.requestId}-${entry.reason || ""}`}
                        className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 py-1.5 text-xs"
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
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-9 items-center rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {isEn ? "Close" : "إغلاق"}
              </button>
            </div>
          </div>
        ) : (
          <>
            {loading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : loadError ? (
              <p role="alert" className="text-xs text-destructive">
                {loadError}
              </p>
            ) : events.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {isEn ? "No available events" : "لا توجد فعاليات متاحة"}
              </p>
            ) : (
              <div role="radiogroup" aria-label={isEn ? "Events" : "الفعاليات"} className="flex flex-col">
                {events.map((event) => {
                  const active = selectedId === event.id;
                  const left = seatsLeft(event);
                  return (
                    <button
                      key={event.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setSelectedId(event.id)}
                      className={`flex flex-col gap-1 border-t border-border/70 px-2 py-2.5 text-start transition-colors first:border-t-0 hover:bg-muted/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                        active ? "bg-primary/10" : ""
                      }`}
                    >
                      <span className="text-xs font-semibold text-foreground">{event.title}</span>
                      <span className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span>{formatCairoDateTime(event.scheduledAt, isEn)}</span>
                        {event.branchName ? <span>{event.branchName}</span> : null}
                        <span>{formatEventTypeLabel(event.eventType, event.price, isEn)}</span>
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
              <p role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="inline-flex h-9 items-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
              >
                {isEn ? "Cancel" : "إلغاء"}
              </button>
              <button
                type="button"
                disabled={submitting || loading || !selectedId}
                onClick={handleSubmit}
                className="inline-flex h-9 items-center rounded-lg border border-transparent bg-primary px-3.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isEn ? "Place" : "تسكين"}
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
