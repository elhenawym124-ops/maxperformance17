import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, User, X } from "lucide-react";
import {
  ERROR_CLS,
  FIELD_CLS,
  LABEL_CLS,
} from "../../education-management/forms/fieldStyles";

export interface GroupStudentOption {
  id: string;
  firstName?: string;
  lastName?: string;
  code?: string | null;
  phone?: string | null;
}

export interface GroupStudentFieldProps {
  isEn: boolean;
  students: GroupStudentOption[];
  selectedStudent: GroupStudentOption | null;
  query: string;
  onQueryChange: (q: string) => void;
  onSelectStudent: (student: GroupStudentOption) => void;
  onClearStudent: () => void;
  error?: string;
  searchInputRef: React.RefObject<HTMLInputElement>;
}

export const GroupStudentField: React.FC<GroupStudentFieldProps> = ({
  isEn,
  students,
  selectedStudent,
  query,
  onQueryChange,
  onSelectStudent,
  onClearStudent,
  error,
  searchInputRef,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? students.filter((s) => {
          const full = `${s.firstName || ""} ${s.lastName || ""}`.toLowerCase();
          return (
            full.includes(q) ||
            (s.code || "").toLowerCase().includes(q) ||
            (s.phone || "").toLowerCase().includes(q)
          );
        })
      : students;
    return list.slice(0, 8);
  }, [students, query]);

  if (selectedStudent) {
    return (
      <div className="space-y-1.5">
        <span className={LABEL_CLS}>{isEn ? "Student *" : "الطالب *"}</span>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 p-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <User className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">
                {selectedStudent.firstName} {selectedStudent.lastName || ""}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {selectedStudent.code ? (
                  <span className="font-mono tabular-nums" dir="ltr">#{selectedStudent.code}</span>
                ) : null}
                {selectedStudent.phone ? (
                  <span className="font-mono tabular-nums" dir="ltr">{selectedStudent.phone}</span>
                ) : null}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClearStudent}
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
      <label htmlFor="group-enroll-student-search" className={LABEL_CLS}>
        {isEn ? "Student *" : "الطالب *"}
      </label>

      <div className="relative">
        <input
          ref={searchInputRef}
          id="group-enroll-student-search"
          type="text"
          className={`${FIELD_CLS} ps-9 pe-9`}
          placeholder={isEn ? "Search by name, code, or phone..." : "ابحث بالاسم أو الكود أو الهاتف..."}
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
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
            onClick={() => onQueryChange("")}
            aria-label={isEn ? "Clear search" : "مسح البحث"}
            className="absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}

        {open ? (
          <div className="absolute z-20 mt-1 max-h-60 w-full divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card shadow-lg">
            {matches.length > 0 ? (
              matches.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    onSelectStudent(s);
                    onQueryChange("");
                    setOpen(false);
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors hover:bg-muted/60"
                >
                  <span className="truncate font-semibold text-foreground">
                    {s.firstName} {s.lastName || ""}
                  </span>
                  <span
                    className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums"
                    dir="ltr"
                  >
                    {s.code ? <span>#{s.code}</span> : null}
                    {s.phone ? <span>{s.phone}</span> : null}
                  </span>
                </button>
              ))
            ) : (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                {students.length === 0
                  ? isEn ? "No available students" : "لا يوجد طلاب متاحون"
                  : isEn ? "No matching students" : "لا توجد نتائج مطابقة"}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {error ? <p role="alert" className={ERROR_CLS}>{error}</p> : null}
    </div>
  );
};
