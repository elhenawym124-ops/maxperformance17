import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type {
  DentalLabCase,
  DentalLabDoctor,
  DentalTechnician,
  DentalWorkType,
} from "../../shared";
import {
  fetchCases,
  fetchDoctors,
  fetchTechnicians,
  fetchWorkTypes,
  fmtDate,
} from "../../shared";
import { useDentalCasesBulk } from "./useDentalCasesBulk";
import { useDentalCaseActions } from "./useDentalCaseActions";
import { printCasesList } from "../utils/printCasesList";

export function useDentalCases() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Primary list state
  const [cases, setCases] = useState<DentalLabCase[] | null>(null);
  const [total, setTotal] = useState(0);
  const [trashCount, setTrashCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Filters state with URL SearchParams support
  const [status, setStatus] = useState(() => searchParams.get("status") || "");
  const [doctorId, setDoctorId] = useState(() => searchParams.get("doctorId") || "");
  const [workTypeId, setWorkTypeId] = useState(() => searchParams.get("workTypeId") || "");
  const [priority, setPriority] = useState(() => searchParams.get("priority") || "");
  const [paymentStatus, setPaymentStatus] = useState(() => searchParams.get("paymentStatus") || "");
  const [technicianId, setTechnicianId] = useState(() => searchParams.get("technicianId") || "");
  const [dateRangePreset, setDateRangePreset] = useState(() => {
    const dr = searchParams.get("dateRange");
    if (dr) return dr;
    if (searchParams.get("filter") === "received_today") return "received_today";
    return "ALL";
  });
  // "date" is the older single-day param; it reads as a one-day range
  const [agendaDate, setAgendaDate] = useState(
    () => searchParams.get("dateFrom") || searchParams.get("date") || ""
  );
  const [agendaDateTo, setAgendaDateTo] = useState(
    () => searchParams.get("dateTo") || searchParams.get("date") || ""
  );
  const [agendaField, setAgendaField] = useState<"receivedDate" | "dueDate">(() => {
    return (searchParams.get("dateField") as "dueDate") || "receivedDate";
  });
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [searchInput, setSearchInput] = useState(() => searchParams.get("search") || "");
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const [viewMode, setViewMode] = useState<"ACTIVE" | "OVERDUE" | "TRASH">(() => {
    const tabParam = (searchParams.get("tab") || "").toUpperCase();
    if (tabParam === "OVERDUE" || searchParams.get("overdue") === "true") return "OVERDUE";
    if (tabParam === "TRASH" || searchParams.get("trash") === "true") return "TRASH";
    return "ACTIVE";
  });

  const [layoutMode, setLayoutMode] = useState<"TABLE" | "KANBAN">(() => {
    return (searchParams.get("layout") || "").toUpperCase() === "KANBAN" ? "KANBAN" : "TABLE";
  });

  // Reference data
  const [doctors, setDoctors] = useState<DentalLabDoctor[]>([]);
  const [workTypes, setWorkTypes] = useState<DentalWorkType[]>([]);
  const [technicians, setTechnicians] = useState<DentalTechnician[]>([]);

  // Dialogs & drawers
  const [createOpen, setCreateOpen] = useState(false);
  const [kioskOpen, setKioskOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<DentalLabCase | null>(null);
  const [advanceCaseData, setAdvanceCaseData] = useState<DentalLabCase | null>(null);
  const [assignCaseData, setAssignCaseData] = useState<DentalLabCase | null>(null);
  const [invoiceCase, setInvoiceCase] = useState<DentalLabCase | null>(null);
  const [quickOrderOpen, setQuickOrderOpen] = useState(false);

  // Inspector Drawer
  const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);

  const selectedCase =
    cases?.find((c) => c.id === selectedCaseId) ||
    (selectedCaseId && editingCase?.id === selectedCaseId ? editingCase : null);

  // URL searchParams two-way filter sync helper
  const applyFilter = useCallback(
    (key: string, value: string, resetOthers = false) => {
      setSearchParams((prev) => {
        if (resetOthers) {
          const next = new URLSearchParams();
          if (value) next.set(key, value);
          const currentLayout = prev.get("layout");
          if (currentLayout) next.set("layout", currentLayout);
          return next;
        }
        const next = new URLSearchParams(prev);
        if (value) {
          next.set(key, value);
        } else {
          next.delete(key);
        }
        return next;
      });
      setPage(1);
    },
    [setSearchParams]
  );

  const setViewModeAndSync = useCallback(
    (mode: "ACTIVE" | "OVERDUE" | "TRASH") => {
      setViewMode(mode);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (mode === "OVERDUE") {
          next.set("tab", "OVERDUE");
          next.delete("trash");
        } else if (mode === "TRASH") {
          next.set("tab", "TRASH");
          next.delete("overdue");
        } else {
          next.delete("tab");
          next.delete("overdue");
          next.delete("trash");
        }
        return next;
      });
      setPage(1);
    },
    [setSearchParams]
  );

  const setStatusAndSync = useCallback(
    (val: string) => {
      setStatus(val);
      applyFilter("status", val);
    },
    [applyFilter]
  );

  const setDoctorIdAndSync = useCallback(
    (val: string) => {
      setDoctorId(val);
      applyFilter("doctorId", val);
    },
    [applyFilter]
  );

  const setWorkTypeIdAndSync = useCallback(
    (val: string) => {
      setWorkTypeId(val);
      applyFilter("workTypeId", val);
    },
    [applyFilter]
  );

  const setPriorityAndSync = useCallback(
    (val: string) => {
      setPriority(val);
      applyFilter("priority", val);
    },
    [applyFilter]
  );

  const setPaymentStatusAndSync = useCallback(
    (val: string) => {
      setPaymentStatus(val);
      applyFilter("paymentStatus", val);
    },
    [applyFilter]
  );

  const setTechnicianIdAndSync = useCallback(
    (val: string) => {
      setTechnicianId(val);
      applyFilter("technicianId", val);
    },
    [applyFilter]
  );

  const setDateRangePresetAndSync = useCallback(
    (val: string) => {
      setDateRangePreset(val);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (val && val !== "ALL") {
          next.set("dateRange", val);
        } else {
          next.delete("dateRange");
        }
        if (val !== "CUSTOM") {
          next.delete("date");
          next.delete("dateFrom");
          next.delete("dateTo");
        }
        return next;
      });
      if (val !== "CUSTOM") {
        setAgendaDate("");
        setAgendaDateTo("");
      }
      setPage(1);
    },
    [setSearchParams]
  );

  const setAgendaRangeAndSync = useCallback(
    (from: string, to: string) => {
      setAgendaDate(from);
      setAgendaDateTo(to);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("date");
        next.delete("dateFrom");
        next.delete("dateTo");
        next.delete("dateRange");
        if (from) next.set("dateFrom", from);
        if (to) next.set("dateTo", to);
        if (from || to) next.set("dateRange", "CUSTOM");
        return next;
      });
      setDateRangePreset(from || to ? "CUSTOM" : "ALL");
      setPage(1);
    },
    [setSearchParams]
  );

  const setAgendaDateAndSync = useCallback(
    (val: string) => setAgendaRangeAndSync(val, val),
    [setAgendaRangeAndSync]
  );

  const setAgendaFieldAndSync = useCallback(
    (field: "receivedDate" | "dueDate") => {
      setAgendaField(field);
      applyFilter("dateField", field);
    },
    [applyFilter]
  );

  const clearAllFilters = useCallback(() => {
    setSearchParams((prev) => {
      const next = new URLSearchParams();
      const currentLayout = prev.get("layout");
      if (currentLayout) next.set("layout", currentLayout);
      return next;
    });
    setViewMode("ACTIVE");
    setStatus("");
    setDoctorId("");
    setWorkTypeId("");
    setPriority("");
    setPaymentStatus("");
    setTechnicianId("");
    setDateRangePreset("ALL");
    setAgendaDate("");
    setAgendaDateTo("");
    setSearch("");
    setSearchInput("");
    setPage(1);
  }, [setSearchParams]);

  // Sync state with URL params
  useEffect(() => {
    const tabParam = (searchParams.get("tab") || "").toUpperCase();
    if (tabParam === "OVERDUE" || searchParams.get("overdue") === "true") {
      setViewMode("OVERDUE");
    } else if (tabParam === "TRASH" || searchParams.get("trash") === "true") {
      setViewMode("TRASH");
    } else {
      setViewMode("ACTIVE");
    }
    const layoutParam = (searchParams.get("layout") || "").toUpperCase();
    if (layoutParam === "KANBAN") {
      setLayoutMode("KANBAN");
    } else if (layoutParam === "TABLE") {
      setLayoutMode("TABLE");
    }
    setStatus(searchParams.get("status") || "");
    setDoctorId(searchParams.get("doctorId") || "");
    setWorkTypeId(searchParams.get("workTypeId") || "");
    setPriority(searchParams.get("priority") || "");
    setPaymentStatus(searchParams.get("paymentStatus") || "");
    setTechnicianId(searchParams.get("technicianId") || "");
    const dr = searchParams.get("dateRange");
    if (dr) {
      setDateRangePreset(dr);
    } else if (searchParams.get("filter") === "received_today") {
      setDateRangePreset("received_today");
    } else {
      setDateRangePreset("ALL");
    }
    setAgendaDate(searchParams.get("dateFrom") || searchParams.get("date") || "");
    setAgendaDateTo(searchParams.get("dateTo") || searchParams.get("date") || "");
    setAgendaField(
      (searchParams.get("dateField") as "dueDate") || "receivedDate"
    );
    const q = searchParams.get("search") || "";
    setSearch(q);
    setSearchInput((prev) => (prev.trim() === q ? prev : q));
  }, [searchParams]);

  const loadRefs = useCallback(async () => {
    try {
      const [docs, wts, techs] = await Promise.all([
        fetchDoctors().catch(() => [] as DentalLabDoctor[]),
        fetchWorkTypes().catch(() => [] as DentalWorkType[]),
        fetchTechnicians().catch(() => ({ items: [] as DentalTechnician[] })),
      ]);
      const docList = Array.isArray(docs)
        ? docs
        : Array.isArray((docs as any)?.items)
          ? (docs as any).items
          : [];
      const wtList = Array.isArray(wts)
        ? wts
        : Array.isArray((wts as any)?.items)
          ? (wts as any).items
          : [];
      const techList = Array.isArray(techs)
        ? techs
        : Array.isArray((techs as any)?.items)
          ? (techs as any).items
          : [];
      setDoctors(docList);
      setWorkTypes(wtList);
      setTechnicians(techList);
    } catch {
      // Non-critical reference load error
    }
  }, []);

  const buildFilterParams = useCallback(() => {
    const params: Record<string, unknown> = {};
    if (viewMode === "TRASH") {
      params.trash = "true";
    } else if (viewMode === "OVERDUE") {
      params.overdue = "true";
      params.overdueOnly = "true";
    }
    if (status) params.status = status;
    if (doctorId) params.doctorId = doctorId;
    if (workTypeId) params.workTypeId = workTypeId;
    if (priority) params.priority = priority;
    if (paymentStatus) params.paymentStatus = paymentStatus;
    if (technicianId) params.technicianId = technicianId;
    if (search) params.search = search;
    if (agendaDate && agendaDate === agendaDateTo) {
      params.date = agendaDate;
      params.dateFilterField = agendaField;
      params[agendaField === "dueDate" ? "dueDate" : "date"] = agendaDate;
      if (agendaField === "dueDate") params.includeOverdue = "true";
    } else if (agendaDate || agendaDateTo) {
      if (agendaDate) params[`${agendaField}From`] = agendaDate;
      if (agendaDateTo) params[`${agendaField}To`] = agendaDateTo;
    } else if (dateRangePreset && dateRangePreset !== "ALL") {
      params.dateRange = dateRangePreset;
    }
    return params;
  }, [
    agendaDate,
    agendaDateTo,
    agendaField,
    dateRangePreset,
    doctorId,
    paymentStatus,
    priority,
    search,
    status,
    technicianId,
    viewMode,
    workTypeId,
  ]);

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!opts?.silent) setLoading(true);
      try {
        const res = await fetchCases({
          ...buildFilterParams(),
          page,
          pageSize,
          limit: pageSize,
        } as never);
        setCases(res.data);
        setTotal(res.total);
        if (typeof res.trashCount === "number") {
          setTrashCount(res.trashCount);
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : t("dentalLab.common.noData"));
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [buildFilterParams, page, pageSize, t]
  );

  useEffect(() => {
    const t2 = setTimeout(() => {
      const trimmed = searchInput.trim();
      setSearch(trimmed);
      setSearchParams((prev) => {
        const current = prev.get("search") || "";
        if (current === trimmed) return prev;
        const next = new URLSearchParams(prev);
        if (trimmed) {
          next.set("search", trimmed);
        } else {
          next.delete("search");
        }
        return next;
      });
    }, 400);
    return () => clearTimeout(t2);
  }, [searchInput, setSearchParams]);

  useEffect(() => {
    setLoading(true);
    loadRefs();
    refresh().finally(() => setLoading(false));
  }, [refresh, loadRefs]);

  // Compose bulk operations
  const bulk = useDentalCasesBulk({ cases, doctors, refresh });

  // Compose individual case actions
  const actions = useDentalCaseActions({
    cases,
    refresh,
    setCreateOpen,
    setEditingCase,
  });

  // Prints every case matching the current filters, not just the visible page
  const [printBusy, setPrintBusy] = useState(false);
  const handlePrintCasesList = async () => {
    if (printBusy) return;
    setPrintBusy(true);
    try {
      const limit = 200;
      const all = new Map<string, DentalLabCase>();
      for (let p = 1, pages = 1; p <= pages; p++) {
        const res = await fetchCases({ ...buildFilterParams(), page: p, limit } as never);
        res.data.forEach((c) => all.set(c.id, c));
        pages = Math.ceil(res.total / limit);
      }
      if (all.size === 0) {
        toast.error("لا توجد حالات لطباعتها");
        return;
      }
      const day = (d: string) => fmtDate(`${d}T00:00`);
      const period =
        agendaDate === agendaDateTo
          ? agendaDate && day(agendaDate)
          : [agendaDate && `من ${day(agendaDate)}`, agendaDateTo && `إلى ${day(agendaDateTo)}`]
              .filter(Boolean)
              .join(" ");
      printCasesList([...all.values()], {
        filterLabel: period
          ? `${agendaField === "dueDate" ? "تاريخ التسليم" : "تاريخ الدخول"}: ${period}`
          : undefined,
        daysOverdue: (c) => (actions.isCaseOverdue(c) ? actions.getDaysOverdue(c) : 0),
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "فشلت طباعة قائمة الحالات");
    } finally {
      setPrintBusy(false);
    }
  };

  const activeFiltersCount = [
    Boolean(status),
    Boolean(doctorId),
    Boolean(workTypeId),
    Boolean(priority),
    Boolean(paymentStatus),
    Boolean(technicianId),
    Boolean(agendaDate || agendaDateTo) || (Boolean(dateRangePreset) && dateRangePreset !== "ALL"),
    Boolean(searchInput.trim()),
    viewMode !== "ACTIVE",
  ].filter(Boolean).length;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return {
    cases,
    total,
    trashCount,
    loading,
    status,
    setStatus: setStatusAndSync,
    doctorId,
    setDoctorId: setDoctorIdAndSync,
    workTypeId,
    setWorkTypeId: setWorkTypeIdAndSync,
    priority,
    setPriority: setPriorityAndSync,
    paymentStatus,
    setPaymentStatus: setPaymentStatusAndSync,
    technicianId,
    setTechnicianId: setTechnicianIdAndSync,
    dateRangePreset,
    setDateRangePreset: setDateRangePresetAndSync,
    agendaDate,
    setAgendaDate: setAgendaDateAndSync,
    agendaDateTo,
    setAgendaRange: setAgendaRangeAndSync,
    agendaField,
    setAgendaField: setAgendaFieldAndSync,
    search,
    setSearch,
    searchInput,
    setSearchInput,
    page,
    setPage,
    viewMode,
    setViewMode: setViewModeAndSync,
    layoutMode,
    setLayoutMode,
    pageSize,
    totalPages,
    doctors,
    workTypes,
    technicians,
    createOpen,
    setCreateOpen,
    kioskOpen,
    setKioskOpen,
    editingCase,
    setEditingCase,
    advanceCaseData,
    setAdvanceCaseData,
    assignCaseData,
    setAssignCaseData,
    invoiceCase,
    setInvoiceCase,
    quickOrderOpen,
    setQuickOrderOpen,
    selectedCaseId,
    setSelectedCaseId,
    inspectorOpen,
    setInspectorOpen,
    selectedCase,
    activeFiltersCount,
    applyFilter,
    clearAllFilters,
    refresh,
    // Delegated from bulk
    selectedCaseIds: bulk.selectedCaseIds,
    setSelectedCaseIds: bulk.setSelectedCaseIds,
    bulkBusy: bulk.bulkBusy,
    bulkStatusTarget: bulk.bulkStatusTarget,
    setBulkStatusTarget: bulk.setBulkStatusTarget,
    bulkBackMessage: bulk.bulkBackMessage,
    confirmBulkBack: bulk.confirmBulkBack,
    cancelBulkBack: bulk.cancelBulkBack,
    bulkTechTarget: bulk.bulkTechTarget,
    setBulkTechTarget: bulk.setBulkTechTarget,
    bulkPriorityTarget: bulk.bulkPriorityTarget,
    setBulkPriorityTarget: bulk.setBulkPriorityTarget,
    bulkDoctorTarget: bulk.bulkDoctorTarget,
    setBulkDoctorTarget: bulk.setBulkDoctorTarget,
    toggleSelect: bulk.toggleSelect,
    toggleSelectAllPage: bulk.toggleSelectAllPage,
    handleBulkAdvance: bulk.handleBulkAdvance,
    handleBulkAssign: bulk.handleBulkAssign,
    handleBulkPriority: bulk.handleBulkPriority,
    handleBulkTrash: bulk.handleBulkTrash,
    handleBulkRestore: bulk.handleBulkRestore,
    handleBulkTransferDoctor: bulk.handleBulkTransferDoctor,
    // Delegated from actions
    actionBusyId: actions.actionBusyId,
    uploadingId: actions.uploadingId,
    handleExportCasesExcel: actions.handleExportCasesExcel,
    handlePrintCasesList,
    printBusy,
    handleSaved: actions.handleSaved,
    handleTrashCase: actions.handleTrashCase,
    handleRestoreCase: actions.handleRestoreCase,
    handlePermanentDelete: actions.handlePermanentDelete,
    handleUpload: actions.handleUpload,
    handlePrintPanLabel: actions.handlePrintPanLabel,
    handlePrintWorkOrder: actions.handlePrintWorkOrder,
    isCaseOverdue: actions.isCaseOverdue,
    getDaysOverdue: actions.getDaysOverdue,
  };
}

export default useDentalCases;
