import React from "react";
import type { Order } from "../../../Orders";
import { resolveOrderDiscountDisplay } from "../../../utils/discountDisplay";

interface OrdersTableAmountCellProps {
  order: Order;
  cellPadding: string;
  formatPrice: (value: number, currencyCode?: string) => string;
}

export const OrdersTableAmountCell: React.FC<OrdersTableAmountCellProps> = ({
  order,
  cellPadding,
  formatPrice,
}) => {
  try {
    const subtotal =
      typeof order.subtotal === "number"
        ? order.subtotal
        : parseFloat(order.subtotal as any) || 0;
    const shipping =
      typeof order.shipping === "number"
        ? order.shipping
        : parseFloat(order.shipping as any) || 0;
    const tax =
      typeof order.tax === "number"
        ? order.tax
        : parseFloat(order.tax as any) || 0;
    const discount =
      typeof order.discount === "number"
        ? order.discount
        : parseFloat(order.discount as any) || 0;

    const amount =
      order.total != null && order.total > 0
        ? order.total
        : Math.max(0, subtotal + shipping + tax - discount);

    const discountReason =
      order.discountReason || (order.metadata as any)?.discountReason;

    const discountApprovalStatus =
      order.discountApprovalStatus ||
      (order.metadata as any)?.discountApprovalStatus;

    const isPendingDiscountApproval =
      discountApprovalStatus === "PENDING_APPROVAL" ||
      Boolean(order.needsDiscountApproval || (order.metadata as any)?.needsDiscountApproval);

    const discountInfo = resolveOrderDiscountDisplay(order);

    return (
      <td className={`${cellPadding} whitespace-nowrap`}>
        <div className="flex flex-col items-start gap-0.5">
          <span className="text-sm font-bold font-mono tabular-nums text-foreground">
            {formatPrice(amount, order.currency)}
          </span>
          {discount > 0 && (
            <div
              className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive dark:text-destructive max-w-[160px] truncate"
              title={`خصم: -${formatPrice(discount, order.currency)} (${discountInfo.reasonLabelAr})`}
            >
              <span className="font-mono tabular-nums text-destructive dark:text-destructive">
                -{formatPrice(discount, order.currency)}
              </span>
              <span className="truncate text-foreground text-[10px] bg-destructive/10 px-1 py-0.5 rounded border border-destructive/25 font-normal">
                {discountInfo.reasonLabelAr}
              </span>
            </div>
          )}
          {discount === 0 && discountInfo.status === "PENDING" && discountInfo.pendingOnlineDiscount > 0 && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 dark:text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
              خصم معلّق ({formatPrice(discountInfo.pendingOnlineDiscount, order.currency)})
            </span>
          )}
          {discount === 0 && discountInfo.status === "CANCELLED" && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border">
              بدون خصم (ملغي)
            </span>
          )}
          {isPendingDiscountApproval && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-warning bg-warning/10 px-1.5 py-0.5 rounded border border-warning/30">
              بانتظار اعتماد الخصم
            </span>
          )}
        </div>
      </td>
    );
  } catch (e) {
    return (
      <td className={`${cellPadding} whitespace-nowrap`}>
        <span className="text-sm font-mono font-bold text-foreground">0.00</span>
      </td>
    );
  }
};

export default OrdersTableAmountCell;
