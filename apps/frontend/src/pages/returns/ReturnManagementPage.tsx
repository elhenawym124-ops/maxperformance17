import React from "react";
import { Package, RefreshCw } from "lucide-react";
import { useReturnManagementData } from "./hooks/useReturnManagementData";
import { ReturnRequestsTable } from "./components/ReturnRequestsTable";
import ReturnDetailsModal from "./ReturnDetailsModal";
import { DateInput } from '../../components/ui/DateInput';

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
    orderStatusFilter,
    setOrderStatusFilter,
    whatsappStatusFilter,
    setWhatsappStatusFilter,
    searchTerm,
    setSearchTerm,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    orderStatuses,
    page,
    setPage,
    totalPages,
    total,
    pendingTotal,
    reviewedTotal,
    reviewTab,
    handleReviewTabChange,
    fetchData,
    copyTracking,
  } = useReturnManagementData();

  return (
    <div className="space-y-4" dir="rtl">
      {/* Unified Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border border-border/80 bg-muted/40 text-foreground">
            <Package className="size-5" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">
            {t("returns.k_140")}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-border/80 bg-background/80 hover:bg-muted text-foreground transition active:scale-[0.98]"
            title={t("returns.k_20")}
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>تحديث البيانات</span>
          </button>
        </div>
      </div>

      {/* Single-Surface Telemetry Bar */}
      <div className="grid grid-cols-3 rounded-xl border border-border/70 bg-card overflow-hidden shadow-2xs">
        {[
          { label: "بانتظار المراجعة", value: pendingTotal, dot: "bg-warning" },
          { label: "تمت المراجعة", value: reviewedTotal, dot: "bg-success" },
          {
            label: "إجمالي المرتجعات",
            value:
              pendingTotal != null && reviewedTotal != null
                ? pendingTotal + reviewedTotal
                : null,
            dot: "bg-primary",
          },
        ].map((kpi, i) => (
          <div
            key={kpi.label}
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

      {/* Main Single Chassis: Integrated Ribbon + Table + Pagination */}
      <div className="rounded-xl border border-border/80 dark:border-border/60 bg-card/40 backdrop-blur-xs overflow-hidden shadow-2xs">
        {/* Integrated Ribbon */}
        <div className="border-b border-border/70 p-3 sm:p-3.5 bg-muted/20 space-y-2.5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
            {/* Review Segmented Control */}
            <div className="inline-flex items-center gap-1 p-1 bg-background/80 border border-border/80 rounded-lg">
              <button
                type="button"
                onClick={() => handleReviewTabChange("pending")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition active:scale-[0.98] ${
                  reviewTab === "pending"
                    ? "bg-muted text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="size-1.5 rounded-full bg-warning" />
                <span>بانتظار المراجعة</span>
              </button>
              <button
                type="button"
                onClick={() => handleReviewTabChange("reviewed")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition active:scale-[0.98] ${
                  reviewTab === "reviewed"
                    ? "bg-muted text-foreground font-semibold shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <span className="size-1.5 rounded-full bg-success" />
                <span>تمت المراجعة</span>
              </button>
            </div>

            {/* Filters Row */}
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              {orderStatuses.length > 0 && (
                <select
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value)}
                  className="h-9 min-w-0 flex-1 sm:h-8 sm:flex-none px-2 text-xs border border-border/80 rounded-lg bg-background/80 text-foreground"
                >
                  <option value="">{t("returns.k_13")}</option>
                  {orderStatuses.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={whatsappStatusFilter}
                onChange={(e) => setWhatsappStatusFilter(e.target.value)}
                aria-label="حالة إشعار الواتساب"
                className="h-9 min-w-0 flex-1 sm:h-8 sm:flex-none px-2 text-xs border border-border/80 rounded-lg bg-background/80 text-foreground"
              >
                <option value="">كل حالات الواتساب</option>
                <option value="SENT">تم إرسال واتساب</option>
                <option value="NOT_SENT">لم يُرسل واتساب</option>
                <option value="FAILED">فشل إرسال واتساب</option>
                <option value="PENDING">قيد الإرسال</option>
              </select>

              {/* DateInput draws its own bordered input: pass sizing only, no border. */}
              <div className="flex items-center gap-1 text-xs text-muted-foreground w-full sm:w-auto">
                <DateInput
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="flex-1 sm:flex-none sm:w-40"
                />
                <span>-</span>
                <DateInput
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="flex-1 sm:flex-none sm:w-40"
                />
              </div>

              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t("returns.k_19")}
                className="h-9 sm:h-8 px-3 text-xs border border-border/80 rounded-lg bg-background/80 text-foreground placeholder-muted-foreground w-full sm:w-auto sm:max-w-xs sm:flex-1"
              />
            </div>
          </div>
        </div>

        {/* Data Table */}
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
        />
      </div>

      {/* Modal Integration */}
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
