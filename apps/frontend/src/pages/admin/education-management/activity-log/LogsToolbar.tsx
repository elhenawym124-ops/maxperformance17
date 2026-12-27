import React, { type Dispatch, type SetStateAction } from "react";
import {
  History,
  Search,
  Download,
  RefreshCw,
  Clock,
  Users,
  GraduationCap,
  Bell,
  X,
  List,
  LayoutGrid,
} from "lucide-react";
import type { EducationLogStats } from "../types";
import type { DatePreset, EntityConfigMap } from "./helpers";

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
  return (
    <>
      <div className="flex items-center justify-end gap-3">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isEn ? "Export CSV" : "تصدير كـ CSV"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              loadStats();
              loadLogs(true);
            }}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border bg-background hover:bg-muted text-foreground transition-colors shadow-xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin text-primary" : ""}`} />
            <span>{isEn ? "Refresh" : "تحديث"}</span>
          </button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3">
        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Total Logs" : "إجمالي السجلات"}</span>
            <History className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-foreground tabular-nums">
            {stats?.totalLogs ?? totalCount}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Today's Activity" : "عمليات اليوم"}</span>
            <Clock className="w-4 h-4 text-success" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-success tabular-nums">
            {stats?.todayLogs ?? 0}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Session Logs" : "سجلات الحصص"}</span>
            <Clock className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
            {stats?.targetTypeCounts?.SESSION ?? 0}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Students & Subscriptions" : "الطلاب والاشتراكات"}</span>
            <Users className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
            {(stats?.targetTypeCounts?.STUDENT ?? 0) + (stats?.targetTypeCounts?.ENROLLMENT ?? 0)}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Teachers & Payroll" : "المدرسين والمرتبات"}</span>
            <GraduationCap className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
            {(stats?.targetTypeCounts?.TEACHER ?? 0) + (stats?.targetTypeCounts?.PAYMENT ?? 0)}
          </div>
        </div>

        <div className="p-3 sm:p-4 rounded-xl bg-card border border-border/80 shadow-xs space-y-1">
          <div className="flex items-center justify-between text-muted-foreground text-xs">
            <span>{isEn ? "Notifications & Funnel" : "الإشعارات والفانل"}</span>
            <Bell className="w-4 h-4 text-primary" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-primary tabular-nums">
            {(stats?.targetTypeCounts?.NOTIFICATION ?? 0) + (stats?.targetTypeCounts?.FUNNEL ?? 0)}
          </div>
        </div>
      </div>

      {/* Entity Chips Filter */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedEntity("ALL");
            setPage(1);
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
            selectedEntity === "ALL"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <span>{isEn ? "All Sections" : "كل الأقسام"}</span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-background/20 font-mono">
            {stats?.totalLogs ?? totalCount}
          </span>
        </button>

        {Object.entries(ENTITY_CONFIG).map(([key, cfg]) => {
          const Icon = cfg.icon;
          const count = stats?.targetTypeCounts?.[key] ?? 0;
          const isSelected = selectedEntity === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSelectedEntity(key);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors shrink-0 border ${
                isSelected
                  ? "bg-primary text-primary-foreground border-primary shadow-xs"
                  : "bg-card border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cfg.label}</span>
              {count > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground font-mono tabular-nums">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-xl bg-card border border-border space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search className={`w-4 h-4 text-muted-foreground absolute ${isEn ? "left-3" : "right-3"} top-1/2 -translate-y-1/2 pointer-events-none`} />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={isEn ? "Search logs (student, subject, teacher, description, actor...)" : "ابحث في السجلات (اسم الطالب، المادة، المدرس، الوصف، المنفذ...)"}
              className={`w-full py-2 rounded-lg text-xs bg-background border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary ${isEn ? "ps-9 pe-3" : "ps-3 pe-9"}`}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className={`absolute ${isEn ? "right-3" : "left-3"} top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Date Presets */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/60 shrink-0">
            {[
              { id: "ALL", label: isEn ? "All Time" : "كل الأوقات" },
              { id: "TODAY", label: isEn ? "Today" : "اليوم" },
              { id: "WEEK", label: isEn ? "7 Days" : "7 أيام" },
              { id: "MONTH", label: isEn ? "30 Days" : "30 يوم" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setDatePreset(p.id as any);
                  setPage(1);
                }}
                className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  datePreset === p.id
                    ? "bg-background text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Severity Filter */}
          <select
            value={selectedSeverity}
            onChange={(e) => {
              setSelectedSeverity(e.target.value);
              setPage(1);
            }}
            className="px-2.5 py-2 rounded-lg text-xs bg-background border border-border text-foreground focus:outline-none focus:ring-1 focus:ring-primary shrink-0"
          >
            <option value="ALL">{isEn ? "All Severity Levels" : "كل مستويات الأهمية"}</option>
            <option value="LOW">{isEn ? "Low" : "عادي"}</option>
            <option value="MEDIUM">{isEn ? "Medium" : "متوسط"}</option>
            <option value="HIGH">{isEn ? "High" : "هام"}</option>
            <option value="CRITICAL">{isEn ? "Critical" : "حرج"}</option>
          </select>

          {/* View Mode Toggle */}
          <div className="flex items-center gap-1 bg-muted/60 p-1 rounded-lg border border-border/60 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("timeline")}
              aria-label={isEn ? "Timeline view" : "عرض زمني"} title={isEn ? "Timeline view" : "عرض زمني"}
              className={`p-1.5 rounded transition-colors ${
                viewMode === "timeline" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label={isEn ? "Table view" : "عرض جدول"} title={isEn ? "Table view" : "عرض جدول"}
              className={`p-1.5 rounded transition-colors ${
                viewMode === "table" ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
