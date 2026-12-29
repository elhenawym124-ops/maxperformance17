import React, { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, User, X } from "lucide-react";
import type { EducationStudent } from "../types";
import type { QuickStudentInput } from "./useEnrollmentForm";
import { QuickStudentForm } from "./QuickStudentForm";
import { ERROR_CLS, FIELD_CLS, LABEL_CLS } from "./fieldStyles";

export interface EnrollmentStudentFieldProps {
  isEn: boolean;
  activeStudents: EducationStudent[];
  selectedStudent: EducationStudent | null;
  onSelectStudent: (id: string) => void;
  onClearStudent: () => void;
  onQuickCreate: (input: QuickStudentInput) => Promise<{ ok: boolean; error?: string }>;
  error?: string;
  searchInputRef: React.RefObject<HTMLInputElement>;
}

export const EnrollmentStudentField: React.FC<EnrollmentStudentFieldProps> = ({
  isEn,
  activeStudents,
  selectedStudent,
  onSelectStudent,
  onClearStudent,
  onQuickCreate,
  error,
  searchInputRef,
}) => {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? activeStudents.filter((s) => {
          const full = `${s.firstName || ""} ${s.lastName || ""}`.toLowerCase();
          return (
            full.includes(q) ||
            (s.code || "").toLowerCase().includes(q) ||
            (s.phone || "").toLowerCase().includes(q)
          );
        })
      : activeStudents;
    return list.slice(0, 8);
  }, [activeStudents, query]);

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
                {selectedStudent.code ? <span className="font-mono tabular-nums" dir="ltr">#{selectedStudent.code}</span> : null}
                {selectedStudent.phone ? <span className="font-mono tabular-nums" dir="ltr">{selectedStudent.phone}</span> : null}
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

  if (creating) {
    return (
      <QuickStudentForm
        isEn={isEn}
        onCancel={() => setCreating(false)}
        onCreated={() => {
          setCreating(false);
          setQuery("");
          setOpen(false);
        }}
        onQuickCreate={onQuickCreate}
      />
    );
  }

  return (
    <div className="space-y-1.5" ref={containerRef}>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor="enrollment-student-search" className={LABEL_CLS}>
          {isEn ? "Student *" : "الطالب *"}
        </label>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setCreating(true);
          }}
          className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-primary hover:underline"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isEn ? "New student" : "طالب جديد"}</span>
        </button>
      </div>

      <div className="relative">
        <input
          ref={searchInputRef}
          id="enrollment-student-search"
          type="text"
          className={`${FIELD_CLS} ps-9 pe-9`}
          placeholder={isEn ? "Search by name, code, or phone..." : "ابحث بالاسم أو الكود أو الهاتف..."}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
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
                    onSelectStudent(s.id);
                    setQuery("");
                    setOpen(false);
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors hover:bg-muted/60"
                >
                  <span className="truncate font-semibold text-foreground">
                    {s.firstName} {s.lastName || ""}
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums" dir="ltr">
                    {s.code ? <span>#{s.code}</span> : null}
                    {s.phone ? <span>{s.phone}</span> : null}
                  </span>
                </button>
              ))
            ) : (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                {activeStudents.length === 0
                  ? isEn ? "No students yet" : "لا يوجد طلاب مسجلين"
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
