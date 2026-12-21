import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  ReturnListSortBy,
  ReturnListSortOrder,
} from "../../../services/returnService";

/** List filters persisted in the URL (sort and `tab` are handled separately). */
export const RETURN_LIST_FILTER_KEYS = [
  "search",
  "orderStatus",
  "whatsappStatus",
  "dateFrom",
  "dateTo",
  "responsibleParty",
  "reasonId",
] as const;

export type ReturnListFilterKey = (typeof RETURN_LIST_FILTER_KEYS)[number];
export type ReturnReviewTab = "pending" | "reviewed";
type ParamKey = ReturnListFilterKey | "sortBy" | "sortOrder" | "tab";

export type ReturnListFilters = Record<ReturnListFilterKey, string> & {
  sortBy: ReturnListSortBy;
  sortOrder: ReturnListSortOrder;
};

const SORT_FIELDS: ReturnListSortBy[] = ["createdAt", "refundAmount", "settlementAmount"];
const DEFAULT_SORT_BY: ReturnListSortBy = "createdAt";
const DEFAULT_SORT_ORDER: ReturnListSortOrder = "desc";

export type ReturnListQuery = Partial<Record<ReturnListFilterKey, string>> & {
  isReviewed: "true" | "false";
  sortBy: ReturnListSortBy;
  sortOrder: ReturnListSortOrder;
  startDate?: string;
};

/** Query params shared by the list, the other-tab count and the Excel export. */
export const buildReturnListParams = (
  filters: ReturnListFilters,
  reviewTab: ReturnReviewTab,
  startDate?: string,
): ReturnListQuery => {
  const params: ReturnListQuery = {
    isReviewed: reviewTab === "reviewed" ? "true" : "false",
    sortBy: filters.sortBy,
    sortOrder: filters.sortOrder,
  };
  RETURN_LIST_FILTER_KEYS.forEach((key) => {
    if (filters[key]) params[key] = filters[key];
  });
  if (startDate) params.startDate = startDate;
  return params;
};

export const useReturnListFilters = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  // Refs keep the debounced writer from clobbering params changed in the meantime.
  const paramsRef = useRef(searchParams);
  paramsRef.current = searchParams;
  const setParamsRef = useRef(setSearchParams);
  setParamsRef.current = setSearchParams;

  const updateParams = useCallback((patch: Partial<Record<ParamKey, string>>) => {
    const next = new URLSearchParams(paramsRef.current);
    Object.entries(patch).forEach(([key, value]) => {
      if (value) next.set(key, value);
      else next.delete(key);
    });
    if (next.toString() === paramsRef.current.toString()) return;
    paramsRef.current = next;
    setParamsRef.current(next, { replace: true });
  }, []);

  const read = (key: ParamKey) => searchParams.get(key) ?? "";
  const rawSortBy = read("sortBy") as ReturnListSortBy;
  const filters: ReturnListFilters = {
    search: read("search"),
    orderStatus: read("orderStatus"),
    whatsappStatus: read("whatsappStatus"),
    dateFrom: read("dateFrom"),
    dateTo: read("dateTo"),
    responsibleParty: read("responsibleParty"),
    reasonId: read("reasonId"),
    sortBy: SORT_FIELDS.includes(rawSortBy) ? rawSortBy : DEFAULT_SORT_BY,
    sortOrder: read("sortOrder") === "asc" ? "asc" : DEFAULT_SORT_ORDER,
  };
  const reviewTab: ReturnReviewTab = read("tab") === "reviewed" ? "reviewed" : "pending";

  // The input updates instantly; the URL (and the fetch) follow after 300ms.
  const [searchTerm, setSearchTerm] = useState(filters.search);
  useEffect(() => {
    const id = setTimeout(() => updateParams({ search: searchTerm.trim() }), 300);
    return () => clearTimeout(id);
  }, [searchTerm, updateParams]);

  const setFilter = useCallback(
    (key: Exclude<ReturnListFilterKey, "search">, value: string) =>
      updateParams({ [key]: value }),
    [updateParams],
  );

  const toggleSort = useCallback(
    (field: ReturnListSortBy) => {
      const order: ReturnListSortOrder =
        filters.sortBy === field && filters.sortOrder === "desc" ? "asc" : "desc";
      const isDefault = field === DEFAULT_SORT_BY && order === DEFAULT_SORT_ORDER;
      updateParams({
        sortBy: isDefault ? "" : field,
        sortOrder: isDefault ? "" : order,
      });
    },
    [filters.sortBy, filters.sortOrder, updateParams],
  );

  const setReviewTab = useCallback(
    (tab: ReturnReviewTab) => updateParams({ tab: tab === "reviewed" ? "reviewed" : "" }),
    [updateParams],
  );

  const clearFilters = useCallback(() => {
    setSearchTerm("");
    updateParams(
      Object.fromEntries(RETURN_LIST_FILTER_KEYS.map((key) => [key, ""])) as Record<
        ReturnListFilterKey,
        string
      >,
    );
  }, [updateParams]);

  const hasActiveFilters =
    searchTerm.trim() !== "" ||
    RETURN_LIST_FILTER_KEYS.some((key) => key !== "search" && filters[key] !== "");

  return {
    filters,
    reviewTab,
    setReviewTab,
    searchTerm,
    setSearchTerm,
    setFilter,
    toggleSort,
    clearFilters,
    hasActiveFilters,
  };
};
