import React, { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Package, X } from "lucide-react";
import type {
  ReturnListSortBy,
  ReturnListSortOrder,
  ReturnRequest,
  ReviewDisplayConfig,
} from "../../../services/returnService";
import { ReturnRequestsTableRow } from "./ReturnRequestsTableRow";
import { ReturnRequestsPagination } from "./ReturnRequestsPagination";
import { ReturnRequestsMobileList } from "./ReturnRequestsMobileList";
import {
  ReturnRequestsCardSkeleton,
  ReturnRequestsTableSkeleton,
} from "./ReturnRequestsSkeleton";

export type ReturnDetailsTabKey = "details" | "contact" | "activity" | "whatsapp";

const SM_DOWN = "(max-width: 639px)";

/** True below Tailwind's `sm` breakpoint; renders one view instead of both. */
const useIsBelowSm = () => {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && Boolean(window.matchMedia?.(SM_DOWN).matches),
  );
  useEffect(() => {
    const mq = window.matchMedia?.(SM_DOWN);
    if (!mq) return;
    const onChange = () => setMatches(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return matches;
};

export interface ReturnRequestsTableProps {
  requests: ReturnRequest[];
  loading: boolean;
  displayConfig: ReviewDisplayConfig | null;
  responsiblePartyLabel: (role?: string | null) => string;
  copyTracking: (value: string) => Promise<void>;
  onSelectRequest: (request: ReturnRequest, tab?: ReturnDetailsTabKey) => void;
  page: number;
  setPage: React.Dispatch<React.SetStateAction<number>>;
  totalPages: number;
  total: number;
  t: (key: string, options?: Record<string, unknown>) => string;
  sortBy?: ReturnListSortBy;
  sortOrder?: ReturnListSortOrder;
  onSort?: (field: ReturnListSortBy) => void;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
}

type Column = {
  key: keyof ReviewDisplayConfig;
  label: string;
  sortField?: ReturnListSortBy;
  className?: string;
};

export const ReturnRequestsTable: React.FC<ReturnRequestsTableProps> = ({
  requests,
  loading,
  displayConfig,
  responsiblePartyLabel,
  copyTracking,
  onSelectRequest,
  page,
  setPage,
  totalPages,
  total,
  t,
  sortBy,
  sortOrder,
  onSort,
  hasActiveFilters,
  onClearFilters,
}) => {
  const isMobile = useIsBelowSm();

  const columns: Column[] = (
    [
      { key: "showOrderColumn", label: t("returns.k_143") },
      { key: "showCustomerColumn", label: t("returns.k_49") },
      { key: "showReasonColumn", label: t("returns.k_57") },
      { key: "showResponsiblePartyColumn", label: t("returns.k_59") },
      { key: "showTrackingColumn", label: t("returns.k_221") },
      { key: "showFinancialColumn", label: t("returns.k_227"), sortField: "settlementAmount" },
      { key: "showWhatsappColumn", label: t("returns.k_list_whatsapp_column") },
      { key: "showDateColumn", label: t("returns.k_65"), sortField: "createdAt" },
      { key: "showActionsColumn", label: t("returns.k_67"), className: "text-center" },
    ] as Column[]
  ).filter((col) => displayConfig?.[col.key] !== false);

  const emptyState = (
    <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
      <Package size={32} className="opacity-40" />
      <span className="text-xs">{t("returns.k_145")}</span>
      {hasActiveFilters && onClearFilters && (
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border border-border/70 bg-background hover:bg-muted text-foreground transition active:scale-[0.97]"
        >
          <X className="size-3.5" />
          <span>{t("returns.k_list_clear_filters")}</span>
        </button>
      )}
    </div>
  );

  const renderHeader = (col: Column) => {
    if (!col.sortField || !onSort) {
      return (
        <th key={col.key} className={`px-4 py-2.5 ${col.className ?? "text-start"}`}>
          {col.label}
        </th>
      );
    }
    const active = sortBy === col.sortField;
    const Icon = !active ? ChevronsUpDown : sortOrder === "asc" ? ArrowUp : ArrowDown;
    return (
      <th
        key={col.key}
        className="px-4 py-2.5 text-start"
        aria-sort={active ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          onClick={() => onSort(col.sortField!)}
          className={`inline-flex items-center gap-1 rounded hover:text-foreground transition-colors active:scale-[0.97] ${
            active ? "text-foreground" : ""
          }`}
        >
          <span>{col.label}</span>
          <Icon className={`size-3 ${active ? "" : "opacity-50"}`} />
        </button>
      </th>
    );
  };

  return (
    <>
      {isMobile ? (
        loading ? (
          <ReturnRequestsCardSkeleton />
        ) : requests.length === 0 ? (
          emptyState
        ) : (
          <ReturnRequestsMobileList
            requests={requests}
            displayConfig={displayConfig}
            responsiblePartyLabel={responsiblePartyLabel}
            onSelectRequest={onSelectRequest}
            t={t}
          />
        )
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-border/60 text-start">
            <thead className="bg-muted/30 text-xs font-semibold text-muted-foreground">
              <tr>{columns.map(renderHeader)}</tr>
            </thead>
            <tbody className="divide-y divide-border/60 text-xs" aria-busy={loading}>
              {loading ? (
                <ReturnRequestsTableSkeleton columns={columns.length} />
              ) : requests.length === 0 ? (
                <tr>
                  <td colSpan={columns.length || 1}>{emptyState}</td>
                </tr>
              ) : (
                requests.map((request) => (
                  <ReturnRequestsTableRow
                    key={request.id}
                    request={request}
                    displayConfig={displayConfig}
                    responsiblePartyLabel={responsiblePartyLabel}
                    copyTracking={copyTracking}
                    onSelectRequest={onSelectRequest}
                    t={t}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Unified Pagination Bar */}
      <ReturnRequestsPagination
        page={page}
        setPage={setPage}
        totalPages={totalPages}
        total={total}
        t={t}
      />
    </>
  );
};

export default ReturnRequestsTable;
