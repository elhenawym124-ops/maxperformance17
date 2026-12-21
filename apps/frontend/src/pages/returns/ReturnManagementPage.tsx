import React from "react";
import { FileSpreadsheet, Package, RefreshCw } from "lucide-react";
import { useReturnManagementData } from "./hooks/useReturnManagementData";
import { ReturnRequestsTable } from "./components/ReturnRequestsTable";
import { ReturnListFilterBar } from "./components/ReturnListFilterBar";
import ReturnDetailsModal from "./ReturnDetailsModal";

const headerButtonClass =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border/70 bg-background hover:bg-muted text-foreground transition active:scale-[0.97] disabled:opacity-50 disabled:pointer-events-none";

const ReturnManagementPage: React.FC = () => {
  const {
    t,
    requests,
    loading,
    selectedRequest,
    setSelectedRequest,
    selectedRequestTab,
    handleSelectRequest,
    displayConfig,
    responsiblePartyLabel,
    partyOptions,
    reasons,
    orderStatuses,
    filters,
    reviewTab,
    setReviewTab,
    setFilter,
    searchTerm,
    setSearchTerm,
    toggleSort,
    hasActiveFilters,
    clearFilters,
    page,
    setPage,
    totalPages,
    total,
    pendingTotal,
    reviewedTotal,
    fetchData,
    copyTracking,
    exporting,
    exportExcel,
  } = useReturnManagementData();

  const kpis = [
    { key: "pending", label: t("returns.k_list_pending"), value: pendingTotal, dot: "bg-warning" },
    { key: "reviewed", label: t("returns.k_list_reviewed"), value: reviewedTotal, dot: "bg-success" },
    {
      key: "total",
      label: t("returns.k_list_total"),
      value:
        pendingTotal != null && reviewedTotal != null ? pendingTotal + reviewedTotal : null,
      dot: "bg-primary",
    },
  ];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border border-border/70 bg-muted/40 text-foreground">
            <Package className="size-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {t("returns.k_140")}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={fetchData} disabled={loading} className={headerButtonClass}>
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{t("returns.k_list_refresh")}</span>
          </button>
          <button
            type="button"
            onClick={exportExcel}
            disabled={exporting || total === 0}
            aria-busy={exporting}
            className={headerButtonClass}
          >
            <FileSpreadsheet className={`size-3.5 ${exporting ? "animate-pulse" : ""}`} />
            <span>{exporting ? t("returns.k_list_exporting") : t("returns.k_list_export_excel")}</span>
          </button>
        </div>
      </div>

      {/* Single-Surface Telemetry Bar */}
      <div className="grid grid-cols-3 rounded-xl border border-border/70 bg-card overflow-hidden shadow-2xs">
        {kpis.map((kpi, i) => (
          <div
            key={kpi.key}
            className={`p-3 sm:p-4 space-y-1 ${i > 0 ? "border-s border-border/60" : ""}`}
          >
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-1.5 shrink-0 rounded-full ${kpi.dot}`} />
              <span className="truncate">{kpi.label}</span>
            </div>
            <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-foreground">
              {kpi.value ?? "—"}
            </p>
          </div>
        ))}
      </div>

      {/* Main Single Chassis: Filters + Table + Pagination */}
      <div className="rounded-xl border border-border/70 bg-card overflow-hidden shadow-2xs">
        <ReturnListFilterBar
          t={t}
          reviewTab={reviewTab}
          onReviewTabChange={setReviewTab}
          filters={filters}
          setFilter={setFilter}
          searchTerm={searchTerm}
          setSearchTerm={setSearchTerm}
          orderStatuses={orderStatuses}
          partyOptions={partyOptions}
          reasons={reasons}
          hasActiveFilters={hasActiveFilters}
          clearFilters={clearFilters}
        />

        <ReturnRequestsTable
          requests={requests}
          loading={loading}
          displayConfig={displayConfig}
          responsiblePartyLabel={responsiblePartyLabel}
          copyTracking={copyTracking}
          onSelectRequest={handleSelectRequest}
          page={page}
          setPage={setPage}
          totalPages={totalPages}
          total={total}
          t={t}
          sortBy={filters.sortBy}
          sortOrder={filters.sortOrder}
          onSort={toggleSort}
          hasActiveFilters={hasActiveFilters}
          onClearFilters={clearFilters}
        />
      </div>

      {selectedRequest && (
        <ReturnDetailsModal
          request={selectedRequest}
          initialTab={selectedRequestTab}
          onClose={() => setSelectedRequest(null)}
          onUpdate={fetchData}
        />
      )}
    </div>
  );
};

export default ReturnManagementPage;
