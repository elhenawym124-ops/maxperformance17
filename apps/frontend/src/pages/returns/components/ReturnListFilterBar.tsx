import React from "react";
import { Search, X } from "lucide-react";
import { DateInput } from "../../../components/ui/DateInput";
import type { ReturnReason } from "../../../services/returnService";
import type {
  ReturnListFilterKey,
  ReturnListFilters,
  ReturnReviewTab,
} from "../hooks/useReturnListFilters";

type Option = { value: string; label: string };

export interface ReturnListFilterBarProps {
  t: (key: string) => string;
  reviewTab: ReturnReviewTab;
  onReviewTabChange: (tab: ReturnReviewTab) => void;
  filters: ReturnListFilters;
  setFilter: (key: Exclude<ReturnListFilterKey, "search">, value: string) => void;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  orderStatuses: { code: string; label: string }[];
  partyOptions: Option[];
  reasons: ReturnReason[];
  hasActiveFilters: boolean;
  clearFilters: () => void;
}

const selectClass =
  "h-8 w-full sm:w-auto sm:max-w-48 min-w-0 px-2 text-xs border border-border/70 rounded-lg bg-background text-foreground";

const FilterSelect: React.FC<{
  label: string;
  value: string;
  allLabel: string;
  options: Option[];
  onChange: (value: string) => void;
}> = ({ label, value, allLabel, options, onChange }) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    aria-label={label}
    title={label}
    className={selectClass}
  >
    <option value="">{allLabel}</option>
    {options.map((o) => (
      <option key={o.value} value={o.value}>
        {o.label}
      </option>
    ))}
  </select>
);

export const ReturnListFilterBar: React.FC<ReturnListFilterBarProps> = ({
  t,
  reviewTab,
  onReviewTabChange,
  filters,
  setFilter,
  searchTerm,
  setSearchTerm,
  orderStatuses,
  partyOptions,
  reasons,
  hasActiveFilters,
  clearFilters,
}) => {
  const tabs: { key: ReturnReviewTab; label: string; dot: string }[] = [
    { key: "pending", label: t("returns.k_list_pending"), dot: "bg-warning" },
    { key: "reviewed", label: t("returns.k_list_reviewed"), dot: "bg-success" },
  ];
  const whatsappOptions: Option[] = [
    { value: "SENT", label: t("returns.k_list_whatsapp_sent") },
    { value: "NOT_SENT", label: t("returns.k_list_whatsapp_not_sent") },
    { value: "FAILED", label: t("returns.k_list_whatsapp_failed") },
    { value: "PENDING", label: t("returns.k_list_whatsapp_pending") },
  ];

  return (
    <div className="border-b border-border/70 p-3 sm:p-3.5 bg-muted/20 space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex sm:inline-flex items-center gap-1 p-1 bg-background border border-border/70 rounded-lg">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => onReviewTabChange(tab.key)}
              aria-pressed={reviewTab === tab.key}
              className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition active:scale-[0.97] ${
                reviewTab === tab.key
                  ? "bg-muted text-foreground font-semibold shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className={`size-1.5 rounded-full ${tab.dot}`} />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={t("returns.k_19")}
            aria-label={t("returns.k_19")}
            className="h-8 w-full ps-8 pe-3 text-xs border border-border/70 rounded-lg bg-background text-foreground placeholder:text-muted-foreground"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        {orderStatuses.length > 0 && (
          <FilterSelect
            label={t("returns.k_list_order_status_label")}
            value={filters.orderStatus}
            allLabel={t("returns.k_order_status_all")}
            options={orderStatuses.map((s) => ({ value: s.code, label: s.label }))}
            onChange={(v) => setFilter("orderStatus", v)}
          />
        )}
        <FilterSelect
          label={t("returns.k_list_whatsapp_label")}
          value={filters.whatsappStatus}
          allLabel={t("returns.k_list_whatsapp_all")}
          options={whatsappOptions}
          onChange={(v) => setFilter("whatsappStatus", v)}
        />
        {partyOptions.length > 0 && (
          <FilterSelect
            label={t("returns.k_list_party_label")}
            value={filters.responsibleParty}
            allLabel={t("returns.k_list_party_all")}
            options={partyOptions}
            onChange={(v) => setFilter("responsibleParty", v)}
          />
        )}
        {reasons.length > 0 && (
          <FilterSelect
            label={t("returns.k_list_reason_label")}
            value={filters.reasonId}
            allLabel={t("returns.k_list_reason_all")}
            options={reasons.map((r) => ({ value: r.id, label: r.reason }))}
            onChange={(v) => setFilter("reasonId", v)}
          />
        )}

        {/* DateInput draws its own bordered input: pass sizing only, no border. */}
        <div className="col-span-2 flex items-center gap-1 text-xs text-muted-foreground">
          <DateInput
            value={filters.dateFrom}
            onChange={(e) => setFilter("dateFrom", e.target.value)}
            className="flex-1 sm:flex-none sm:w-36"
          />
          <span>-</span>
          <DateInput
            value={filters.dateTo}
            onChange={(e) => setFilter("dateTo", e.target.value)}
            className="flex-1 sm:flex-none sm:w-36"
          />
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="col-span-2 sm:col-span-1 inline-flex h-8 items-center justify-center gap-1 px-2.5 rounded-lg text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition active:scale-[0.97]"
          >
            <X className="size-3.5" />
            <span>{t("returns.k_list_clear_filters")}</span>
          </button>
        )}
      </div>
    </div>
  );
};
