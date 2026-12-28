import React from "react";
import { FileDown, Printer, RotateCcw, Send } from "lucide-react";
import { toast } from "sonner";
import { downloadPaymentPdf, sendPaymentReceipt } from "./api";
import { StatusPill, formatDate, formatDateTime, money } from "./shared";
import { PAYMENT_METHOD_LABELS, SOURCE_LABELS } from "./types";
import type { EducationPayment } from "./types";

export interface PaymentsLedgerListProps {
  items: EducationPayment[];
  isEn: boolean;
  onOpenReceipt: (id: string) => void;
  onStartReverse: (payment: EducationPayment) => void;
}

const sendReceipt = async (payment: EducationPayment, isEn: boolean) => {
  try {
    const result = await sendPaymentReceipt(payment.id);
    toast.success(
      result.sent
        ? isEn
          ? `Receipt sent to ${result.phone}`
          : `تم إرسال الإيصال إلى ${result.phone}`
        : isEn
          ? "Receipt was not delivered"
          : "لم يتم تسليم الإيصال",
    );
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "";
    toast.error(msg || (isEn ? "Failed to send receipt" : "فشل إرسال الإيصال"));
  }
};

const downloadPdf = (payment: EducationPayment, isEn: boolean) => {
  downloadPaymentPdf(payment.id, payment.paymentNumber).catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : "";
    toast.error(msg || (isEn ? "Failed to download PDF" : "فشل تحميل PDF"));
  });
};

const renderStatusPill = (payment: EducationPayment, isEn: boolean) => {
  if (payment.status === "REVERSED") {
    return (
      <div className="space-y-0.5">
        <StatusPill tone="danger">{isEn ? "Reversed" : "ملغاة"}</StatusPill>
        {payment.reversalReason ? (
          <p className="max-w-[140px] truncate text-[10px] text-muted-foreground" title={payment.reversalReason}>
            {payment.reversalReason}
          </p>
        ) : null}
      </div>
    );
  }
  if (payment.status === "PARTIALLY_REVERSED") {
    return <StatusPill tone="warning">{isEn ? "Partially reversed" : "ملغاة جزئياً"}</StatusPill>;
  }
  return <StatusPill tone="success">{isEn ? "Completed" : "محصلة"}</StatusPill>;
};

export const PaymentsLedgerList: React.FC<PaymentsLedgerListProps> = ({
  items,
  isEn,
  onOpenReceipt,
  onStartReverse,
}) => {
  const currency = isEn ? "EGP" : "ج.م";

  return (
    <>
      <div className="divide-y divide-border/70 sm:hidden">
        {items.map((payment) => {
          const fullyReversed = payment.status === "REVERSED";
          const sourceLabel = SOURCE_LABELS[payment.source || "ADMIN"];
          const methodLabel = isEn
            ? PAYMENT_METHOD_LABELS[payment.method]?.en || payment.method
            : PAYMENT_METHOD_LABELS[payment.method]?.ar || payment.method;

          return (
            <div key={payment.id} className="space-y-2 px-3 py-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-foreground">{payment.studentName || "…"}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
                    <span className="font-mono tabular-nums">{payment.paymentNumber}</span>
                    <span>{sourceLabel ? (isEn ? sourceLabel.en : sourceLabel.ar) : payment.source || "…"}</span>
                    {payment.reference ? <span className="font-mono tabular-nums">{payment.reference}</span> : null}
                  </div>
                </div>
                {renderStatusPill(payment, isEn)}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="text-muted-foreground">
                  <span className="font-mono tabular-nums" dir="ltr">
                    {formatDate(payment.paidAt)}
                  </span>
                  {" · "}
                  <span>{methodLabel}</span>
                  {payment.cashierName ? <span> · {payment.cashierName}</span> : null}
                </div>
                <div className="text-end">
                  <span className="font-mono font-bold tabular-nums text-foreground">{money(payment.amount)}</span>{" "}
                  <span className="text-muted-foreground">{currency}</span>
                  {Number(payment.reversedAmount || 0) > 0 ? (
                    <span className="block text-[10px] font-normal text-destructive">
                      {isEn ? "reversed" : "ملغى"}:{" "}
                      <span className="font-mono tabular-nums">{money(payment.reversedAmount)}</span>
                    </span>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenReceipt(payment.id)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-2.5 py-1 text-[11px] font-semibold text-foreground transition-colors hover:bg-muted"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Receipt" : "إيصال"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadPdf(payment, isEn)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md border border-primary/20 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary transition-colors hover:bg-primary/20"
                >
                  <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() => void sendReceipt(payment, isEn)}
                  className="inline-flex min-h-9 items-center gap-1 rounded-md border border-success/20 bg-success/10 px-2.5 py-1 text-[11px] font-semibold text-success transition-colors hover:bg-success/20"
                >
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                  {isEn ? "Send" : "إرسال"}
                </button>
                {!fullyReversed ? (
                  <button
                    type="button"
                    onClick={() => onStartReverse(payment)}
                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-destructive/20 bg-destructive/10 px-2.5 py-1 text-[11px] font-semibold text-destructive transition-colors hover:bg-destructive/20"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {isEn ? "Reverse" : "إلغاء"}
                  </button>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[860px] text-xs">
          <thead className="bg-muted/40 text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Receipt" : "الإيصال"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Student" : "الطالب"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Amount" : "المبلغ"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Method" : "الطريقة"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Date" : "التاريخ"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Cashier" : "الكاشير"}</th>
              <th className="px-3 py-2.5 text-start font-medium">{isEn ? "Status" : "الحالة"}</th>
              <th className="px-3 py-2.5 text-end font-medium">{isEn ? "Actions" : "إجراءات"}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {items.map((payment) => {
              const fullyReversed = payment.status === "REVERSED";
              const sourceLabel = SOURCE_LABELS[payment.source || "ADMIN"];
              const methodLabel = isEn
                ? PAYMENT_METHOD_LABELS[payment.method]?.en || payment.method
                : PAYMENT_METHOD_LABELS[payment.method]?.ar || payment.method;

              return (
                <tr key={payment.id} className="transition-colors hover:bg-muted/20">
                  <td className="px-3 py-2.5">
                    <div className="font-mono text-[11px] tabular-nums text-foreground">{payment.paymentNumber}</div>
                    <div className="text-[10px] text-muted-foreground">
                      {sourceLabel ? (isEn ? sourceLabel.en : sourceLabel.ar) : payment.source || "…"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-medium text-foreground">{payment.studentName || "…"}</div>
                    {payment.reference ? (
                      <div className="font-mono text-[10px] tabular-nums text-muted-foreground">{payment.reference}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-mono font-semibold tabular-nums text-foreground">{money(payment.amount)}</span>
                    {Number(payment.reversedAmount || 0) > 0 ? (
                      <span className="block text-[10px] font-normal text-destructive">
                        {isEn ? "reversed" : "ملغى"}:{" "}
                        <span className="font-mono tabular-nums">{money(payment.reversedAmount)}</span>
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5">{methodLabel}</td>
                  <td className="px-3 py-2.5 font-mono tabular-nums text-muted-foreground">
                    <span dir="ltr">{formatDateTime(payment.paidAt)}</span>
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">{payment.cashierName || "…"}</td>
                  <td className="px-3 py-2.5">{renderStatusPill(payment, isEn)}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenReceipt(payment.id)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        aria-label={isEn ? "Receipt" : "إيصال"}
                        title={isEn ? "Receipt" : "إيصال"}
                      >
                        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadPdf(payment, isEn)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                        aria-label={isEn ? "Download PDF" : "تحميل PDF"}
                        title={isEn ? "Download PDF" : "تحميل PDF"}
                      >
                        <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void sendReceipt(payment, isEn)}
                        className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-success/10 hover:text-success"
                        aria-label={isEn ? "Send receipt on WhatsApp" : "إرسال الإيصال واتساب"}
                        title={isEn ? "Send receipt on WhatsApp" : "إرسال الإيصال واتساب"}
                      >
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      {!fullyReversed ? (
                        <button
                          type="button"
                          onClick={() => onStartReverse(payment)}
                          className="rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          aria-label={isEn ? "Reverse" : "إلغاء الدفعة"}
                          title={isEn ? "Reverse" : "إلغاء الدفعة"}
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
