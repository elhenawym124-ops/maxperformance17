import React from "react";
import { Link } from "react-router-dom";
import type { TFunction } from "i18next";
import { Download, RefreshCw, Search, X } from "lucide-react";
import { DateInput } from "../../../../components/ui/DateInput";
import {
  detectPreset,
  getPresetRange,
  toLocalDateString,
  type PeriodPreset,
} from "../preparationExitsApi";

interface ExitsToolbarProps {
  t: TFunction;
  inQueue: number;
  isFetching: boolean;
  isExporting: boolean;
  searchInput: string;
  isSearching: boolean;
  from: string;
  to: string;
  searchInputRef: React.RefObject<HTMLInputElement>;
  onSearchChange: (value: string) => void;
  onClearSearch: () => void;
  onRefresh: () => void;
  onExport: () => void;
  onRangeChange: (from: string, to: string) => void;
}

const PERIOD_OPTIONS: readonly Exclude<PeriodPreset, "custom">[] = [
  "today",
  "yesterday",
  "last7",
  "last30",
];

function getPeriodLabel(
  preset: Exclude<PeriodPreset, "custom">,
  t: TFunction,
): string {
  switch (preset) {
    case "today":
      return t("preparationExits.periods.today");
    case "yesterday":
      return t("preparationExits.periods.yesterday");
    case "last7":
      return t("preparationExits.periods.last7");
    case "last30":
      return t("preparationExits.periods.last30");
  }
}

export const ExitsToolbar: React.FC<ExitsToolbarProps> = ({
  t,
  inQueue,
  isFetching,
  isExporting,
  searchInput,
  isSearching,
  from,
  to,
  searchInputRef,
  onSearchChange,
  onClearSearch,
  onRefresh,
  onExport,
  onRangeChange,
}) => {
  const activePreset = detectPreset(from, to);
  const today = toLocalDateString(new Date());

  return (
    <div className="divide-y divide-border/70 border-b border-border/70">
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-3 sm:px-5 sm:py-4">
        <h1 className="text-lg sm:text-xl font-semibold text-foreground tracking-tight">
          {t("preparationExits.title")}
        </h1>

        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none no-scrollbar">
          <Link
            to="/orders/preparation"
            className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            <span>{t("preparationExits.inQueueLabel")}</span>
            <span className="font-mono tabular-nums font-semibold text-petrol">
              {inQueue}
            </span>
          </Link>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isFetching}
            aria-label={t("preparationExits.refresh")}
            title={t("preparationExits.refresh")}
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-foreground transition-transform hover:bg-muted active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            <RefreshCw
              className={`size-4 ${isFetching ? "animate-spin" : ""}`}
            />
          </button>

          <button
            type="button"
            onClick={onExport}
            disabled={isExporting}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            <Download className="size-4" />
            <span>
              {isExporting
                ? t("preparationExits.exporting")
                : t("preparationExits.exportExcel")}
            </span>
          </button>
        </div>
      </div>

      <div className="px-3 py-3 sm:px-5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            type="search"
            value={searchInput}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t("preparationExits.searchPlaceholder")}
            aria-label={t("preparationExits.searchPlaceholder")}
            className="h-11 w-full [&::-webkit-search-cancel-button]:hidden rounded-lg border border-border/70 bg-background ps-10 pe-11 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus-visible:border-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/30"
          />
          {searchInput.length > 0 && (
            <button
              type="button"
              onClick={onClearSearch}
              aria-label={t("preparationExits.clearSearch")}
              className="absolute end-1 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-transform hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {!isSearching && (
        <div className="flex flex-col gap-2.5 px-3 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <div
            role="group"
            className="flex items-center gap-1 overflow-x-auto scrollbar-none no-scrollbar rounded-lg border border-border/70 bg-muted/40 p-1"
          >
            {PERIOD_OPTIONS.map((preset) => {
              const active = activePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    const range = getPresetRange(preset);
                    onRangeChange(range.from, range.to);
                  }}
                  className={`inline-flex min-h-10 sm:min-h-8 shrink-0 items-center justify-center rounded-md px-3 text-xs sm:text-sm font-medium transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 ${
                    active
                      ? "bg-petrol text-on-petrol"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {getPeriodLabel(preset, t)}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 items-center gap-2 sm:flex">
            <div className="flex min-w-0 items-center gap-1.5">
              <label
                htmlFor="prep-exits-from"
                className="sr-only shrink-0 text-xs text-muted-foreground sm:not-sr-only"
              >
                {t("preparationExits.dateFrom")}
              </label>
              <DateInput
                id="prep-exits-from"
                value={from}
                max={to || today}
                className="w-full min-w-0 sm:w-36"
                onChange={(e) => {
                  const next = e.target.value;
                  if (next) {
                    onRangeChange(next, to && to < next ? next : to);
                  }
                }}
              />
            </div>

            <div className="flex min-w-0 items-center gap-1.5">
              <label
                htmlFor="prep-exits-to"
                className="sr-only shrink-0 text-xs text-muted-foreground sm:not-sr-only"
              >
                {t("preparationExits.dateTo")}
              </label>
              <DateInput
                id="prep-exits-to"
                value={to}
                min={from || undefined}
                max={today}
                className="w-full min-w-0 sm:w-36"
                onChange={(e) => {
                  const next = e.target.value;
                  if (next) {
                    onRangeChange(from && from > next ? next : from, next);
                  }
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
