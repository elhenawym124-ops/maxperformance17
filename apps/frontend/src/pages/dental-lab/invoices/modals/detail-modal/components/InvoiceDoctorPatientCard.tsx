import { Clock, Sparkles } from "lucide-react";
import type { DentalInvoice } from "../../../../shared";
import { fmtDate } from "../../../../shared";
import type { ConsolidatedData } from "../types";

interface InvoiceDoctorPatientCardProps {
  invoice: DentalInvoice;
  consolidatedData: ConsolidatedData | null;
  casesCount: number;
  totalUnits: number;
}

export function InvoiceDoctorPatientCard({
  invoice,
  consolidatedData,
  casesCount,
  totalUnits,
}: InvoiceDoctorPatientCardProps) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-muted dark:bg-muted rounded-xl border dark:border-border">
      <div>
        <span className="text-muted-foreground block mb-0.5">بيانات الطبيب</span>
        <p className="text-sm font-bold text-foreground">{invoice.doctorName || "…"}</p>
        {invoice.doctor?.clinicName && <p className="text-muted-foreground mt-0.5">{invoice.doctor.clinicName}</p>}
        {invoice.doctor?.phone && <p className="text-muted-foreground mt-0.5 font-mono">{invoice.doctor.phone}</p>}
      </div>
      <div>
        <span className="text-muted-foreground block mb-0.5">
          {consolidatedData ? "نوع المطالبة" : "بيانات المريض والحالة"}
        </span>
        {consolidatedData ? (
          <div>
            <span className="inline-flex items-center gap-1.5 font-bold text-sm text-primary dark:text-primary">
              <Sparkles className="w-4 h-4 text-primary" />
              فاتورة شهرية مجمعة ({casesCount} حالة)
            </span>
            <p className="text-xs text-muted-foreground mt-0.5">
              إجمالي الوحدات:{" "}
              <strong className="text-foreground dark:text-muted-foreground font-mono">{totalUnits} وحدة</strong>
            </p>
          </div>
        ) : (
          <>
            <p className="text-sm font-bold text-foreground">
              {invoice.patientName || invoice.case?.patientName || "…"}
            </p>
            {invoice.case?.caseNumber && (
              <p className="text-primary dark:text-primary font-semibold mt-0.5 font-mono">
                حالة رقم: {invoice.case.caseNumber}
              </p>
            )}
          </>
        )}
        {invoice.dueDate && (
          <p className="text-warning-foreground dark:text-warning mt-1 flex items-center gap-1">
            <Clock className="w-3 h-3" /> استحقاق: {fmtDate(invoice.dueDate)}
          </p>
        )}
      </div>
    </div>
  );
}
