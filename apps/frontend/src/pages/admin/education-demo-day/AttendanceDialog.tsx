import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { markDemoDayAttendance } from "./api";
import { normalizeAttendanceStatus } from "./helpers";
import { EducationSegments } from "../education-management/EducationSegments";
import { FormSheet } from "../education-management/forms/FormSheet";
import {
  BTN_PRIMARY_CLS,
  BTN_SECONDARY_CLS,
  ERROR_CLS,
  focusAndScroll,
} from "../education-management/forms/fieldStyles";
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
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !event) return;
    setMarks(
      buildInitialMarks(
        (event.attendees || []).filter((att) => att.attendanceStatus !== "CANCELLED"),
      ),
    );
    setError(null);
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

  const changedCountRef = useRef(0);
  changedCountRef.current = changedMarks.length;

  // Block FormSheet's Escape handler while unsaved marks exist or saving is in flight.
  useEffect(() => {
    if (!isOpen) return;
    const guardEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && (savingRef.current || changedCountRef.current > 0)) {
        e.stopImmediatePropagation();
      }
    };
    window.addEventListener("keydown", guardEscape, true);
    return () => window.removeEventListener("keydown", guardEscape, true);
  }, [isOpen]);

  const handleToggle = (attendeeId: string, nextStatus: AttendanceMarkStatus | "") => {
    if (!nextStatus) return;
    setError(null);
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
    setError(null);
    const next: Record<string, AttendanceMarkStatus> = {};
    for (const att of visibleAttendees) {
      next[att.id] = "ATTENDED";
    }
    setMarks(next);
  };

  const handleSave = async () => {
    if (!event || savingRef.current) return;
    if (changedMarks.length === 0) {
      setError(isEn ? "Mark at least one attendee" : "حدد حضور طفل واحد على الأقل");
      const firstBtn = listRef.current?.querySelector("button") as HTMLElement | null;
      focusAndScroll(firstBtn);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setError(null);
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
      const msg =
        err instanceof Error
          ? err.message
          : isEn
            ? "Failed to save attendance"
            : "فشل حفظ الحضور";
      setError(msg);
      toast.error(msg);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  if (!isOpen || !event) return null;

  const footer = (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">
        <span className="font-mono tabular-nums">{changedMarks.length}</span>{" "}
        {isEn ? "changed" : "تعديل"}
      </span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
          {isEn ? "Cancel" : "إلغاء"}
        </button>
        <button type="button" onClick={handleSave} disabled={saving} className={BTN_PRIMARY_CLS}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          <span>
            {saving
              ? isEn ? "Saving..." : "جارٍ الحفظ..."
              : isEn ? "Save attendance" : "حفظ الحضور"}
          </span>
        </button>
      </div>
    </div>
  );

  return (
    <FormSheet
      title={isEn ? "Record attendance" : "تسجيل الحضور"}
      onClose={onClose}
      footer={footer}
      isEn={isEn}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2.5">
          <span className="min-w-0 truncate text-xs font-semibold text-foreground">
            {event.title}
          </span>
          {visibleAttendees.length > 0 ? (
            <button
              type="button"
              onClick={handleMarkAllAttended}
              className={BTN_SECONDARY_CLS}
            >
              {isEn ? "Mark all attended" : "تحديد الكل حضر"}
            </button>
          ) : null}
        </div>

        {error ? (
          <p role="alert" className={ERROR_CLS}>
            {error}
          </p>
        ) : null}

        <div ref={listRef} className="divide-y divide-border/70">
          {visibleAttendees.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {isEn ? "No active attendees for this session" : "لا يوجد حضور مسجلين في هذه الجلسة"}
            </p>
          ) : (
            visibleAttendees.map((att) => (
              <div
                key={att.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="truncate text-sm font-semibold text-foreground">
                    {att.studentName}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {att.guardianName ? <span className="truncate">{att.guardianName}</span> : null}
                    {att.guardianName ? <span aria-hidden="true">·</span> : null}
                    <span dir="ltr" className="font-mono tabular-nums text-foreground">
                      {att.phone}
                    </span>
                  </div>
                </div>
                <EducationSegments<AttendanceMarkStatus | "">
                  label={att.studentName}
                  value={marks[att.id] || ""}
                  onChange={(next) => handleToggle(att.id, next)}
                  options={[
                    { value: "ATTENDED", label: isEn ? "Attended" : "حضر" },
                    { value: "ABSENT", label: isEn ? "Absent" : "ما حضرش" },
                  ]}
                />
              </div>
            ))
          )}
        </div>
      </div>
    </FormSheet>
  );
}
