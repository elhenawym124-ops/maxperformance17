import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, User, X } from "lucide-react";
import type { EducationEnrollment, EducationStudent } from "../../types";
import { ERROR_CLS, FIELD_CLS, LABEL_CLS } from "../fieldStyles";

export interface SessionEnrollmentFieldProps {
  isEn: boolean;
  inputId: string;
  enrollments: EducationEnrollment[];
  students: EducationStudent[];
  selectedEnrollment: EducationEnrollment | null;
  onSelect: (enrollment: EducationEnrollment) => void;
  onClear: () => void;
  error?: string;
  searchInputRef: React.RefObject<HTMLInputElement>;
}

function getStudentMeta(enrollment: EducationEnrollment, studentMap: Map<string, EducationStudent>) {
  const full = studentMap.get(enrollment.studentId);
  const firstName = enrollment.student?.firstName || full?.firstName || "";
  const lastName = enrollment.student?.lastName || full?.lastName || "";
  const name = `${firstName} ${lastName}`.trim() || "—";
  const code = enrollment.student?.code || full?.code || "";
  const phone = (enrollment.student as { phone?: string } | undefined)?.phone || full?.phone || "";
  const phone2 = full?.phone2 || "";
  return { name, code, phone, phone2 };
}

export const SessionEnrollmentField: React.FC<SessionEnrollmentFieldProps> = ({
  isEn,
  inputId,
  enrollments,
  students,
  selectedEnrollment,
  onSelect,
  onClear,
  error,
  searchInputRef,
}) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const studentMap = useMemo(() => {
    const map = new Map<string, EducationStudent>();
    for (const s of students) map.set(s.id, s);
    return map;
  }, [students]);

  const activeEnrollments = useMemo(
    () => enrollments.filter((e) => e.isActive !== false && Number(e.remainingHours) > 0),
    [enrollments]
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? activeEnrollments.filter((e) => {
          const meta = getStudentMeta(e, studentMap);
          return (
            meta.name.toLowerCase().includes(q) ||
            meta.code.toLowerCase().includes(q) ||
            meta.phone.toLowerCase().includes(q) ||
            meta.phone2.toLowerCase().includes(q)
          );
        })
      : activeEnrollments;
    return list.slice(0, 8);
  }, [activeEnrollments, query, studentMap]);

  if (selectedEnrollment) {
    const meta = getStudentMeta(selectedEnrollment, studentMap);
    const packageName = selectedEnrollment.package?.name || "—";
    return (
      <div className="space-y-1.5">
        <span className={LABEL_CLS}>{isEn ? "Subscription *" : "الاشتراك *"}</span>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-foreground">
                <span className="truncate">{meta.name}</span>
                {meta.code ? (
                  <span className="font-mono font-normal text-muted-foreground tabular-nums" dir="ltr">
                    #{meta.code}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span className="truncate">{packageName}</span>
                <span className="text-success">
                  <span className="font-mono font-semibold tabular-nums" dir="ltr">
                    {selectedEnrollment.remainingHours}/{selectedEnrollment.totalHours}
                  </span>{" "}
                  {isEn ? "hrs left" : "ساعة متبقية"}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-8"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? "Change" : "تغيير"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5" ref={containerRef}>
      <label htmlFor={inputId} className={LABEL_CLS}>
        {isEn ? "Subscription *" : "الاشتراك *"}
      </label>

      <div className="relative">
        <input
          ref={searchInputRef}
          id={inputId}
          type="text"
          className={`${FIELD_CLS} ps-9 pe-9`}
          placeholder={isEn ? "Search by student name, code, or phone..." : "ابحث باسم الطالب أو الكود أو الهاتف..."}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label={isEn ? "Clear search" : "مسح البحث"}
            className="absolute end-1 top-1/2 inline-flex min-h-8 min-w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}

        {open ? (
          <div className="absolute z-20 mt-1 max-h-60 w-full divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card shadow-lg">
            {matches.length > 0 ? (
              matches.map((enr) => {
                const meta = getStudentMeta(enr, studentMap);
                return (
                  <button
                    key={enr.id}
                    type="button"
                    onClick={() => {
                      onSelect(enr);
                      setQuery("");
                      setOpen(false);
                    }}
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors hover:bg-muted/60"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-foreground">{meta.name}</span>
                        {meta.code ? (
                          <span className="shrink-0 font-mono text-muted-foreground tabular-nums" dir="ltr">
                            #{meta.code}
                          </span>
                        ) : null}
                      </div>
                      <div className="truncate text-muted-foreground">{enr.package?.name || "—"}</div>
                    </div>
                    <span className="shrink-0 text-success">
                      <span className="font-mono font-semibold tabular-nums" dir="ltr">
                        {enr.remainingHours}/{enr.totalHours}
                      </span>{" "}
                      {isEn ? "h" : "س"}
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                {activeEnrollments.length === 0
                  ? isEn ? "No active subscriptions with hours left" : "لا توجد اشتراكات نشطة برصيد ساعات"
                  : isEn ? "No matching subscriptions" : "لا توجد نتائج مطابقة"}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {error ? <p role="alert" className={ERROR_CLS}>{error}</p> : null}
    </div>
  );
};
