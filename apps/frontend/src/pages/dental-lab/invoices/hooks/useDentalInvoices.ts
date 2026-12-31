import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import type {
  DentalInvoice,
  DentalLabCase,
  DentalLabDoctor,
  UninvoicedSummaryResult,
} from "../../shared";
import {
  fetchCases,
  fetchDoctors,
  fetchInvoices,
  fetchUninvoicedSummary,
  voidInvoice,
} from "../../shared";
import { labToday } from "../../cairoDate";
import { useDateRangeParams } from "../../hooks/useDateRangeParams";
import type { InvoicesDatePreset } from "../components/filter-bar/types";
import { chooseRows, type DeliveryChoice } from "../utils/deliveryChoice";
import { downloadInvoicesSheet, getInvoicesPageRows } from "../utils/exportInvoicesSheet";
import { fetchUninvoicedCases } from "../utils/uninvoicedCases";

/** First and last day of a month, counted from this one (0 = this month, -1 = the previous) */
const monthRange = (offset: number): [string, string] => {
  const now = labToday();
  const day = (d: Date) => d.toLocaleDateString("en-CA");
  return [
    day(new Date(now.getFullYear(), now.getMonth() + offset, 1)),
    day(new Date(now.getFullYear(), now.getMonth() + offset + 1, 0)),
  ];
};

export function useDentalInvoices() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<DentalInvoice[]>([]);
  const [fetchedCount, setFetchedCount] = useState<number | null>(null);
  const [cases, setCases] = useState<DentalLabCase[]>([]);
  const [doctors, setDoctors] = useState<DentalLabDoctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters & selection
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const { dateFrom, dateTo, setDateRange } = useDateRangeParams();
  const lastRequest = useRef(0);
  const [searchQuery, setSearchQuery] = useState("");
  const [excelDelivery, setExcelDelivery] = useState<DeliveryChoice>("");

  // Modals state
  const [createOpen, setCreateOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [uninvoicedSummary, setUninvoicedSummary] = useState<UninvoicedSummaryResult | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<DentalInvoice | null>(null);
  const [cancelPaymentInvoice, setCancelPaymentInvoice] = useState<DentalInvoice | null>(null);
  const [detailInvoice, setDetailInvoice] = useState<DentalInvoice | null>(null);
  const [statementDoctor, setStatementDoctor] = useState<DentalLabDoctor | null>(null);
  const [bulkPaymentDoctor, setBulkPaymentDoctor] = useState<DentalLabDoctor | null>(null);
  const [settlementOpen, setSettlementOpen] = useState(false);
  const [settlementDoctorId, setSettlementDoctorId] = useState<string>("");

  // The month buttons fill the from/to dates, so there is only one period
  const isMonth = (offset: number) => monthRange(offset).join() === [dateFrom, dateTo].join();
  const datePreset: InvoicesDatePreset =
    !dateFrom && !dateTo ? "ALL" : isMonth(0) ? "THIS_MONTH" : isMonth(-1) ? "LAST_MONTH" : "CUSTOM";
  const setDatePreset = (preset: InvoicesDatePreset) =>
    preset === "ALL" ? setDateRange("", "") : setDateRange(...monthRange(preset === "LAST_MONTH" ? -1 : 0));

  const refresh = useCallback(
    async (opts?: { silent?: boolean }) => {
      const request = ++lastRequest.current;
      try {
        const [invs, cs, docs, uninv] = await Promise.all([
          // جلب كل الصفحات - الافتراضي في الباكند 50 فاتورة فقط والباقي كان بيبقى غير ظاهر
          (async () => {
            const base = {
              doctorId: selectedDoctorId || undefined,
              status: statusFilter !== "ALL" ? statusFilter : undefined,
              search: searchQuery.trim() || undefined,
              from: dateFrom || undefined,
              to: dateTo || undefined,
            };
            const PAGE_SIZE = 200;
            const MAX_PAGES = 15;
            let acc: DentalInvoice[] = [];
            for (let page = 1; page <= MAX_PAGES; page++) {
              const chunk = await fetchInvoices({ ...base, page, limit: PAGE_SIZE });
              acc = acc.concat(chunk);
              if (chunk.length < PAGE_SIZE) break;
            }
            return acc;
          })(),
          fetchCases({ limit: 100 }),
          fetchDoctors(),
          fetchUninvoicedSummary().catch(() => null),
        ]);
        // A slower earlier answer must not replace the invoices of the chosen period
        if (request !== lastRequest.current) return;
        setRows(invs);
        setFetchedCount(invs.length);
        setCases(cs.data);
        setDoctors(docs);
        if (uninv) setUninvoicedSummary(uninv);
      } catch (e) {
        if (!opts?.silent && request === lastRequest.current) {
          const msg = e instanceof Error ? e.message : t("dentalLab.common.noData");
          setError(msg);
          toast.error(msg);
        }
      }
    },
    [t, selectedDoctorId, statusFilter, searchQuery, dateFrom, dateTo]
  );

  useEffect(() => {
    let current = true;
    setLoading(true);
    refresh().finally(() => current && setLoading(false));
    return () => {
      current = false;
    };
  }, [refresh]);

  // Selected doctor object & stats
  const activeDoctor = useMemo(() => {
    if (!selectedDoctorId) return null;
    return doctors.find((d) => d.id === selectedDoctorId) || null;
  }, [selectedDoctorId, doctors]);

  const activeDoctorStats = useMemo(() => {
    if (!activeDoctor) return null;
    const docInvoices = rows.filter(
      (r) => r.doctorId === activeDoctor.id || r.doctorName === activeDoctor.name
    );
    const totalBilled = docInvoices.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
    const totalPaid = docInvoices.reduce((sum, r) => sum + (Number(r.paid) || 0), 0);
    const outstanding = Math.max(0, totalBilled - totalPaid);
    const uninvoicedInfo = uninvoicedSummary?.doctors.find((d) => d.doctorId === activeDoctor.id);

    return {
      totalBilled,
      totalPaid,
      outstanding,
      invoicesCount: docInvoices.length,
      uninvoicedCases: uninvoicedInfo?.casesCount ?? 0,
      uninvoicedAmount: uninvoicedInfo?.totalAmount ?? 0,
      creditLimit: activeDoctor.creditLimit || 0,
      creditExceeded:
        (activeDoctor.creditLimit || 0) > 0 && outstanding > (activeDoctor.creditLimit || 0),
    };
  }, [activeDoctor, rows, uninvoicedSummary]);

  const handleExportInvoicesExcel = async () => {
    let uninvoiced: DentalInvoice[] = [];
    // A case with no invoice has nothing paid or cancelled to filter by
    if (excelDelivery && ["ALL", "OPEN"].includes(statusFilter)) {
      try {
        uninvoiced = await fetchUninvoicedCases({
          doctorId: selectedDoctorId || undefined,
          from: dateFrom || undefined,
          to: dateTo || undefined,
        });
      } catch {
        toast.error("فشل جلب الحالات اللي ملهاش فواتير");
        return;
      }
      const query = searchQuery.trim().toLowerCase();
      uninvoiced = uninvoiced.filter((inv) =>
        [inv.doctorName, inv.case?.patientName, inv.case?.caseNumber].some((text) => text?.toLowerCase().includes(query))
      );
    }
    // Newest first, as in the table
    const listed = uninvoiced.length
      ? [...rows, ...uninvoiced].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      : rows;
    const sheetRows = chooseRows(getInvoicesPageRows(listed), excelDelivery);
    if (sheetRows.length === 0) {
      toast.error(excelDelivery ? "لا توجد حالات لتصديرها" : "لا توجد فواتير لتصديرها");
      return;
    }
    downloadInvoicesSheet(
      sheetRows,
      `فواتير_معمل_الأسنان_${new Date().toISOString().split("T")[0]}.xlsx`,
      excelDelivery
    );
    toast.success("تم تصدير ملف إكسيل الفواتير بنجاح");
  };

  const handleVoidInvoice = useCallback(async (inv: DentalInvoice) => {
    const promptReason = window.prompt(
      `تحذير: هل أنت متأكد من إلغاء الفاتورة #${
        inv.invoiceNumber || inv.id.slice(0, 8)
      }؟\nسيتم استبعاد قيمتها بالكامل من كشوف الحسابات والمطالبات.\n\nسبب الإلغاء (اختياري):`
    );
    if (promptReason === null) return;
    try {
      await voidInvoice(inv.id, promptReason || undefined);
      toast.success("تم إلغاء الفاتورة بنجاح واستبعادها من كشوف الحسابات");
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "فشل إلغاء الفاتورة");
    }
  }, [refresh]);

  return {
    rows,
    fetchedCount,
    cases,
    doctors,
    loading,
    error,
    setError,
    selectedDoctorId,
    setSelectedDoctorId,
    statusFilter,
    setStatusFilter,
    datePreset,
    setDatePreset,
    dateFrom,
    dateTo,
    setDateRange,
    searchQuery,
    setSearchQuery,
    excelDelivery,
    setExcelDelivery,
    createOpen,
    setCreateOpen,
    batchOpen,
    setBatchOpen,
    uninvoicedSummary,
    paymentInvoice,
    setPaymentInvoice,
    cancelPaymentInvoice,
    setCancelPaymentInvoice,
    detailInvoice,
    setDetailInvoice,
    statementDoctor,
    setStatementDoctor,
    bulkPaymentDoctor,
    setBulkPaymentDoctor,
    settlementOpen,
    setSettlementOpen,
    settlementDoctorId,
    setSettlementDoctorId,
    activeDoctor,
    activeDoctorStats,
    refresh,
    handleExportInvoicesExcel,
    handleVoidInvoice,
  };
}
