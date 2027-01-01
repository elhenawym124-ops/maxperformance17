import { useEffect, useState } from "react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { EducationFilterBar } from "../../education-management/EducationFilterBar";
import type { BranchOption, QueueBucket, QueueCounts, QueueFilters } from "./types";
import { bucketLabel } from "./format";

const BUCKET_ORDER: QueueBucket[] = [
  "ALL",
  "CALLBACK_DUE",
  "SLA_BREACHED",
  "NEW",
  "NO_ANSWER",
  "CONFIRMED",
];

/** Calls somebody is already waiting for. */
const LATE_BUCKETS: QueueBucket[] = ["CALLBACK_DUE", "SLA_BREACHED"];

const FILTER_TRIGGER = "h-10 w-full min-w-0 rounded-lg border-border/70 bg-background text-xs lg:h-8 lg:w-36";

interface QueueToolbarProps {
  isEn: boolean;
  counts: QueueCounts | null;
  filters: QueueFilters;
  branches: BranchOption[];
  onFiltersChange: (patch: Partial<QueueFilters>, options?: { replace?: boolean }) => void;
}

export function QueueToolbar({ isEn, counts, filters, branches, onFiltersChange }: QueueToolbarProps) {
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
    <div className="flex flex-col border-b border-border/70 @5xl:flex-row @5xl:items-center">
      <div
        className="flex items-center gap-1.5 overflow-x-auto px-3 pt-2 scrollbar-none @5xl:shrink-0 @5xl:py-2 @5xl:pe-0"
        role="tablist"
        aria-label={isEn ? "Lead status" : "حالة الحجز"}
      >
        {BUCKET_ORDER.map((key) => {
          const count = counts ? counts[key] : 0;
          const active = filters.bucket === key;
          const late = LATE_BUCKETS.includes(key);
          if (late && count === 0 && !active) return null;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onFiltersChange({ bucket: key, page: 1 })}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                active
                  ? "bg-primary text-primary-foreground"
                  : late
                    ? "bg-destructive/10 text-destructive hover:bg-destructive/20"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <span>{bucketLabel(key, isEn)}</span>
              <span className="font-mono tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="min-w-0 flex-1">
        <EducationFilterBar
          search={{
            value: searchText,
            onChange: setSearchText,
            placeholder: isEn ? "Search name or phone" : "بحث بالاسم أو الهاتف",
          }}
          activeCount={[filters.branchId, filters.locationType].filter(Boolean).length}
          onReset={() => onFiltersChange({ branchId: "", locationType: "", page: 1 })}
        >
          <Select
            value={filters.branchId || "all"}
            onValueChange={(value: string | null) =>
              onFiltersChange({ branchId: value && value !== "all" ? value : "", page: 1 })
            }
          >
            <SelectTrigger size="sm" aria-label={isEn ? "Branch" : "الفرع"} className={FILTER_TRIGGER}>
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
            <SelectTrigger size="sm" aria-label={isEn ? "Attendance type" : "نوع الحضور"} className={FILTER_TRIGGER}>
              <SelectValue placeholder={isEn ? "Online / Offline" : "أونلاين / أوفلاين"} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{isEn ? "Online / Offline" : "أونلاين / أوفلاين"}</SelectItem>
              <SelectItem value="ONLINE">{isEn ? "Online" : "أونلاين"}</SelectItem>
              <SelectItem value="OFFLINE">{isEn ? "Offline" : "أوفلاين"}</SelectItem>
            </SelectContent>
          </Select>
        </EducationFilterBar>
      </div>
    </div>
  );
}
