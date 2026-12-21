import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import {
  returnService,
  ReturnReason,
  ReturnReasonCategory,
  ReturnRequest,
  ReviewDisplayConfig,
} from "../../../services/returnService";
import { apiClient } from "../../../services/apiClient";
import type { ReturnDetailsTabKey } from "../components/ReturnRequestsTable";
import {
  buildReturnListParams,
  useReturnListFilters,
  type ReturnListQuery,
} from "./useReturnListFilters";
import { useReturnExcelExport } from "./useReturnExcelExport";

type OrderStatusRow = { code: string; name?: string; statusType?: string };

export const useReturnManagementData = () => {
  const { t } = useTranslation();
  const [requests, setRequests] = useState<ReturnRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState<ReturnRequest | null>(null);
  const [selectedRequestTab, setSelectedRequestTab] = useState<ReturnDetailsTabKey>("details");

  const [displayConfig, setDisplayConfig] = useState<ReviewDisplayConfig | null>(null);

  // Categories give responsible-party names and the party filter options.
  const [categories, setCategories] = useState<ReturnReasonCategory[]>([]);
  const responsiblePartyLabel = useMemo(() => {
    const m: Record<string, string> = {};
    categories.forEach((cat) => {
      if (!m[cat.defaultRole]) m[cat.defaultRole] = cat.name;
    });
    return (role?: string | null) => (role ? m[role] || role : "-");
  }, [categories]);
  const partyOptions = useMemo(() => {
    const seen = new Set<string>();
    return categories
      .filter((cat) => cat.defaultRole && !seen.has(cat.defaultRole) && seen.add(cat.defaultRole))
      .map((cat) => ({ value: cat.defaultRole, label: cat.name }));
  }, [categories]);

  const [reasons, setReasons] = useState<ReturnReason[]>([]);
  const [orderStatuses, setOrderStatuses] = useState<{ code: string; label: string }[]>([]);

  const filterState = useReturnListFilters();
  const { filters, reviewTab } = filterState;

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  // Total of the other review tab (same filters), so both KPI counts are real.
  const [otherTabTotal, setOtherTabTotal] = useState<number | null>(null);
  const requestSeq = useRef(0);

  // ?preview=1 -> auto-open the details modal for the first loaded request
  const [searchParams] = useSearchParams();
  const previewRequested = searchParams.get("preview") === "1";
  const previewAppliedRef = useRef(false);

  const startDate = displayConfig?.ordersStartDate;
  const filterKey = JSON.stringify(buildReturnListParams(filters, reviewTab, startDate));
  const listParams = useMemo(
    () => JSON.parse(filterKey) as ReturnListQuery,
    [filterKey],
  );
  const otherTab = reviewTab === "reviewed" ? "pending" : "reviewed";

  const fetchData = async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    try {
      const otherParams = buildReturnListParams(filters, otherTab, startDate);
      const [reqRes, otherRes] = await Promise.all([
        returnService.getRequests({ ...listParams, page, limit: 20 }),
        returnService.getRequests({ ...otherParams, page: 1, limit: 1 }).catch(() => null),
      ]);
      // A newer request started while this one was in flight: drop the stale result.
      if (seq !== requestSeq.current) return;
      const rows = reqRes.data.data;
      setRequests(rows);
      setTotal(reqRes.data.total);
      setTotalPages(reqRes.data.totalPages);
      setOtherTabTotal(otherRes?.data?.total ?? null);
      const first = rows[0];
      if (previewRequested && !previewAppliedRef.current && first) {
        previewAppliedRef.current = true;
        setSelectedRequest(first);
      }
    } catch {
      if (seq === requestSeq.current) toast.error(t("returns.k_list_load_failed"));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  };

  useEffect(() => {
    setPage(1);
  }, [filterKey]);

  useEffect(() => {
    fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, page]);

  const pendingTotal = reviewTab === "pending" ? total : otherTabTotal;
  const reviewedTotal = reviewTab === "reviewed" ? total : otherTabTotal;

  useEffect(() => {
    apiClient
      .get<{ success?: boolean; data?: OrderStatusRow[] }>("/order-status", {
        _skipErrorToast: true,
      })
      .then((res) => {
        const rows = res.data?.success && Array.isArray(res.data.data) ? res.data.data : [];
        const fetched = rows
          .filter((s) => s.statusType !== "payment")
          .map((s) => ({ code: s.code, label: s.name || s.code }));
        if (fetched.length > 0) setOrderStatuses(fetched);
      })
      .catch(() => {});

    returnService
      .getSettings()
      .then((res) => {
        const config = res.data?.reviewDisplayConfig;
        if (config) setDisplayConfig(config);
      })
      .catch(() => {});

    returnService
      .getCategories()
      .then((res) => setCategories(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});

    returnService
      .getReasons()
      .then((res) => setReasons(Array.isArray(res.data) ? res.data : []))
      .catch(() => {});
  }, []);

  const { exporting, exportExcel } = useReturnExcelExport({
    params: listParams,
    responsiblePartyLabel,
    t,
  });

  const copyTracking = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(t("returns.k_225"));
    } catch {
      toast.error(t("returns.k_226"));
    }
  };

  const handleSelectRequest = (request: ReturnRequest, tab: ReturnDetailsTabKey = "details") => {
    setSelectedRequestTab(tab);
    setSelectedRequest(request);
  };

  return {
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
    ...filterState,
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
  };
};
