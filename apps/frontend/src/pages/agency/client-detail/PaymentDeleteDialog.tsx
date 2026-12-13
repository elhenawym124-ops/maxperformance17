import React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { formatDayMonth, formatNumber } from "../dashboard/money";
import { AgencyPayment } from "../dashboard/types";
import { PAYMENT_METHOD_LABEL } from "./payments";

interface Props {
  payment: AgencyPayment | null;
  currency: string;
  onCancel: () => void;
  onConfirm: (paymentId: string) => void;
}

/** تأكيد حذف الدفعة بملخصها — حذف مالي، فمش كفاية ضغطتين على أيقونة. */
export const PaymentDeleteDialog: React.FC<Props> = ({ payment, currency, onCancel, onConfirm }) => (
  <AlertDialog
    open={Boolean(payment)}
    onOpenChange={(open) => {
      if (!open) onCancel();
    }}
  >
    <AlertDialogContent dir="rtl">
      <AlertDialogHeader>
        <AlertDialogTitle>حذف الدفعة؟</AlertDialogTitle>
        <AlertDialogDescription>
          {payment && (
            <>
              دفعة{" "}
              <bdi dir="ltr" className="font-bold tabular-nums text-foreground">
                {formatNumber(payment.amount)}
              </bdi>{" "}
              {currency} · {PAYMENT_METHOD_LABEL[String(payment.method)] || payment.method} ·{" "}
              {formatDayMonth(payment.date || payment.createdAt)}
            </>
          )}
          {payment?.treasuryStatus === "POSTED" && (
            <> هذه الدفعة مرحّلة إلى الخزينة، وسيعكس الحذف أثرها هناك.</>
          )}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel className="h-11 sm:h-9">إلغاء</AlertDialogCancel>
        <AlertDialogAction
          variant="destructive"
          className="h-11 font-bold sm:h-9"
          onClick={() => payment && onConfirm(payment.id)}
        >
          حذف الدفعة
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);

export default PaymentDeleteDialog;
