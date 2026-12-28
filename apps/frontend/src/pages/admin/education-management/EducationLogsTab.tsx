import React from "react";
import { RefreshCw, AlertTriangle } from "lucide-react";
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
    <div className="space-y-4" dir={isEn ? "ltr" : "rtl"}>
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

      {error ? (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/20 bg-destructive/10 p-3.5 text-xs text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-3 rounded-xl border border-border/70 bg-card p-10 text-center text-xs text-muted-foreground">
          <RefreshCw className="mx-auto h-6 w-6 animate-spin text-primary" aria-hidden="true" />
          <p>{isEn ? "Loading logs..." : "جارٍ تحميل سجل النشاط..."}</p>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-xl border border-border/70 bg-card px-4 py-10 text-center text-xs text-muted-foreground">
          {isEn ? "No matching logs" : "لا توجد سجلات مطابقة"}
        </div>
      ) : viewMode === "timeline" ? (
        <LogsTimeline
          logs={logs}
          isEn={isEn}
          SEVERITY_CONFIG={SEVERITY_CONFIG}
          ENTITY_CONFIG={ENTITY_CONFIG}
          setSelectedLog={setSelectedLog}
        />
      ) : (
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
