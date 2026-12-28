import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, CheckCheck, X } from "lucide-react";
import { markDemoDayAttendance } from "./api";
import { normalizeAttendanceStatus } from "./helpers";
import type {
  AttendanceMarkItem,
  AttendanceMarkStatus,
  DemoDayAttendee,
  DemoDayEvent,
} from "./types";

interface AttendanceDialogProps {
  isOpen: boolean;
  onClose: () => void;
  event: (DemoDayEvent & { attendees: DemoDayAttendee[] }) | null;
  onSaved: () => Promise<void> | void;
  isEn?: boolean;
}

const buildInitialMarks = (attendees: DemoDayAttendee[]): Record<string, AttendanceMarkStatus> => {
  const initial: Record<string, AttendanceMarkStatus> = {};
  for (const att of attendees) {
    const normalized = normalizeAttendanceStatus(att.attendanceStatus);
    if (normalized === "ATTENDED" || normalized === "ABSENT") {
      initial[att.id] = normalized;
    }
  }
  return initial;
};

export function AttendanceDialog({
  isOpen,
  onClose,
  event,
  onSaved,
  isEn = false,
}: AttendanceDialogProps) {
  const visibleAttendees = useMemo(
    () => (event?.attendees || []).filter((att) => att.attendanceStatus !== "CANCELLED"),
    [event],
  );

  const initialMarks = useMemo(() => buildInitialMarks(visibleAttendees), [visibleAttendees]);
  const [marks, setMarks] = useState<Record<string, AttendanceMarkStatus>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !event) return;
    setMarks(buildInitialMarks((event.attendees || []).filter((att) => att.attendanceStatus !== "CANCELLED")));
  }, [isOpen, event]);

  const changedMarks = useMemo<AttendanceMarkItem[]>(() => {
    const list: AttendanceMarkItem[] = [];
    for (const att of visibleAttendees) {
      const current = marks[att.id];
      if (current && current !== initialMarks[att.id]) {
        list.push({ attendeeId: att.id, status: current });
      }
    }
    return list;
  }, [visibleAttendees, marks, initialMarks]);

  const handleToggle = (attendeeId: string, nextStatus: AttendanceMarkStatus) => {
    setMarks((prev) => {
      const copy = { ...prev };
      if (copy[attendeeId] === nextStatus && !initialMarks[attendeeId]) {
        delete copy[attendeeId];
      } else {
        copy[attendeeId] = nextStatus;
      }
      return copy;
    });
  };

  const handleMarkAllAttended = () => {
    const next: Record<string, AttendanceMarkStatus> = {};
    for (const att of visibleAttendees) {
      next[att.id] = "ATTENDED";
    }
    setMarks(next);
  };

  const handleSave = async () => {
    if (!event || changedMarks.length === 0) return;
    setSaving(true);
    try {
      const res = await markDemoDayAttendance(event.id, changedMarks);
      const updated = Number(res?.updated ?? changedMarks.length);
      const remaining = Number(res?.remaining ?? 0);
      const completed = Boolean(res?.completed);
      toast.success(
        isEn
          ? `Saved ${updated} mark(s), ${remaining} remaining${completed ? " — session closed" : ""}`
          : `تم حفظ ${updated} حالة، متبقي ${remaining}${completed ? " — تم إغلاق الجلسة" : ""}`,
      );
      await onSaved();
      onClose();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Failed to save attendance"
            : "فشل حفظ الحضور",
      );
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving && changedMarks.length === 0) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, saving, changedMarks.length, onClose]);

  if (!isOpen || !event) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-background/80 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? "Record attendance" : "تسجيل الحضور"}
    >
      <div
        className="bg-card border border-border/80 rounded-xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        dir={isEn ? "ltr" : "rtl"}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-border/70">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground truncate">
              {isEn ? "Record attendance" : "تسجيل الحضور"} — {event.title}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {visibleAttendees.length > 0 && (
              <button
                type="button"
                onClick={handleMarkAllAttended}
                className="inline-flex items-center gap-1.5 min-h-9 px-3 rounded-lg text-xs font-semibold border border-success/30 bg-success/10 text-success hover:bg-success/20 active:scale-[0.97] transition-all"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{isEn ? "Mark all attended" : "تحديد الكل حضر"}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={isEn ? "Close" : "إغلاق"}
              className="grid place-items-center w-9 h-9 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Attendees List */}
        <div className="flex-1 overflow-y-auto divide-y divide-border/60">
          {visibleAttendees.length === 0 ? (
            <div className="p-10 text-center text-xs text-muted-foreground">
              {isEn ? "No active attendees for this session" : "لا يوجد حضور مسجلين في هذه الجلسة"}
            </div>
          ) : (
            visibleAttendees.map((att) => {
              const current = marks[att.id];
              const isAttended = current === "ATTENDED";
              const isAbsent = current === "ABSENT";
              return (
                <div
                  key={att.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-sm font-semibold text-foreground truncate">
                      {att.studentName}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                      {att.guardianName && <span className="truncate">{att.guardianName}</span>}
                      {att.guardianName && <span className="text-border" aria-hidden>|</span>}
                      <span dir="ltr" className="font-mono tabular-nums text-foreground">
                        {att.phone}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      aria-pressed={isAttended}
                      aria-label={`${att.studentName} — ${isEn ? "Attended" : "حضر"}`}
                      onClick={() => handleToggle(att.id, "ATTENDED")}
                      className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold border transition-all active:scale-[0.97] ${
                        isAttended
                          ? "bg-success text-success-foreground border-success"
                          : "bg-background text-foreground border-border hover:bg-success/10 hover:text-success hover:border-success/30"
                      }`}
                    >
                      {isEn ? "Attended" : "حضر"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={isAbsent}
                      aria-label={`${att.studentName} — ${isEn ? "Absent" : "ما حضرش"}`}
                      onClick={() => handleToggle(att.id, "ABSENT")}
                      className={`min-h-10 px-3.5 rounded-lg text-xs font-semibold border transition-all active:scale-[0.97] ${
                        isAbsent
                          ? "bg-destructive text-destructive-foreground border-destructive"
                          : "bg-background text-foreground border-border hover:bg-destructive/10 hover:text-destructive hover:border-destructive/30"
                      }`}
                    >
                      {isEn ? "Absent" : "ما حضرش"}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-border/70 bg-muted/20">
          <span className="text-xs text-muted-foreground tabular-nums font-mono">
            {changedMarks.length} {isEn ? "changed" : "تعديل"}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="min-h-9 px-4 rounded-lg text-xs font-medium border border-border bg-background text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              {isEn ? "Cancel" : "إلغاء"}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || changedMarks.length === 0}
              className="inline-flex items-center gap-1.5 min-h-9 px-4 rounded-lg text-xs font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] transition-all disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? isEn
                    ? "Saving…"
                    : "جاري الحفظ…"
                  : isEn
                    ? "Save attendance"
                    : "حفظ الحضور"}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
