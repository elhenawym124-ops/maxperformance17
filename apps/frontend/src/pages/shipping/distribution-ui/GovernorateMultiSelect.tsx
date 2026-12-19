import React, { useMemo, useState } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  MagnifyingGlassIcon,
  MapPinIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { EGYPT_GOVERNORATES } from "../../../constants/egyptGovernorates";

interface GovernorateMultiSelectProps {
  label: string;
  value: string[];
  onChange: (next: string[]) => void;
  emptyLabel: string;
  testId: string;
  helperText?: string;
}

/**
 * Multi-select picker for Egyptian governorates/areas using the same names stored
 * by the routing engine (e.g. القاهرة، الجيزة، 6 أكتوبر).
 */
const GovernorateMultiSelect: React.FC<GovernorateMultiSelectProps> = ({
  label,
  value,
  onChange,
  emptyLabel,
  testId,
  helperText,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = useMemo(() => new Set((value || []).map(String)), [value]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return EGYPT_GOVERNORATES;
    return EGYPT_GOVERNORATES.filter(
      (gov) =>
        gov.nameAr.toLowerCase().includes(needle) ||
        gov.nameEn.toLowerCase().includes(needle) ||
        gov.regionNameAr.toLowerCase().includes(needle),
    );
  }, [query]);

  const toggle = (nameAr: string) => {
    onChange(
      selected.has(nameAr)
        ? value.filter((item) => item !== nameAr)
        : [...value, nameAr],
    );
  };

  return (
    <div data-testid={testId} className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="block text-[11px] font-semibold text-foreground">{label}</span>
        {value.length > 0 ? (
          <button
            type="button"
            onClick={() => onChange([])}
            className="inline-flex h-7 items-center rounded-md px-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-destructive/60"
          >
            مسح الكل
          </button>
        ) : null}
      </div>

      <button
        type="button"
        data-testid={`${testId}-toggle`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((previous) => !previous)}
        className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-border/80 bg-background px-3 text-start text-base text-foreground outline-hidden transition-colors hover:border-primary/40 focus:border-primary focus:ring-2 focus:ring-primary/15 sm:h-9 sm:px-2.5 sm:text-xs"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <MapPinIcon className="size-4 shrink-0 text-primary sm:size-3.5" aria-hidden="true" />
          <span className="truncate">
            {value.length > 0 ? `${value.length} محافظة محددة` : emptyLabel}
          </span>
        </span>
        <ChevronDownIcon
          className={`size-3.5 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>

      {helperText ? <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{helperText}</p> : null}

      {open ? (
        <div
          role="listbox"
          aria-label={label}
          aria-multiselectable="true"
          className="mt-2 rounded-xl border border-border/80 bg-card p-2 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <MagnifyingGlassIcon
                className="pointer-events-none absolute inset-y-0 end-2.5 my-auto size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                data-testid={`${testId}-search`}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="بحث عن محافظة..."
                className="h-11 w-full rounded-lg border border-border/80 bg-background pe-8 ps-3 text-base text-foreground outline-hidden transition-colors placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 sm:h-9 sm:px-2.5 sm:text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                const names = filtered.map((gov) => gov.nameAr);
                onChange([...new Set([...value, ...names])]);
              }}
              className="inline-flex h-11 shrink-0 items-center rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] sm:h-9 sm:text-[10px]"
            >
              تحديد المعروض
            </button>
          </div>

          {filtered.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-muted-foreground">لا توجد محافظة مطابقة</div>
          ) : (
            <div className="mt-2 grid max-h-56 grid-cols-2 gap-1 overflow-y-auto pe-0.5 sm:grid-cols-3">
              {filtered.map((gov) => {
                const active = selected.has(gov.nameAr);
                return (
                  <button
                    key={gov.id}
                    type="button"
                    role="option"
                    aria-selected={active}
                    data-testid={`${testId}-option-${gov.id}`}
                    onClick={() => toggle(gov.nameAr)}
                    className={`flex min-h-11 items-center justify-between gap-1 rounded-lg border px-2 py-1 text-start text-[12px] font-medium transition active:scale-[0.98] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 sm:min-h-8 sm:text-[11px] ${
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/70 bg-background text-foreground hover:border-primary/40 hover:bg-muted/40"
                    }`}
                    title={gov.nameEn}
                  >
                    <span className="truncate">{gov.nameAr}</span>
                    {active ? <CheckIcon className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                  </button>
                );
              })}
            </div>
          )}

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/60 pt-2">
            <span className="text-[10px] text-muted-foreground">
              المحدد: {value.length}
            </span>
            <button
              type="button"
              data-testid={`${testId}-done`}
              onClick={() => setOpen(false)}
              className="inline-flex h-11 items-center rounded-lg bg-primary px-3.5 text-[11px] font-semibold text-primary-foreground transition-colors hover:opacity-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70 active:scale-[0.98] sm:h-9"
            >
              تم
            </button>
          </div>
        </div>
      ) : null}

      {value.length > 0 ? (
        <div className="mt-1.5 flex flex-wrap gap-1" data-testid={`${testId}-chips`}>
          {value.map((name) => (
            <span
              key={name}
              className="inline-flex min-h-7 items-center gap-1 rounded-md border border-primary/15 bg-primary/10 px-2 text-[11px] font-medium text-primary"
            >
              {name}
              <button
                type="button"
                aria-label={`إزالة ${name}`}
                data-testid={`${testId}-remove-${name}`}
                onClick={() => onChange(value.filter((item) => item !== name))}
                className="-me-1 inline-flex size-6 items-center justify-center rounded-md transition-colors hover:bg-primary/10 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/70"
              >
                <XMarkIcon className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default GovernorateMultiSelect;
