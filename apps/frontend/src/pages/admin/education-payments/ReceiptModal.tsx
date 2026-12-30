import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Printer, RefreshCw } from "lucide-react";
import { fetchReceipt } from "./api";
import { formatDateTime, money } from "./shared";
import { PAYMENT_METHOD_LABELS } from "./types";
import type { ReceiptPayload } from "./types";
import { FormSheet } from "../education-management/forms/FormSheet";
import { BTN_PRIMARY_CLS, BTN_SECONDARY_CLS } from "../education-management/forms/fieldStyles";

interface Props {
  paymentId: string;
  onClose: () => void;
}

const ReceiptModal: React.FC<Props> = ({ paymentId, onClose }) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language === "en";
  const [data, setData] = useState<ReceiptPayload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchReceipt(paymentId)
      .then((payload) => alive && setData(payload))
      .catch((e) => alive && setError(e.message || (isEn ? "Failed to load receipt" : "فشل تحميل الإيصال")));
    return () => {
      alive = false;
    };
  }, [paymentId, isEn]);

  const print = () => window.print();

  const footer = (
    <div className="edu-receipt-no-print flex items-center justify-end gap-2">
      <button type="button" onClick={onClose} className={BTN_SECONDARY_CLS}>
        {isEn ? "Close" : "إغلاق"}
      </button>
      <button type="button" onClick={print} disabled={!data} className={BTN_PRIMARY_CLS}>
        <Printer className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{isEn ? "Print" : "طباعة"}</span>
      </button>
    </div>
  );

  return (
    <FormSheet title={isEn ? "Payment receipt" : "إيصال دفع"} onClose={onClose} footer={footer} isEn={isEn}>
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .edu-receipt-print, .edu-receipt-print * { visibility: visible !important; }
          .edu-receipt-print { position: fixed; inset: 0; margin: 0 auto; width: 100%; max-width: 420px; padding: 24px; background: white; color: black; }
          .edu-receipt-no-print { display: none !important; }
        }
      `}</style>
      {error ? (
        <p role="alert" className="p-6 text-center text-xs text-destructive">{error}</p>
      ) : !data ? (
        <div className="flex items-center justify-center p-10">
          <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
        </div>
      ) : (
        <div className="edu-receipt-print mx-auto w-full max-w-md space-y-4 p-1 text-foreground">
          <div className="space-y-1 border-b border-border pb-3 text-center">
            <p className="text-base font-bold">{data.company?.name || (isEn ? "Education Center" : "المركز التعليمي")}</p>
            {data.company?.phone ? <p className="font-mono text-[11px] tabular-nums" dir="ltr">{data.company.phone}</p> : null}
            {data.company?.address ? <p className="text-[11px]">{data.company.address}</p> : null}
            <p className="pt-1 text-xs font-semibold">{isEn ? "Payment receipt" : "إيصال تحصيل رسوم"}</p>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Receipt no." : "رقم الإيصال"}</span>
              <span className="font-mono font-semibold tabular-nums" dir="ltr">
                {data.payment.receiptNumber || data.payment.paymentNumber}
              </span>
            </div>
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Date" : "التاريخ"}</span>
              <span className="font-mono tabular-nums" dir="ltr">{formatDateTime(data.payment.paidAt)}</span>
            </div>
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Student" : "الطالب"}</span>
              <span className="font-semibold">
                {data.payment.studentName || `${data.student?.firstName || ""} ${data.student?.lastName || ""}`.trim() || "…"}
              </span>
            </div>
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Student code" : "كود الطالب"}</span>
              <span className="font-mono tabular-nums" dir="ltr">{data.student?.code || "…"}</span>
            </div>
            {data.package ? (
              <div className="col-span-2 min-w-0 break-words">
                <span className="block text-muted-foreground">{isEn ? "Package" : "الباقة"}</span>
                <span className="font-semibold">{data.package.name}</span>
                {data.package.hoursCount ? (
                  <span className="text-muted-foreground">
                    {" "}- <span className="font-mono tabular-nums">{data.package.hoursCount}</span> {isEn ? "hours" : "ساعة"}
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Method" : "طريقة الدفع"}</span>
              <span>{isEn ? PAYMENT_METHOD_LABELS[data.payment.method]?.en || data.payment.method : PAYMENT_METHOD_LABELS[data.payment.method]?.ar || data.payment.method}</span>
            </div>
            <div className="min-w-0 break-words">
              <span className="block text-muted-foreground">{isEn ? "Cashier" : "الكاشير"}</span>
              <span>{data.payment.cashierName || "…"}</span>
            </div>
          </div>

          <div className="flex items-center justify-between border-y border-border py-2">
            <span className="text-xs font-semibold">{isEn ? "Amount paid" : "المبلغ المحصل"}</span>
            <span className="text-base font-bold">
              <span className="font-mono tabular-nums">{money(data.payment.amount)}</span> {isEn ? "EGP" : "ج.م"}
            </span>
          </div>

          {data.payment.status === "REVERSED" ? (
            <p className="text-center text-[11px] font-bold text-destructive">
              {isEn ? "REVERSED" : "ملغاة"}
              {data.payment.reversalReason ? ` - ${data.payment.reversalReason}` : ""}
            </p>
          ) : null}

          {data.payment.notes ? <p className="break-words text-[11px] text-muted-foreground">{data.payment.notes}</p> : null}

          <div className="flex items-end justify-between pt-6 text-[10px] text-muted-foreground">
            <span>{isEn ? "Cashier signature" : "توقيع الكاشير"}</span>
            <span>{isEn ? "Center stamp" : "ختم المركز"}</span>
          </div>
        </div>
      )}
    </FormSheet>
  );
};

export default ReceiptModal;
