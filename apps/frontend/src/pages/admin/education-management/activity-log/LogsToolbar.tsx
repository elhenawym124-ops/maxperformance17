import React, { type Dispatch, type SetStateAction } from "react";
import { Download, RefreshCw, List, LayoutGrid } from "lucide-react";
import type { EducationLogStats } from "../types";
import type { DatePreset, EntityConfigMap } from "./helpers";
import { EducationPageHeader } from "../EducationPageHeader";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../EducationFilterBar";
import { EducationSegments } from "../EducationSegments";

export interface LogsToolbarProps {
  isEn: boolean;
  stats: EducationLogStats | null;
  totalCount: number;
  refreshing: boolean;
  handleExport: () => void;
  loadStats: () => Promise<void>;
  loadLogs: (isManualRefresh?: boolean) => Promise<void>;
  selectedEntity: string;
  setSelectedEntity: Dispatch<SetStateAction<string>>;
  setPage: Dispatch<SetStateAction<number>>;
  ENTITY_CONFIG: EntityConfigMap;
  search: string;
  setSearch: Dispatch<SetStateAction<string>>;
  datePreset: DatePreset;
  setDatePreset: Dispatch<SetStateAction<DatePreset>>;
  selectedSeverity: string;
  setSelectedSeverity: Dispatch<SetStateAction<string>>;
  viewMode: "timeline" | "table";
  setViewMode: Dispatch<SetStateAction<"timeline" | "table">>;
}

export const LogsToolbar: React.FC<LogsToolbarProps> = ({
  isEn,
  stats,
  totalCount,
  refreshing,
  handleExport,
  loadStats,
  loadLogs,
  selectedEntity,
  setSelectedEntity,
  setPage,
  ENTITY_CONFIG,
  search,
  setSearch,
  datePreset,
  setDatePreset,
  selectedSeverity,
  setSelectedSeverity,
  viewMode,
  setViewMode,
}) => {
  const totalLogs = stats?.totalLogs ?? totalCount;

  return (
    <div className="space-y-4">
      <EducationPageHeader
        tab="logs"
        count={totalLogs}
        actions={
          <>
            <button
              type="button"
              onClick={handleExport}
              aria-label={isEn ? "Export CSV" : "تصدير CSV"}
              title={isEn ? "Export CSV" : "تصدير CSV"}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted sm:h-9"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>{isEn ? "CSV" : "تصدير CSV"}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                loadStats();
                loadLogs(true);
              }}
              disabled={refreshing}
              aria-label={isEn ? "Refresh" : "تحديث"}
              title={isEn ? "Refresh" : "تحديث"}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border/70 bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50 sm:h-9 sm:w-9"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin text-primary" : ""}`} aria-hidden="true" />
            </button>
          </>
        }
      />

      <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <EducationFilterBar
          search={{
            value: search,
            onChange: (value) => {
              setSearch(value);
              setPage(1);
            },
            placeholder: isEn
              ? "Search student, teacher, subject or actor"
              : "بحث بالطالب أو المدرس أو المادة أو المنفذ",
          }}
          activeCount={selectedSeverity !== "ALL" ? 1 : 0}
          onReset={() => {
            setSelectedSeverity("ALL");
            setPage(1);
          }}
          trailing={
            <div
              role="group"
              aria-label={isEn ? "View mode" : "طريقة العرض"}
              className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border/70 bg-muted/40 p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode("timeline")}
                aria-pressed={viewMode === "timeline"}
                aria-label={isEn ? "Timeline view" : "عرض زمني"}
                title={isEn ? "Timeline view" : "عرض زمني"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                  viewMode === "timeline"
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <LayoutGrid className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-pressed={viewMode === "table"}
                aria-label={isEn ? "Table view" : "عرض جدول"}
                title={isEn ? "Table view" : "عرض جدول"}
                className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors ${
                  viewMode === "table"
                    ? "bg-background text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <List className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          }
        >
          <select
            aria-label={isEn ? "Severity" : "الأهمية"}
            value={selectedSeverity}
            onChange={(e) => {
              setSelectedSeverity(e.target.value);
              setPage(1);
            }}
            className={EDUCATION_FILTER_FIELD}
          >
            <option value="ALL">{isEn ? "All levels" : "كل المستويات"}</option>
            <option value="LOW">{isEn ? "Low" : "عادي"}</option>
            <option value="MEDIUM">{isEn ? "Medium" : "متوسط"}</option>
            <option value="HIGH">{isEn ? "High" : "هام"}</option>
            <option value="CRITICAL">{isEn ? "Critical" : "حرج"}</option>
          </select>
        </EducationFilterBar>

        <div className="border-t border-border/70 px-2.5 py-2 sm:px-3">
          <EducationSegments<DatePreset>
            label={isEn ? "Period" : "الفترة"}
            value={datePreset}
            onChange={(next) => {
              setDatePreset(next);
              setPage(1);
            }}
            options={[
              { value: "ALL", label: isEn ? "All" : "الكل" },
              { value: "TODAY", label: isEn ? "Today" : "اليوم" },
              { value: "WEEK", label: isEn ? "7 days" : "7 أيام" },
              { value: "MONTH", label: isEn ? "30 days" : "30 يوم" },
            ]}
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto border-t border-border/70 px-2.5 py-2 [scrollbar-width:none] sm:px-3 [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            aria-pressed={selectedEntity === "ALL"}
            onClick={() => {
              setSelectedEntity("ALL");
              setPage(1);
            }}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              selectedEntity === "ALL"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/70 bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            <span>{isEn ? "All" : "الكل"}</span>
            <span className="font-mono text-[10px] tabular-nums">{totalLogs}</span>
          </button>

          {Object.entries(ENTITY_CONFIG).map(([key, cfg]) => {
            const Icon = cfg.icon;
            const count = stats?.targetTypeCounts?.[key] ?? 0;
            const isSelected = selectedEntity === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  setSelectedEntity(key);
                  setPage(1);
                }}
                className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  isSelected
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/70 bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{cfg.label}</span>
                {count > 0 ? (
                  <span className="font-mono text-[10px] tabular-nums">{count}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
