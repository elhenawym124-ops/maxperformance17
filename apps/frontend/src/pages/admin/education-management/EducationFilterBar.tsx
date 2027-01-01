import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Search, SlidersHorizontal, X } from "lucide-react";

export const EDUCATION_FILTER_FIELD =
  "w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary lg:w-auto lg:max-w-44";

export interface EducationFilterBarProps {
  search?: { value: string; onChange: (value: string) => void; placeholder: string };
  /** Selects and dates, styled with EDUCATION_FILTER_FIELD. On a phone they stay folded behind the button. */
  children?: ReactNode;
  /** How many of the folded filters are set. */
  activeCount?: number;
  onReset?: () => void;
  /** Always visible, such as a view switch. */
  trailing?: ReactNode;
}

/** Search and filters on one row; the filters fold on small screens so the list stays in view. */
export function EducationFilterBar({ search, children, activeCount = 0, onReset, trailing }: EducationFilterBarProps) {
  const { i18n } = useTranslation();
  const isEn = i18n?.language === "en";
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 p-2.5 sm:p-3">
      {search ? (
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <input
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.placeholder}
            aria-label={search.placeholder}
            className="w-full rounded-lg border border-input bg-background py-1.5 pe-3 ps-9 text-xs text-foreground lg:text-xs! placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>
      ) : null}
      {children ? (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors lg:hidden ${
            open || activeCount > 0
              ? "border-primary/40 bg-primary/10 text-primary"
              : "border-border/70 text-muted-foreground hover:text-foreground"
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          {isEn ? "Filter" : "فلترة"}
          {activeCount > 0 ? <span className="font-mono tabular-nums">{activeCount}</span> : null}
        </button>
      ) : null}
      {trailing}
      {children ? (
        <div className={`${open ? "grid" : "hidden"} order-last w-full grid-cols-2 gap-2 lg:order-none lg:flex lg:w-auto lg:items-center`}>
          {children}
          {activeCount > 0 && onReset ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {isEn ? "Clear" : "مسح"}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
