import React from "react";
import { History, RefreshCw, AlertTriangle } from "lucide-react";
import { useEducationLogs } from "./activity-log/useEducationLogs";
import { LogsToolbar } from "./activity-log/LogsToolbar";
import { LogsTimeline } from "./activity-log/LogsTimeline";
import { LogsTable } from "./activity-log/LogsTable";
import { LogsPagination } from "./activity-log/LogsPagination";
import { LogDetailModal } from "./activity-log/LogDetailModal";

export const EducationLogsTab: React.FC = () => {
  const {
    isEn,
    SEVERITY_CONFIG,
    ENTITY_CONFIG,
    logs,
    stats,
    loading,
    refreshing,
    error,
    page,
    setPage,
    limit,
    setLimit,
    totalPages,
    totalCount,
    search,
    setSearch,
    selectedEntity,
    setSelectedEntity,
    selectedSeverity,
    setSelectedSeverity,
    datePreset,
    setDatePreset,
    viewMode,
    setViewMode,
    selectedLog,
    setSelectedLog,
    copiedKey,
    handleCopy,
    handleExport,
    loadStats,
    loadLogs,
  } = useEducationLogs();

  return (
    <div className="space-y-4 sm:space-y-6" dir={isEn ? "ltr" : "rtl"}>
      <LogsToolbar
        isEn={isEn}
        stats={stats}
        totalCount={totalCount}
        refreshing={refreshing}
        handleExport={handleExport}
        loadStats={loadStats}
        loadLogs={loadLogs}
        selectedEntity={selectedEntity}
        setSelectedEntity={setSelectedEntity}
        setPage={setPage}
        ENTITY_CONFIG={ENTITY_CONFIG}
        search={search}
        setSearch={setSearch}
        datePreset={datePreset}
        setDatePreset={setDatePreset}
        selectedSeverity={selectedSeverity}
        setSelectedSeverity={setSelectedSeverity}
        viewMode={viewMode}
        setViewMode={setViewMode}
      />

      {/* Error Alert */}
      {error && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Content Feed / Table */}
      {loading ? (
        <div className="p-12 text-center text-muted-foreground text-xs space-y-3 bg-card rounded-xl border border-border">
          <RefreshCw className="w-6 h-6 mx-auto animate-spin text-primary" />
          <p>{isEn ? "Loading education system logs..." : "جارٍ تحميل سجلات النظام التعليمي..."}</p>
        </div>
      ) : logs.length === 0 ? (
        <div className="p-12 text-center text-muted-foreground text-xs space-y-2 bg-card rounded-xl border border-border">
          <History className="w-8 h-8 mx-auto text-muted-foreground/60" />
          <p className="font-semibold text-foreground">{isEn ? "No logs match the selected filters" : "لا توجد سجلات تطابق الفلاتر المحددة"}</p>
          <p className="text-[11px]">{isEn ? "Any new operation or activity in the education system will appear here automatically" : "أي عملية أو نشاط جديد في النظام التعليمي سيظهر هنا تلقائياً"}</p>
        </div>
      ) : viewMode === "timeline" ? (
        /* Timeline View */
        <LogsTimeline
          logs={logs}
          isEn={isEn}
          SEVERITY_CONFIG={SEVERITY_CONFIG}
          ENTITY_CONFIG={ENTITY_CONFIG}
          setSelectedLog={setSelectedLog}
        />
      ) : (
        /* Table View */
        <LogsTable
          logs={logs}
          isEn={isEn}
          SEVERITY_CONFIG={SEVERITY_CONFIG}
          ENTITY_CONFIG={ENTITY_CONFIG}
          setSelectedLog={setSelectedLog}
        />
      )}

      <LogsPagination
        isEn={isEn}
        page={page}
        setPage={setPage}
        limit={limit}
        setLimit={setLimit}
        totalPages={totalPages}
        totalCount={totalCount}
      />

      {/* Inspect Log Details Modal / Drawer */}
      <LogDetailModal
        selectedLog={selectedLog}
        setSelectedLog={setSelectedLog}
        isEn={isEn}
        SEVERITY_CONFIG={SEVERITY_CONFIG}
        copiedKey={copiedKey}
        handleCopy={handleCopy}
      />
    </div>
  );
};
