import { useEffect, useState } from "react";
import { BarChart3, Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import type { BranchOption, QueueBucket, QueueCounts, QueueFilters } from "./types";
import { bucketLabel } from "./format";

const BUCKET_ORDER: QueueBucket[] = [
  "ALL",
  "NEW",
  "CALLBACK_DUE",
  "NO_ANSWER",
  "SLA_BREACHED",
  "CONFIRMED",
];

interface QueueToolbarProps {
  isEn: boolean;
  bucket: QueueBucket;
  counts: QueueCounts | null;
  filters: QueueFilters;
  branches: BranchOption[];
  isSupervisor: boolean;
  reportOpen: boolean;
  onFiltersChange: (patch: Partial<QueueFilters>, options?: { replace?: boolean }) => void;
  onToggleReport: () => void;
}

export function QueueToolbar({
  isEn,
  bucket,
  counts,
  filters,
  branches,
  isSupervisor,
  reportOpen,
  onFiltersChange,
  onToggleReport,
}: QueueToolbarProps) {
  const [searchText, setSearchText] = useState(filters.q);

  useEffect(() => {
    setSearchText(filters.q);
  }, [filters.q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchText.trim() !== filters.q.trim()) {
        onFiltersChange({ q: searchText, page: 1 }, { replace: true });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText, filters.q, onFiltersChange]);

  return (
    <div className="flex flex-col gap-2 border-b border-border/70 px-3 py-2">
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none" role="tablist">
        {BUCKET_ORDER.map((key) => {
          const count = counts ? counts[key] : 0;
          if (key === "SLA_BREACHED" && count === 0 && bucket !== "SLA_BREACHED") return null;
          const active = bucket === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFiltersChange({ bucket: key, page: 1 })}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border/70 bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span>{bucketLabel(key, isEn)}</span>
              <span className={`font-mono tabular-nums ${active ? "" : "text-foreground"}`}>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search
            className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder={isEn ? "Search name or phone" : "بحث بالاسم أو الهاتف"}
            aria-label={isEn ? "Search leads" : "بحث في اللحجوزات"}
            className="h-8 w-full rounded-lg border border-border/70 bg-card pe-2.5 ps-8 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>

        <Select
          value={filters.branchId || "all"}
          onValueChange={(value: string | null) =>
            onFiltersChange({ branchId: value && value !== "all" ? value : "", page: 1 })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label={isEn ? "Branch" : "الفرع"}
            className="h-8 w-auto min-w-0 flex-1 rounded-lg border-border/70 bg-card text-xs sm:w-40 sm:flex-none"
          >
            <SelectValue placeholder={isEn ? "All branches" : "كل الفروع"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{isEn ? "All branches" : "كل الفروع"}</SelectItem>
            {branches.map((branch) => (
              <SelectItem key={branch.id} value={branch.id}>
                {branch.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={filters.locationType || "all"}
          onValueChange={(value: string | null) =>
            onFiltersChange({
              locationType: value === "ONLINE" || value === "OFFLINE" ? value : "",
              page: 1,
            })
          }
        >
          <SelectTrigger
            size="sm"
            aria-label={isEn ? "Attendance type" : "نوع الحضور"}
            className="h-8 w-auto min-w-0 flex-1 rounded-lg border-border/70 bg-card text-xs sm:w-40 sm:flex-none"
          >
            <SelectValue placeholder={isEn ? "Online / Offline" : "أونلاين / أوفلاين"} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{isEn ? "Online / Offline" : "أونلاين / أوفلاين"}</SelectItem>
            <SelectItem value="ONLINE">{isEn ? "Online" : "أونلاين"}</SelectItem>
            <SelectItem value="OFFLINE">{isEn ? "Offline" : "أوفلاين"}</SelectItem>
          </SelectContent>
        </Select>

        {isSupervisor ? (
          <button
            type="button"
            onClick={onToggleReport}
            aria-pressed={reportOpen}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:ms-auto ${
              reportOpen
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border/70 bg-card text-foreground hover:bg-muted"
            }`}
          >
            <BarChart3 className="size-3.5" aria-hidden="true" />
            <span>{isEn ? "Team report" : "تقرير الفريق"}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
