import React from "react";
import { Search, X, Plus, RefreshCw } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SkillVertical, VERTICAL_CONFIG } from "./types";

interface SkillFilterBarProps {
  totalCount: number;
  equippedCount: number;
  uninstalledCount: number;
  query: string;
  onQueryChange: (q: string) => void;
  selectedVertical: SkillVertical;
  onSelectVertical: (v: SkillVertical) => void;
  installFilter: "all" | "installed" | "uninstalled";
  onInstallFilterChange: (f: "all" | "installed" | "uninstalled") => void;
  verticalCounts: Record<SkillVertical, number>;
  onNewSkill: () => void;
  onRefresh: () => void;
  loading: boolean;
}

const verticals: SkillVertical[] = [
  "all",
  "sales",
  "support",
  "medical",
  "hotels",
  "education",
  "marketing",
  "inventory",
  "management",
];

const FILTERS: { key: "all" | "installed" | "uninstalled"; label: string }[] = [
  { key: "all", label: "الكل" },
  { key: "installed", label: "المفعّلة" },
  { key: "uninstalled", label: "غير المفعّلة" },
];

export const SkillFilterBar: React.FC<SkillFilterBarProps> = ({
  totalCount,
  equippedCount,
  uninstalledCount,
  query,
  onQueryChange,
  selectedVertical,
  onSelectVertical,
  installFilter,
  onInstallFilterChange,
  verticalCounts,
  onNewSkill,
  onRefresh,
  loading,
}) => {
  const filterCounts: Record<"all" | "installed" | "uninstalled", number> = {
    all: totalCount,
    installed: equippedCount,
    uninstalled: uninstalledCount,
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Title + search/actions */}
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
          مهارات الوكلاء
        </h2>
        <span className="text-[11px] text-muted-foreground">
          <span className="font-mono tabular-nums">{totalCount}</span> مهارة
        </span>

        <div className="ms-auto flex items-center gap-2">
          <div className="relative hidden w-52 sm:block lg:w-72">
            <Search className="absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="بحث في المهارات..."
              aria-label="بحث في المهارات"
              className="h-9 border-border/70 bg-background pe-8 ps-8 text-xs focus-visible:ring-1"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange("")}
                aria-label="مسح البحث"
                className="absolute start-2 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <Button
            variant="outline"
            size="icon-sm"
            onClick={onRefresh}
            disabled={loading}
            aria-label="تحديث القائمة"
            title="تحديث القائمة"
            className="size-9 cursor-pointer rounded-lg border-border/70 text-muted-foreground hover:text-foreground"
          >
            <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
          </Button>

          <Button
            onClick={onNewSkill}
            size="sm"
            className="h-9 cursor-pointer gap-1 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 active:scale-[0.98]"
          >
            <Plus className="size-3.5" />
            <span>مهارة جديدة</span>
          </Button>
        </div>
      </div>

      {/* Mobile search */}
      <div className="relative sm:hidden">
        <Search className="absolute end-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="بحث في المهارات..."
          aria-label="بحث في المهارات"
          className="h-9 border-border/70 bg-background pe-9 ps-9 text-[16px] focus-visible:ring-1 sm:text-xs"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="مسح البحث"
            className="absolute start-2 top-1/2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      {/* State filter */}
      <div className="flex w-fit items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => onInstallFilterChange(f.key)}
            aria-pressed={installFilter === f.key}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition-colors active:scale-[0.98]",
              installFilter === f.key
                ? "bg-card font-semibold text-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <span>{f.label}</span>
            <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
              {filterCounts[f.key]}
            </span>
          </button>
        ))}
      </div>

      {/* Categories */}
      <div className="scrollbar-none flex items-center gap-3 overflow-x-auto border-b border-border/60 text-xs">
        {verticals.map((v) => {
          const cfg = VERTICAL_CONFIG[v];
          const isSelected = selectedVertical === v;
          const count = verticalCounts[v] || 0;

          return (
            <button
              key={v}
              type="button"
              onClick={() => onSelectVertical(v)}
              aria-pressed={isSelected}
              className={cn(
                "relative inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap pb-2 pt-0.5 transition-colors",
                isSelected
                  ? "border-b-2 border-primary font-semibold text-foreground"
                  : "border-b-2 border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              <span>{cfg.labelAr}</span>
              <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
