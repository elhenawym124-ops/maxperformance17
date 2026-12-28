import { useTranslation } from "react-i18next";
import { AlertCircle, CheckCircle2, Clock } from "lucide-react";

export interface TeacherPaymentRow {
  id: string;
  teacherId: string;
  teacher?: { name: string };
  periodFrom: string;
  periodTo: string;
  totalSessions: number;
  totalHours: number;
  hourlyRate: number;
  grossAmount: number;
  deductions: number;
  netAmount: number;
  status: string;
  paidAt?: string;
  notes?: string;
}

export interface EducationTeacherPaymentsMobileListProps {
  payments: TeacherPaymentRow[];
  isEn: boolean;
  onMarkPaid: (id: string) => void;
  onCancel: (id: string) => void;
}

export function EducationTeacherPaymentsMobileList({
  payments,
  isEn,
  onMarkPaid,
  onCancel,
}: EducationTeacherPaymentsMobileListProps) {
  const { t } = useTranslation();
  const locale = isEn ? "en-US" : "ar-EG";
  const egp = t("education.common.egp", isEn ? "EGP" : "ج.م");

  return (
    <div className="divide-y divide-border/70 sm:hidden">
      {payments.map((p) => {
        const isPaid = p.status === "PAID";
        const isPending = p.status === "PENDING";

        return (
          <div key={p.id} className="space-y-2.5 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">
                  {p.teacher?.name || "…"}
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
                  {new Date(p.periodFrom).toLocaleDateString(locale)} - {new Date(p.periodTo).toLocaleDateString(locale)}
                </div>
              </div>
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                  isPaid
                    ? "border-success/20 bg-success/10 text-success"
                    : isPending
                    ? "border-warning/20 bg-warning/10 text-warning"
                    : "border-destructive/20 bg-destructive/10 text-destructive"
                }`}
              >
                {isPaid ? (
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                ) : isPending ? (
                  <Clock className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-3 w-3" aria-hidden="true" />
                )}
                {isPaid
                  ? t("education.payments.paid", isEn ? "Paid" : "مدفوع")
                  : isPending
                  ? t("education.payments.pending", isEn ? "Pending" : "معلق")
                  : t("education.payments.cancelled", isEn ? "Cancelled" : "ملغي")}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <div className="text-[11px] text-muted-foreground">
                  {t("education.payments.colSessions", isEn ? "Sessions" : "الحصص")}
                </div>
                <div className="font-mono font-medium tabular-nums text-foreground">{p.totalSessions}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">
                  {t("education.payments.colHours", isEn ? "Hours" : "الساعات")}
                </div>
                <div className="font-mono font-medium tabular-nums text-foreground">{p.totalHours}</div>
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground">
                  {t("education.payments.colNet", isEn ? "Net due" : "الصافي")}
                </div>
                <div className="font-bold text-foreground">
                  <span className="font-mono tabular-nums">{p.netAmount}</span> {egp}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
              <span>
                {t("education.payments.colGross", isEn ? "Gross" : "الإجمالي")}:{" "}
                <span className="font-mono font-medium tabular-nums text-foreground">{p.grossAmount}</span> {egp}
              </span>
              {p.deductions > 0 ? (
                <span className="text-destructive">
                  {t("education.payments.colDeductions", isEn ? "Deductions" : "الخصومات")}:{" "}
                  <span className="font-mono tabular-nums">-{p.deductions}</span> {egp}
                </span>
              ) : null}
            </div>

            {isPaid || isPending ? (
              <div className="flex items-center justify-end gap-2 pt-1">
                {isPending ? (
                  <button
                    type="button"
                    onClick={() => onMarkPaid(p.id)}
                    className="inline-flex h-10 items-center gap-1 rounded-lg border border-success/20 bg-success/10 px-3 text-xs font-medium text-success transition-colors hover:bg-success/20"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t("education.payments.confirmPayment", isEn ? "Confirm payment" : "تأكيد الدفع")}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => onCancel(p.id)}
                  className="inline-flex h-10 items-center gap-1 rounded-lg bg-destructive/10 px-3 text-xs font-medium text-destructive transition-colors hover:bg-destructive/20"
                >
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Cancel" : "إلغاء"}
                </button>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
