import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { TFunction } from "i18next";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "../../../hooks/useAuthSimple";
import { useDebounce } from "../../../hooks/useDebounce";
import {
  DEFAULT_PAGE_LIMIT,
  fetchPreparationExits,
  getPresetRange,
  isGroupKey,
  isLocalDateString,
  MIN_SEARCH_LENGTH,
  returnOrdersToPreparation,
  type GroupKey,
} from "./preparationExitsApi";
import { buildExitsExportRows, downloadExitsWorkbook } from "./exportExits";

const isTypingElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
};

export function usePreparationExits(t: TFunction, lang: string) {
  const queryClient = useQueryClient();
  const companyId = useAuth().user?.companyId ?? "";
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const defaultRange = useMemo(() => getPresetRange("last7"), []);

  const [searchInput, setSearchInput] = useState(
    () => searchParams.get("q") ?? "",
  );
  const typedQ = useDebounce(searchInput, 350).trim();
  const debouncedQ = typedQ.length >= MIN_SEARCH_LENGTH ? typedQ : "";
  const isSearching = debouncedQ !== "";

  const [from, setFrom] = useState(() => {
    const param = searchParams.get("from");
    return isLocalDateString(param) ? param : defaultRange.from;
  });
  const [to, setTo] = useState(() => {
    const param = searchParams.get("to");
    return isLocalDateString(param) ? param : defaultRange.to;
  });
  const [group, setGroup] = useState<GroupKey | "">(() => {
    const param = searchParams.get("group");
    return isGroupKey(param) ? param : "";
  });
  const [stage, setStage] = useState("");
  const [actor, setActor] = useState("");
  const [page, setPage] = useState(1);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [selectedOrderNumbers, setSelectedOrderNumbers] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingReturnIds, setPendingReturnIds] = useState<string[] | null>(
    null,
  );
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    const next = new URLSearchParams(searchParams);
    if (debouncedQ) next.set("q", debouncedQ);
    else next.delete("q");
    next.set("from", from);
    next.set("to", to);
    if (group) next.set("group", group);
    else next.delete("group");

    if (next.toString() !== searchParams.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [debouncedQ, from, to, group, searchParams, setSearchParams]);

  useEffect(() => {
    setPage(1);
    setExpandedRowId(null);
    setSelectedOrderNumbers(new Set());
  }, [debouncedQ, from, to, group, stage, actor]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingElement(e.target)) return;
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const queryParams = useMemo(
    () => ({
      from,
      to,
      group,
      stage,
      actor,
      q: debouncedQ,
      page,
      limit: DEFAULT_PAGE_LIMIT,
    }),
    [from, to, group, stage, actor, debouncedQ, page],
  );

  const query = useQuery({
    queryKey: ["preparation-exits", companyId, queryParams],
    queryFn: ({ signal }) => fetchPreparationExits(queryParams, signal),
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[1] === companyId ? previous : undefined,
  });

  const returnMutation = useMutation({
    mutationFn: ({ orderIds, notes }: { orderIds: string[]; notes: string }) =>
      returnOrdersToPreparation(orderIds, notes),
    onSuccess: (result) => {
      if (result.successCount > 0) {
        toast.success(
          t("preparationExits.confirmReturn.successToast", {
            count: result.successCount,
          }),
        );
      }
      const failed = result.results.filter((item) => !item.success);
      if (failed.length > 0) {
        const sep = lang.startsWith("en") ? ", " : "، ";
        const details = failed
          .map((item) => (item.error ? `${item.id}: ${item.error}` : item.id))
          .join(sep);
        toast.error(
          t("preparationExits.confirmReturn.failedToast", {
            count: failed.length,
            details,
          }),
        );
      }
      const succeeded = new Set(
        result.results.filter((item) => item.success).map((item) => item.id),
      );
      setSelectedOrderNumbers((prev) => {
        const next = new Set(prev);
        succeeded.forEach((id) => next.delete(id));
        return next;
      });
      setPendingReturnIds(null);
      void queryClient.invalidateQueries({ queryKey: ["preparation-exits"] });
    },
    onError: () => {
      toast.error(t("preparationExits.confirmReturn.requestFailed"));
    },
  });

  const rows = query.data?.rows ?? [];
  const selectableRows = rows.filter((row) => row.canReturn);

  const toggleSelect = (orderNumber: string) => {
    setSelectedOrderNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(orderNumber)) next.delete(orderNumber);
      else next.add(orderNumber);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedOrderNumbers((prev) => {
      const allSelected =
        selectableRows.length > 0 &&
        selectableRows.every((row) => prev.has(row.orderNumber));
      return allSelected
        ? new Set()
        : new Set(selectableRows.map((row) => row.orderNumber));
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
      const fullData = await fetchPreparationExits({
        ...queryParams,
        page: undefined,
        limit: undefined,
        all: "1",
      });
      if (fullData.rows.length === 0) {
        toast.info(t("preparationExits.exportEmpty"));
        return;
      }
      const exportRows = buildExitsExportRows(fullData.rows, t, lang);
      await downloadExitsWorkbook(
        exportRows,
        t("preparationExits.export.sheetName"),
      );
    } catch {
      toast.error(t("preparationExits.exportError"));
    } finally {
      setIsExporting(false);
    }
  };

  return {
    data: query.data,
    rows,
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
    setRange: (nextFrom: string, nextTo: string) => {
      setFrom(nextFrom);
      setTo(nextTo);
    },
    group,
    selectGroup: (nextGroup: GroupKey | "") => {
      setGroup(nextGroup);
      setStage("");
      setActor("");
    },
    stage,
    setStage,
    actor,
    setActor,
    page,
    setPage,
    expandedRowId,
    toggleExpand: (id: string) =>
      setExpandedRowId((prev) => (prev === id ? null : id)),
    selectedOrderNumbers,
    toggleSelect,
    toggleSelectAll,
    clearSelection: () => setSelectedOrderNumbers(new Set()),
    copySelectedNumbers,
    pendingReturnIds,
    requestReturn: (orderIds: string[]) => setPendingReturnIds(orderIds),
    cancelReturn: () => setPendingReturnIds(null),
    confirmReturn: (notes: string) => {
      if (pendingReturnIds && pendingReturnIds.length > 0) {
        returnMutation.mutate({ orderIds: pendingReturnIds, notes });
      }
    },
    isReturning: returnMutation.isPending,
  };
}
