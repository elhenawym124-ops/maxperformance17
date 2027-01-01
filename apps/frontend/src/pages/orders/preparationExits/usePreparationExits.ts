import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { TFunction } from "i18next";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useDebounce } from "../../../hooks/useDebounce";
import {
  DEFAULT_PAGE_LIMIT, fetchPreparationExits, getPresetRange, getServerErrorMessage,
  MIN_SEARCH_LENGTH, returnOrdersToPreparation,
  type FlagKey, type GroupParam, type PreparationExitRow,
} from "./preparationExitsApi";
import { buildExitsUrlParams, readExitsUrlState } from "./exitsUrlParams";
import { downloadExitsWorkbook } from "./exportExits";

const isTypingElement = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable);

export function usePreparationExits(t: TFunction, lang: string) {
  const queryClient = useQueryClient();
  const companyId = useAuth().user?.companyId ?? "";
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const defaultRange = useMemo(() => getPresetRange("last7"), []);
  const [initial] = useState(() => readExitsUrlState(searchParams, defaultRange));

  const [searchInput, setSearchInput] = useState(initial.q);
  const typedQ = useDebounce(searchInput, 350).trim();
  const debouncedQ = typedQ.length >= MIN_SEARCH_LENGTH ? typedQ : "";
  const isSearching = debouncedQ !== "";

  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [group, setGroup] = useState<GroupParam>(initial.group);
  const [flag, setFlag] = useState<FlagKey | "">(initial.flag);
  const [early, setEarly] = useState(initial.early);
  const [stage, setStage] = useState(initial.stage);
  const [actor, setActor] = useState(initial.actor);
  const [page, setPage] = useState(initial.page);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [selectedOrderNumbers, setSelectedOrderNumbers] = useState<Set<string>>(() => new Set());
  const [pendingReturnRows, setPendingReturnRows] = useState<PreparationExitRow[] | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const filterKey = useMemo(
    () => JSON.stringify([debouncedQ, from, to, flag ? "" : group, flag, flag ? false : early, stage, actor]),
    [debouncedQ, from, to, group, flag, early, stage, actor],
  );
  const prevFilterKeyRef = useRef(filterKey);

  useEffect(() => {
    if (prevFilterKeyRef.current === filterKey) return;
    prevFilterKeyRef.current = filterKey;
    setPage(1);
    setExpandedRowId(null);
    setSelectedOrderNumbers(new Set());
  }, [filterKey]);

  useEffect(() => {
    const next = buildExitsUrlParams(
      searchParams,
      { q: debouncedQ, from, to, group, flag, early, stage, actor, page },
      defaultRange,
    );
    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [debouncedQ, from, to, group, flag, early, stage, actor, page, defaultRange, searchParams, setSearchParams]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || isTypingElement(e.target)) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const queryParams = useMemo(
    () => ({
      from, to,
      group: flag ? undefined : group,
      flag,
      early: !flag && group === "shipped" && early ? ("1" as const) : ("" as const),
      stage, actor, q: debouncedQ, page, limit: DEFAULT_PAGE_LIMIT,
    }),
    [from, to, group, flag, early, stage, actor, debouncedQ, page],
  );

  const query = useQuery({
    queryKey: ["preparation-exits", companyId, queryParams],
    queryFn: ({ signal }) => fetchPreparationExits(queryParams, signal),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === companyId ? previous : undefined,
  });

  const returnMutation = useMutation({
    mutationFn: returnOrdersToPreparation,
    onSuccess: (result) => {
      if (result.successCount > 0) {
        toast.success(t("preparationExits.confirmReturn.successToast", { count: result.successCount }));
      }
      const failed = result.results.filter((item) => !item.success);
      if (failed.length > 0) {
        const sep = lang.startsWith("en") ? ", " : "، ";
        const details = failed.map((item) => (item.error ? `${item.id}: ${item.error}` : item.id)).join(sep);
        toast.error(t("preparationExits.confirmReturn.failedToast", { count: failed.length, details }));
      }
      const succeeded = new Set(result.results.filter((item) => item.success).map((item) => item.id));
      setSelectedOrderNumbers((prev) => {
        const next = new Set(prev);
        succeeded.forEach((id) => next.delete(id));
        return next;
      });
      setPendingReturnRows(null);
      void queryClient.invalidateQueries({ queryKey: ["preparation-exits"] });
    },
    onError: (error: unknown) => {
      setPendingReturnRows(null);
      toast.error(getServerErrorMessage(error) ?? t("preparationExits.confirmReturn.requestFailed"));
      void queryClient.invalidateQueries({ queryKey: ["preparation-exits"] });
    },
  });

  const rows = query.data?.rows ?? [];
  const selectableRows = rows.filter((row) => row.canReturn && !row.customerAsked);
  const selectableSet = new Set(selectableRows.map((row) => row.orderNumber));

  const toggleSelect = (orderNumber: string) => {
    if (!selectableSet.has(orderNumber)) return;
    setSelectedOrderNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(orderNumber)) next.delete(orderNumber);
      else next.add(orderNumber);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedOrderNumbers((prev) => {
      const allSelected = selectableRows.length > 0 && selectableRows.every((row) => prev.has(row.orderNumber));
      return allSelected ? new Set() : new Set(selectableRows.map((row) => row.orderNumber));
    });
  };

  const copySelectedNumbers = async () => {
    const text = Array.from(selectedOrderNumbers).join("\n");
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("preparationExits.selection.copied"));
    } catch {
      toast.error(t("preparationExits.selection.copyFailed"));
    }
  };

  const exportAll = async () => {
    setIsExporting(true);
    try {
      const fullData = await fetchPreparationExits({ ...queryParams, page: undefined, limit: undefined, all: "1" });
      if (fullData.rows.length === 0) {
        toast.info(t("preparationExits.exportEmpty"));
        return;
      }
      await downloadExitsWorkbook(fullData.rows, fullData.statusNames ?? {}, t);
    } catch {
      toast.error(t("preparationExits.exportError"));
    } finally {
      setIsExporting(false);
    }
  };

  return {
    companyId,
    data: query.data,
    rows,
    statusNames: query.data?.statusNames ?? {},
    isPending: query.isPending,
    isFetching: query.isFetching,
    isError: query.isError,
    refetch: query.refetch,
    isExporting,
    exportAll,
    searchInput,
    setSearchInput,
    isSearching,
    searchInputRef,
    from,
    to,
    setRange: (nextFrom: string, nextTo: string) => { setFrom(nextFrom); setTo(nextTo); },
    group,
    flag,
    early,
    selectGroup: (nextGroup: GroupParam, nextEarly = false) => {
      setFlag("");
      setGroup(nextGroup);
      setEarly(nextGroup === "shipped" && nextEarly);
      setStage("");
      setActor("");
    },
    selectFlag: (nextFlag: FlagKey) => {
      setFlag((prev) => (prev === nextFlag ? "" : nextFlag));
      setGroup("not_shipped");
      setEarly(false);
      setStage("");
      setActor("");
    },
    stage, setStage,
    actor, setActor,
    hasActiveFilter: stage !== "" || actor !== "",
    filtersOpen,
    toggleFilters: () => setFiltersOpen((prev) => !prev),
    page,
    // The selection belongs to the page on screen: a return must never cover orders out of sight.
    setPage: (nextPage: number) => {
      setPage(nextPage);
      setExpandedRowId(null);
      setSelectedOrderNumbers(new Set());
    },
    expandedRowId,
    toggleExpand: (id: string) => setExpandedRowId((prev) => (prev === id ? null : id)),
    selectedOrderNumbers,
    toggleSelect,
    toggleSelectAll,
    clearSelection: () => setSelectedOrderNumbers(new Set()),
    requestReturnSelected: () =>
      setPendingReturnRows(rows.filter((r) => r.canReturn && !r.customerAsked && selectedOrderNumbers.has(r.orderNumber))),
    copySelectedNumbers,
    pendingReturnRows,
    requestReturn: (row: PreparationExitRow) => setPendingReturnRows([row]),
    cancelReturn: () => setPendingReturnRows(null),
    confirmReturn: (reason: string, customerAskedConfirmed: boolean) => {
      if (pendingReturnRows && pendingReturnRows.length > 0) {
        returnMutation.mutate({
          orderNumbers: pendingReturnRows.map((row) => row.orderNumber),
          reason,
          customerAskedConfirmed,
        });
      }
    },
    isReturning: returnMutation.isPending,
  };
}
