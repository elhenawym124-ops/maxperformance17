import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AdjustmentsHorizontalIcon,
  MagnifyingGlassIcon,
  ShoppingBagIcon,
  UsersIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  CUSTOMER_PRIORITY_OPTIONS,
  CUSTOMER_RATING_OPTIONS,
  CUSTOMER_SOURCE_OPTIONS,
  CUSTOMER_STAGE_OPTIONS,
} from "./customerListFilterOptions";

export interface CustomerAdvancedFilters {
  source: string;
  stage: string;
  priority: string;
  assigneeId: string;
  rating: string;
  dateFrom: string;
  dateTo: string;
}

export const EMPTY_ADVANCED_FILTERS: CustomerAdvancedFilters = {
  source: "",
  stage: "",
  priority: "",
  assigneeId: "",
  rating: "",
  dateFrom: "",
  dateTo: "",
};

export const countActiveAdvancedFilters = (
  filters: CustomerAdvancedFilters,
): number =>
  Object.values(filters).filter((value) => value !== "" && value !== undefined)
    .length;

interface CustomerListFilterBarProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  showOnlyWithOrders: boolean;
  onToggleWithOrders: () => void;
  autoDiscountFilter: "" | "AVAILABLE" | "PRE_ACTIVATION";
  onAutoDiscountChange: (value: "" | "AVAILABLE" | "PRE_ACTIVATION") => void;
  availableTags: { name: string; count: number }[];
  selectedTag: string;
  onTagFilterChange: (tagName: string) => void;
  advanced: CustomerAdvancedFilters;
  onAdvancedChange: (patch: Partial<CustomerAdvancedFilters>) => void;
  assignees: { id: string; label: string }[];
  activeFilterCount: number;
  onClearFilters: () => void;
}

const selectClassName =
  "min-w-0 basis-[calc(50%-0.25rem)] sm:basis-auto px-3 py-2 rounded-lg border border-border dark:border-border text-xs sm:text-sm bg-white dark:bg-muted text-foreground dark:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-border dark:focus:ring-border";

const FilterSelect: React.FC<{
  value: string;
  onChange: (value: string) => void;
  allLabel: string;
  options: { value: string; label: string }[];
  title?: string;
}> = ({ value, onChange, allLabel, options, title }) => (
  <select
    value={value}
    onChange={(e) => onChange(e.target.value)}
    title={title}
    aria-label={title || allLabel}
    className={selectClassName}
  >
    <option value="">{allLabel}</option>
    {options.map((option) => (
      <option key={option.value} value={option.value}>
        {option.label}
      </option>
    ))}
  </select>
);

export const CustomerListFilterBar: React.FC<CustomerListFilterBarProps> = ({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  showOnlyWithOrders,
  onToggleWithOrders,
  autoDiscountFilter,
  onAutoDiscountChange,
  availableTags,
  selectedTag,
  onTagFilterChange,
  advanced,
  onAdvancedChange,
  assignees,
  activeFilterCount,
  onClearFilters,
}) => {
  const { t } = useTranslation();
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  return (
    <div className="bg-white dark:bg-muted p-3 sm:p-3.5 rounded-xl border border-border dark:border-border shadow-2xs">
      <div className="flex flex-col sm:flex-row gap-2.5">
        {/* Search */}
        <form onSubmit={onSearchSubmit} className="flex-1">
          <div className="relative">
            <MagnifyingGlassIcon className="absolute start-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground dark:text-muted-foreground" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={t("customers.searchPlaceholder")}
              className="block w-full ps-9 pe-3 py-2 text-xs sm:text-sm border border-border dark:border-border rounded-lg bg-muted dark:bg-muted text-foreground dark:text-muted-foreground placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-border dark:focus:ring-border focus:border-border dark:focus:border-border transition-all shadow-2xs"
            />
          </div>
        </form>

        <div className="flex gap-2">
        {/* Toggle: with orders only */}
        <button
          type="button"
          onClick={onToggleWithOrders}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-all duration-150 active:scale-[0.97] shrink-0 shadow-2xs ${
            showOnlyWithOrders
              ? "border-border dark:border-border text-foreground dark:text-muted-foreground bg-muted dark:bg-muted font-semibold"
              : "border-border dark:border-border text-foreground dark:text-muted-foreground bg-white dark:bg-muted hover:bg-muted dark:hover:bg-muted"
          }`}
        >
          {showOnlyWithOrders ? (
            <ShoppingBagIcon className="h-3.5 w-3.5" />
          ) : (
            <UsersIcon className="h-3.5 w-3.5" />
          )}
          <span>
            {showOnlyWithOrders
              ? t("customers.withOrdersOnly")
              : t("customers.showAllCustomers")}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowMobileFilters((open) => !open)}
          aria-expanded={showMobileFilters}
          className="ms-auto inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-foreground shadow-2xs transition-all duration-150 active:scale-[0.97] sm:hidden"
        >
          <AdjustmentsHorizontalIcon className="h-4 w-4" />
          <span>فلاتر</span>
          {activeFilterCount > 0 && (
            <span className="font-mono tabular-nums">({activeFilterCount})</span>
          )}
        </button>
        </div>
      </div>

      {/* Advanced filters */}
      <div
        className={`mt-2.5 pt-2.5 border-t border-border/70 flex-wrap items-center gap-2 sm:flex ${
          showMobileFilters ? "flex" : "hidden"
        }`}
      >
        {/* مصدر العميل */}
        <FilterSelect
          value={advanced.source}
          onChange={(value) => onAdvancedChange({ source: value })}
          allLabel="كل المصادر"
          options={CUSTOMER_SOURCE_OPTIONS}
          title="فلترة حسب مصدر العميل"
        />

        {/* مرحلة الليد */}
        <FilterSelect
          value={advanced.stage}
          onChange={(value) => onAdvancedChange({ stage: value })}
          allLabel="كل المراحل"
          options={CUSTOMER_STAGE_OPTIONS}
          title="فلترة حسب مرحلة الليد"
        />

        {/* أولوية الاهتمام */}
        <FilterSelect
          value={advanced.priority}
          onChange={(value) => onAdvancedChange({ priority: value })}
          allLabel="كل الأولويات"
          options={CUSTOMER_PRIORITY_OPTIONS}
          title="فلترة حسب أولوية الاهتمام"
        />

        {/* المسؤول عن العميل */}
        {assignees.length > 0 && (
          <select
            value={advanced.assigneeId}
            onChange={(e) => onAdvancedChange({ assigneeId: e.target.value })}
            title="فلترة حسب الموظف المسؤول"
            aria-label="فلترة حسب الموظف المسؤول"
            className={selectClassName}
          >
            <option value="">كل المسؤولين</option>
            <option value="unassigned">غير مُسند</option>
            {assignees.map((assignee) => (
              <option key={assignee.id} value={assignee.id}>
                {assignee.label}
              </option>
            ))}
          </select>
        )}

        {/* تقييم العميل */}
        <FilterSelect
          value={advanced.rating}
          onChange={(value) => onAdvancedChange({ rating: value })}
          allLabel="كل التقييمات"
          options={CUSTOMER_RATING_OPTIONS}
          title="فلترة حسب تقييم العميل"
        />

        {/* Tag Filter */}
        {availableTags.length > 0 && (
          <select
            value={selectedTag}
            onChange={(e) => onTagFilterChange(e.target.value)}
            className={selectClassName}
          >
            <option value="">{t("customers.allTags")}</option>
            {availableTags.map((tag) => (
              <option key={tag.name} value={tag.name}>
                {tag.name} ({tag.count})
              </option>
            ))}
          </select>
        )}

        {/* Auto-Discount Status Filter */}
        <select
          value={autoDiscountFilter}
          onChange={(e) =>
            onAutoDiscountChange(
              e.target.value as "" | "AVAILABLE" | "PRE_ACTIVATION",
            )
          }
          className={selectClassName}
        >
          <option value="">كل الخصومات</option>
          <option value="AVAILABLE">خصم متاح</option>
          <option value="PRE_ACTIVATION">قبل تفعيل النظام</option>
        </select>

        {/* NPS Filter */}
        <select
          value={selectedTag.startsWith("nps_") ? selectedTag : ""}
          onChange={(e) => onTagFilterChange(e.target.value)}
          className={selectClassName}
          title="فلترة حسب تقييم NPS"
        >
          <option value="">كل تقييمات NPS</option>
          <option value="nps_promoter">9-10 مروّج</option>
          <option value="nps_passive">7-8 محايد</option>
          <option value="nps_detractor">0-6 منتقد</option>
        </select>

        {/* تاريخ التسجيل */}
        <div className="flex items-center gap-1.5 min-w-0 w-full sm:w-auto">
          <input
            type="date"
            value={advanced.dateFrom}
            onChange={(e) => onAdvancedChange({ dateFrom: e.target.value })}
            aria-label="تاريخ التسجيل من"
            title="تاريخ التسجيل من"
            className={`${selectClassName} font-mono tabular-nums`}
          />
          <span className="text-xs text-muted-foreground">-</span>
          <input
            type="date"
            value={advanced.dateTo}
            onChange={(e) => onAdvancedChange({ dateTo: e.target.value })}
            aria-label="تاريخ التسجيل إلى"
            title="تاريخ التسجيل إلى"
            className={`${selectClassName} font-mono tabular-nums`}
          />
        </div>

        {/* Clear filters */}
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-border dark:border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted dark:hover:bg-muted transition-all duration-150 active:scale-[0.97]"
          >
            <XMarkIcon className="h-3.5 w-3.5" />
            <span>مسح الفلاتر</span>
            <span className="font-mono tabular-nums text-[11px]">
              ({activeFilterCount})
            </span>
          </button>
        )}
      </div>
    </div>
  );
};
