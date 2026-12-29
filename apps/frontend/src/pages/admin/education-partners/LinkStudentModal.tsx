import { useEffect, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { searchStudents, setStudentPartner } from "./partnersApi";
import type { StudentPickerItem } from "./types";

export interface LinkStudentModalProps {
  open: boolean;
  partnerId: string;
  linkedStudentIds: Set<string>;
  isEn: boolean;
  onClose: () => void;
  onLinked: () => void;
}

const fullName = (student: StudentPickerItem): string =>
  `${student.firstName ?? ""} ${student.lastName ?? ""}`.trim() || "—";

export function LinkStudentModal({
  open,
  partnerId,
  linkedStudentIds,
  isEn,
  onClose,
  onLinked,
}: LinkStudentModalProps) {
  const [query, setQuery] = useState("");
  const [students, setStudents] = useState<StudentPickerItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [pendingStudent, setPendingStudent] = useState<StudentPickerItem | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setPendingStudent(null);
    setReason("");
    setError("");
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchStudents(query.trim())
        .then((rows) => {
          if (alive) setStudents(rows);
        })
        .catch((err: unknown) => {
          if (!alive) return;
          setStudents([]);
          setError(
            err instanceof Error
              ? err.message
              : isEn
                ? "Failed to load students"
                : "تعذر جلب الطلاب",
          );
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 300);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [open, query, isEn]);

  if (!open) return null;

  const submitLink = async (student: StudentPickerItem, transferReason?: string) => {
    setLinkingId(student.id);
    setError("");
    try {
      await setStudentPartner(student.id, {
        partnerId,
        channel: "MANUAL",
        ...(transferReason ? { reason: transferReason } : {}),
      });
      toast.success(isEn ? "Student linked" : "تم ربط الطالب بالشريك");
      onLinked();
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("سبب") || /reason/i.test(msg)) {
        setPendingStudent(student);
        setError(msg || (isEn ? "Enter a reason to move this student" : "اكتب سبب تغيير الشريك"));
      } else {
        const fallback = isEn ? "Failed to link student" : "تعذر ربط الطالب";
        setError(msg || fallback);
        toast.error(msg || fallback);
      }
    } finally {
      setLinkingId(null);
    }
  };

  const handleConfirmMove = () => {
    if (!pendingStudent) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setError(isEn ? "Enter a reason to move this student" : "اكتب سبب تغيير الشريك");
      return;
    }
    void submitLink(pendingStudent, trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs sm:p-4"
      dir={isEn ? "ltr" : "rtl"}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="link-student-title"
        className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-xl border border-border/70 bg-card"
      >
        <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
          <h2 id="link-student-title" className="text-sm font-semibold text-foreground">
            {isEn ? "Link student" : "ربط طالب"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            title={isEn ? "Close" : "إغلاق"}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="border-b border-border/70 p-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isEn ? "Search by name, code, or phone" : "بحث بالاسم أو الكود أو الموبايل"}
              aria-label={isEn ? "Search students" : "بحث عن طالب"}
              className="w-full rounded-lg border border-input bg-background py-2 pe-3 ps-9 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            />
          </div>
        </div>

        {pendingStudent ? (
          <div className="space-y-2.5 border-b border-border/70 bg-muted/30 p-3">
            <p className="text-xs font-medium text-foreground">{fullName(pendingStudent)}</p>
            <label className="block text-[11px] font-medium text-muted-foreground">
              {isEn ? "Reason for changing partner" : "سبب تغيير الشريك"}
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="mt-1 w-full rounded-lg border border-input bg-background px-2.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </label>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingStudent(null);
                  setReason("");
                  setError("");
                }}
                className="inline-flex h-8 items-center rounded-lg border border-border/70 px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
              >
                {isEn ? "Cancel" : "إلغاء"}
              </button>
              <button
                type="button"
                disabled={linkingId === pendingStudent.id}
                onClick={handleConfirmMove}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
              >
                {linkingId === pendingStudent.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                <span>{isEn ? "Confirm transfer" : "تأكيد النقل"}</span>
              </button>
            </div>
          </div>
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-border/70">
          {loading ? (
            [1, 2, 3].map((i) => (
              <div key={i} className="flex animate-pulse items-center justify-between px-4 py-3">
                <div className="space-y-1.5">
                  <div className="h-3.5 w-32 rounded bg-muted" />
                  <div className="h-3 w-20 rounded bg-muted/70" />
                </div>
                <div className="h-8 w-14 rounded-lg bg-muted" />
              </div>
            ))
          ) : students.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-muted-foreground">
              {isEn ? "No matching students" : "لا يوجد طلاب مطابقون"}
            </p>
          ) : (
            students.map((student) => {
              const linked = linkedStudentIds.has(student.id);
              const busy = linkingId === student.id;
              return (
                <div key={student.id} className="flex items-center justify-between gap-2 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-foreground">{fullName(student)}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      {student.code ? <span className="font-mono tabular-nums">{student.code}</span> : null}
                      {student.phone ? (
                        <span dir="ltr" className="font-mono tabular-nums">
                          {student.phone}
                        </span>
                      ) : null}
                    </p>
                  </div>
                  {linked ? (
                    <span className="shrink-0 rounded-md border border-border/70 bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                      {isEn ? "Linked" : "مرتبط"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void submitLink(student)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                      <span>{isEn ? "Link" : "ربط"}</span>
                    </button>
                  )}
                </div>
              );
            })
          )}
        </div>

        {error ? (
          <p role="alert" className="border-t border-destructive/30 bg-destructive/10 px-4 py-2 text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
