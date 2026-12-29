import React from "react";
import {
  Banknote,
  CalendarClock,
  FileSpreadsheet,
  MessageCircle,
  User,
} from "lucide-react";
import type { DentalLabDoctor } from "../../../../shared";
import { fmtMoney } from "../../../../shared";
import { shareStatementWhatsApp } from "../../../types/dentalInvoicesTypes";
import type { ActiveDoctorStats } from "../types";

export interface DentalInvoicesDoctorSelectorProps {
  selectedDoctorId: string;
  onSelectDoctorId: (id: string) => void;
  doctors: DentalLabDoctor[];
  activeDoctor: DentalLabDoctor | null;
  activeDoctorStats: ActiveDoctorStats | null;
  onOpenStatement: (doctor: DentalLabDoctor) => void;
  onOpenSettlement: (doctorId?: string) => void;
  onBulkPayment: (doctor: DentalLabDoctor) => void;
  dateFrom: string;
  dateTo: string;
}

export const DentalInvoicesDoctorSelector: React.FC<DentalInvoicesDoctorSelectorProps> = ({
  selectedDoctorId,
  onSelectDoctorId,
  doctors,
  activeDoctor,
  activeDoctorStats,
  onOpenStatement,
  onOpenSettlement,
  onBulkPayment,
  dateFrom,
  dateTo,
}) => {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2 flex-1 min-w-[240px]">
        <User className="w-4 h-4 text-primary shrink-0" />
        <label
          htmlFor="doctor-account-select"
          className="text-xs font-bold text-foreground whitespace-nowrap"
        >
          حساب الطبيب:
        </label>
        <select
          id="doctor-account-select"
          className="flex-1 border dark:border-border rounded-lg px-3 py-1.5 text-xs sm:text-sm dark:bg-muted dark:text-muted-foreground focus:ring-2 focus:ring-primary"
          value={selectedDoctorId}
          onChange={(e) => onSelectDoctorId(e.target.value)}
        >
          <option value="">-- جميع الأطباء (عرض شامل) --</option>
          {doctors.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name} {d.clinicName ? `(${d.clinicName})` : ""}{" "}
              {d.outstanding ? `- متبقي: ${fmtMoney(d.outstanding)} ج.م` : ""}
            </option>
          ))}
        </select>
      </div>

      {activeDoctor && (
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenStatement(activeDoctor)}
            className="px-3 py-1.5 bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary border border-primary dark:border-primary rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:bg-primary/20 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>كشف حساب الطبيب</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenSettlement(activeDoctor.id)}
            className="px-3 py-1.5 bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary border border-primary dark:border-primary rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:bg-primary/20 transition-colors"
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>تقفيل الشهر</span>
          </button>
          <button
            type="button"
            onClick={() => onBulkPayment(activeDoctor)}
            className="px-3 py-1.5 bg-success/10 text-success dark:bg-success/15 dark:text-success border border-success dark:border-success rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:bg-success/20 transition-colors"
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>تحصيل دفعة</span>
          </button>
          {activeDoctor.phone && (
            <button
              type="button"
              onClick={() =>
                shareStatementWhatsApp(activeDoctor.name, activeDoctor.phone, {
                  invoiced: activeDoctorStats?.totalBilled,
                  paid: activeDoctorStats?.totalPaid,
                  remaining: activeDoctorStats?.outstanding,
                  cases: activeDoctorStats?.invoicesCount,
                }, { from: dateFrom, to: dateTo })
              }
              className="px-3 py-1.5 bg-success/10 text-success dark:bg-success/15 dark:text-success border border-success dark:border-success rounded-lg text-xs font-semibold flex items-center gap-1.5 hover:bg-success/20 transition-colors"
              title="مراسلة الطبيب عبر واتساب"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>واتساب</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
