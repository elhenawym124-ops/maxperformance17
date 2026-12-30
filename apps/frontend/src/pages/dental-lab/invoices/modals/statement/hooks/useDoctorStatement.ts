import { useState, useCallback, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  fetchDoctorStatement,
  fetchDoctorStatementPdf,
  type DentalInvoice,
  type DentalLabDoctor,
  type DoctorStatement,
} from "../../../../shared";
import { shareStatementWhatsApp } from "../../../types/dentalInvoicesTypes";
import { chooseRows, type DeliveryChoice } from "../../../utils/deliveryChoice";
import { downloadInvoicesSheet, getInvoicesSheetRows } from "../../../utils/exportInvoicesSheet";
import { fetchUninvoicedCases } from "../../../utils/uninvoicedCases";

interface UseDoctorStatementOptions {
  doctor: DentalLabDoctor;
}

export function useDoctorStatement({ doctor }: UseDoctorStatementOptions) {
  const [statement, setStatement] = useState<DoctorStatement | null>(null);
  const [loading, setLoading] = useState(true);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tab, setTab] = useState<"invoices" | "cases">("invoices");
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [delivery, setDelivery] = useState<DeliveryChoice>("");
  const [uninvoiced, setUninvoiced] = useState<DentalInvoice[] | null>(null);

  const loadStatement = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchDoctorStatement({
        doctorId: doctor.id,
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(to).toISOString() : undefined,
      });
      setStatement(data);
    } catch {
      toast.error("فشل جلب كشف الحساب");
    } finally {
      setLoading(false);
    }
  }, [doctor.id, from, to]);

  useEffect(() => {
    loadStatement();
  }, [loadStatement]);

  // Cases with no invoice yet are only needed once a delivery choice is made
  const needsUninvoiced = delivery !== "";
  useEffect(() => {
    if (!needsUninvoiced) return;
    let current = true;
    setUninvoiced(null);
    fetchUninvoicedCases({ doctorId: doctor.id, from: from || undefined, to: to || undefined })
      .then((cases) => current && setUninvoiced(cases))
      .catch(() => {
        if (!current) return;
        toast.error("فشل جلب الحالات اللي ملهاش فواتير");
        setDelivery("");
      });
    return () => {
      current = false;
    };
  }, [needsUninvoiced, doctor.id, from, to]);

  const sheetRows = useMemo(
    () =>
      chooseRows(
        getInvoicesSheetRows([...(statement?.invoices || []), ...((needsUninvoiced && uninvoiced) || [])]),
        delivery
      ),
    [statement?.invoices, uninvoiced, needsUninvoiced, delivery]
  );

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const handleDownloadPdf = useCallback(async () => {
    setDownloadingPdf(true);
    try {
      const blob = await fetchDoctorStatementPdf({
        doctorId: doctor.id,
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(to).toISOString() : undefined,
        delivery: delivery || undefined,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const safeName = (doctor.name || "doctor").replace(/\s+/g, "_");
      a.download = `كشف_حساب_${safeName}_${new Date().toISOString().split("T")[0]}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success("تم تنزيل ملف كشف الحساب الرسمي بنجاح");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "فشل تنزيل ملف PDF");
    } finally {
      setDownloadingPdf(false);
    }
  }, [doctor.id, doctor.name, from, to, delivery]);

  const loadingUninvoiced = needsUninvoiced && !uninvoiced;
  const handleExportStatementExcel = useCallback(() => {
    if (loadingUninvoiced) return;
    if (sheetRows.length === 0) {
      toast.error(delivery ? "لا توجد حالات لتصديرها في هذه الفترة" : "لا توجد فواتير لتصديرها في هذه الفترة");
      return;
    }
    downloadInvoicesSheet(
      sheetRows,
      `كشف_حساب_${(doctor.name || "doctor").replace(/\s+/g, "_")}_${new Date().toISOString().split("T")[0]}.xlsx`,
      delivery
    );
    toast.success("تم تصدير كشف الحساب إلى Excel بنجاح");
  }, [loadingUninvoiced, sheetRows, delivery, doctor.name]);

  const handleShareWhatsApp = useCallback(() => {
    shareStatementWhatsApp(doctor.name, doctor.phone, statement?.totals || {});
  }, [doctor.name, doctor.phone, statement?.totals]);

  const handleClearDates = useCallback(() => {
    setFrom("");
    setTo("");
  }, []);

  return {
    statement,
    loading: loading || loadingUninvoiced,
    delivery,
    setDelivery,
    sheetRows,
    from,
    setFrom,
    to,
    setTo,
    tab,
    setTab,
    downloadingPdf,
    handlePrint,
    handleDownloadPdf,
    handleExportStatementExcel,
    handleShareWhatsApp,
    handleClearDates,
    reload: loadStatement,
  };
}
