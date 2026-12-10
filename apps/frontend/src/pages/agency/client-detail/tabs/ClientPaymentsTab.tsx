import React from "react";
import { Plus } from "lucide-react";
import { Button } from "../../../../components/ui/button";
import { formatDayMonth, formatNumber } from "../../dashboard/money";
import { AGENCY_CURRENCY } from "../useAgencyClientDetail";
import { AgencyPayment } from "../../dashboard/types";
import { ConfirmDelete } from "../ConfirmDelete";

interface Props {
  currency?: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: string;
  payments: AgencyPayment[];
  onAdd: () => void;
  onDelete: (paymentId: string) => void;
}

const METHOD_LABEL: Record<string, string> = {
  CASH: "نقدي",
  BANK: "تحويل بنكي",
  WALLET: "محفظة",
  OTHER: "أخرى",
};

export const ClientPaymentsTab: React.FC<Props> = ({
  currency = AGENCY_CURRENCY,
  totalAmount,
  paidAmount,
  remainingAmount,
  paymentStatus,
  payments,
  onAdd,
  onDelete,
}) => {
  const rate = totalAmount > 0 ? Math.min(100, Math.round((paidAmount / totalAmount) * 100)) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[14px] font-bold text-foreground">التحصيل والمدفوعات</h2>
        <Button size="sm" className="h-8 px-2.5 text-[12px] font-bold" onClick={onAdd}>
          <Plus className="me-1 size-3.5" />
          تسجيل دفعة
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-border/70 bg-border/70">
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">إجمالي الشهر</p>
          <p className="mt-0.5 text-[15px] font-bold tabular-nums">{formatNumber(totalAmount)}</p>
        </div>
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">محصّل</p>
          <p className="mt-0.5 text-[15px] font-bold tabular-nums text-success">{formatNumber(paidAmount)}</p>
        </div>
        <div className="bg-card px-3 py-2.5">
          <p className="text-[12px] text-muted-foreground">متبقي</p>
          <p className={`mt-0.5 text-[15px] font-bold tabular-nums ${remainingAmount > 0 ? "text-warning" : "text-success"}`}>
            {formatNumber(remainingAmount)}
          </p>
        </div>
      </div>

      <div className="space-y-1.5 rounded-lg border border-border/70 bg-card px-3 py-2.5">
        <div className="flex items-center justify-between text-[12px]">
          <span className="text-muted-foreground">نسبة التحصيل</span>
          <span
            className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              paymentStatus === "paid"
                ? "bg-success/10 text-success"
                : paymentStatus === "partial"
                  ? "bg-warning/10 text-warning"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {paymentStatus === "paid" ? "مدفوعة" : paymentStatus === "partial" ? "مدفوعة جزئياً" : "غير مدفوعة"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div className={`h-full rounded-full ${rate >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${rate}%` }} />
          </div>
          <span className="text-[12px] font-bold tabular-nums">{rate}%</span>
        </div>
      </div>

      <section className="space-y-2">
        <h3 className="text-[13px] font-bold text-foreground">المدفوعات ({payments.length})</h3>
        {payments.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/70 px-3 py-6 text-center text-[12px] text-muted-foreground">
            مفيش دفعات مسجلة في الشهر ده
          </p>
        ) : (
          <div className="divide-y divide-border/70 rounded-lg border border-border/70 bg-card">
            {payments.map((payment) => (
              <div key={payment.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]">
                <span className="min-w-0">
                  <span className="tabular-nums text-[13px] font-bold text-foreground">{formatNumber(payment.amount)}</span>
                  <span className="ms-1 text-[12px] text-muted-foreground">{currency}</span>
                  <span className="mx-1.5 text-border">·</span>
                  <span className="text-muted-foreground">{METHOD_LABEL[String(payment.method)] || payment.method}</span>
                  {payment.kind === "ADVANCE" && (
                    <span className="ms-1.5 rounded-full bg-primary/10 px-1.5 text-[12px] font-semibold text-primary">مقدمة</span>
                  )}
                  {payment.treasuryStatus === "POSTED" && (
                    <span className="ms-1.5 rounded-full bg-success/10 px-1.5 text-[12px] font-semibold text-success">في الخزينة</span>
                  )}
                  {payment.treasuryStatus === "PENDING_CONFIRM" && (
                    <span className="ms-1.5 rounded-full bg-warning/10 px-1.5 text-[12px] font-semibold text-warning">
                      بانتظار الترحيل
                    </span>
                  )}
                </span>
                <span className="shrink-0 tabular-nums text-[12px] text-muted-foreground">
                  {formatDayMonth(payment.date || payment.createdAt)}
                </span>
                <ConfirmDelete label={`حذف دفعة ${payment.amount}`} onConfirm={() => onDelete(payment.id)} />
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
