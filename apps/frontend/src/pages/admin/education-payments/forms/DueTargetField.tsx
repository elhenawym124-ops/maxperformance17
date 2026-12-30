import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { money } from "../shared";
import { ERROR_CLS, FIELD_CLS, LABEL_CLS } from "../../education-management/forms/fieldStyles";

export interface RecordTarget {
  enrollmentId?: string;
  groupMemberId?: string;
  studentId?: string;
  packageId?: string | null;
  groupId?: string;
  studentName?: string;
  label: string;
  remaining: number;
}

export interface DueTargetFieldProps {
  isEn: boolean;
  currency: string;
  preset?: RecordTarget | null;
  targets: RecordTarget[];
  loading: boolean;
  selectedTarget: RecordTarget | null;
  onSelect: (target: RecordTarget) => void;
  onClear: () => void;
  error?: string;
  searchInputRef: React.RefObject<HTMLInputElement>;
}

const targetIdOf = (t: RecordTarget): string =>
  t.enrollmentId ? `E:${t.enrollmentId}` : `G:${t.groupMemberId}`;

export const DueTargetField: React.FC<DueTargetFieldProps> = ({
  isEn,
  currency,
  preset,
  targets,
  loading,
  selectedTarget,
  onSelect,
  onClear,
  error,
  searchInputRef,
}) => {
  const searchId = useId();
  const [query, setQuery] = useState("");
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
      ? targets.filter((t) => {
          const name = (t.studentName || "").toLowerCase();
          const label = (t.label || "").toLowerCase();
          return name.includes(q) || label.includes(q);
        })
      : targets;
    return list.slice(0, 8);
  }, [targets, query]);

  if (selectedTarget) {
    return (
      <div className="space-y-1.5">
        <span className={LABEL_CLS}>{isEn ? "Due item *" : "المستحق *"}</span>
        <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/40 p-3">
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-foreground">
              {selectedTarget.label}
            </div>
            <div className="text-xs text-muted-foreground">
              <span>{isEn ? "Remaining:" : "المتبقي:"}</span>{" "}
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {money(selectedTarget.remaining)}
              </span>{" "}
              <span>{currency}</span>
            </div>
          </div>
          {!preset ? (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-8"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isEn ? "Change" : "تغيير"}</span>
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5" ref={containerRef}>
      <label htmlFor={searchId} className={LABEL_CLS}>
        {isEn ? "Due item *" : "المستحق *"}
      </label>

      <div className="relative">
        <input
          ref={searchInputRef}
          id={searchId}
          type="text"
          className={`${FIELD_CLS} ps-9 pe-9`}
          placeholder={isEn ? "Search by student name or label..." : "ابحث باسم الطالب أو المستحق..."}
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
            className="absolute end-1 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}

        {open ? (
          <div className="absolute z-20 mt-1 max-h-60 w-full divide-y divide-border/70 overflow-y-auto rounded-lg border border-border/70 bg-card shadow-lg">
            {loading ? (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                {isEn ? "Loading dues..." : "جارٍ تحميل المستحقات..."}
              </div>
            ) : matches.length > 0 ? (
              matches.map((target) => (
                <button
                  key={targetIdOf(target)}
                  type="button"
                  onClick={() => {
                    onSelect(target);
                    setQuery("");
                    setOpen(false);
                  }}
                  className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors hover:bg-muted/60"
                >
                  <span className="truncate font-semibold text-foreground">{target.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <span className="font-mono font-semibold text-foreground tabular-nums">
                      {money(target.remaining)}
                    </span>{" "}
                    <span>{currency}</span>
                  </span>
                </button>
              ))
            ) : (
              <div className="px-3 py-3 text-center text-xs text-muted-foreground">
                {targets.length === 0
                  ? isEn ? "No outstanding dues" : "لا توجد مستحقات"
                  : isEn ? "No matching dues" : "لا توجد نتائج مطابقة"}
              </div>
            )}
          </div>
        ) : null}
      </div>

      {error ? <p role="alert" className={ERROR_CLS}>{error}</p> : null}
    </div>
  );
};
