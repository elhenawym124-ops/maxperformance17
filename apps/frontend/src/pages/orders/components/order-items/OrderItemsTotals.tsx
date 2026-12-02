import React from "react";
import { TagIcon } from "@heroicons/react/24/outline";
import { useCurrency } from "../../../../hooks/useCurrency";
import { resolveOrderDiscountDisplay } from "../../utils/discountDisplay";

interface OrderItemsTotalsProps {
  isEditing: boolean;
  totals: {
    subtotal: number;
    shipping: number;
    tax: number;
    discount: number;
    total: number;
  };
  discountReason?: string | null;
  discountStatus?: string | null;
  discountApprovalStatus?: string | null;
  pendingOnlineDiscount?: number | null;
  onlineDiscountAmount?: number | null;
  payableOnlineAmount?: number | null;
  editDiscountReason?: string;
  onShippingChange?: (value: number) => void;
  onTaxChange?: (value: number) => void;
  onDiscountChange?: (value: number) => void;
  onDiscountReasonChange?: (value: string) => void;
}

export const OrderItemsTotals: React.FC<OrderItemsTotalsProps> = ({
  isEditing,
  totals,
  discountReason,
  discountStatus,
  discountApprovalStatus,
  pendingOnlineDiscount,
  onlineDiscountAmount,
  payableOnlineAmount,
  editDiscountReason,
  onShippingChange,
  onTaxChange,
  onDiscountChange,
  onDiscountReasonChange,
}) => {
  const { formatPrice } = useCurrency();
  const discountInfo = resolveOrderDiscountDisplay({
    discount: totals.discount,
    discountReason,
    discountStatus,
    discountApprovalStatus,
    pendingOnlineDiscount,
    onlineDiscountAmount,
    payableOnlineAmount,
  });

  const statusPillClass =
    discountInfo.status === "PENDING"
      ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30"
      : discountInfo.status === "CANCELLED"
      ? "bg-muted text-muted-foreground border-border"
      : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";

  return (
    <div className="px-3.5 py-3.5 sm:px-6 sm:py-4 bg-muted/40 border-t border-border/70">
      <div className="space-y-2 max-w-sm me-auto">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">
            المجموع الفرعي:
          </span>
          <span className="font-semibold text-foreground font-mono tabular-nums">
            {formatPrice(totals.subtotal)}
          </span>
        </div>

        <div className="flex justify-between text-sm items-center">
          <span className="text-muted-foreground">الشحن:</span>
          {isEditing && onShippingChange ? (
            <input
              type="number"
              value={isNaN(totals.shipping) ? 0 : totals.shipping}
              onChange={(e) =>
                onShippingChange(parseFloat(e.target.value) || 0)
              }
              className="w-24 px-2 py-1 text-end text-base sm:text-sm border border-border rounded bg-card text-foreground focus:ring-2 focus:ring-primary font-mono tabular-nums"
              min="0"
            />
          ) : (
            <span className="font-semibold text-foreground font-mono tabular-nums">
              {formatPrice(totals.shipping)}
            </span>
          )}
        </div>

        <div className="flex justify-between text-sm items-center">
          <span className="text-muted-foreground">الضريبة:</span>
          {isEditing && onTaxChange ? (
            <input
              type="number"
              value={isNaN(totals.tax) ? 0 : totals.tax}
              onChange={(e) => onTaxChange(parseFloat(e.target.value) || 0)}
              className="w-24 px-2 py-1 text-end text-base sm:text-sm border border-border rounded bg-card text-foreground focus:ring-2 focus:ring-primary font-mono tabular-nums"
              min="0"
            />
          ) : (
            <span className="font-semibold text-foreground font-mono tabular-nums">
              {formatPrice(totals.tax)}
            </span>
          )}
        </div>

        {(isEditing || discountInfo.hasAnyDiscountInfo) && (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between items-center gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-muted-foreground">الخصم:</span>
                {!isEditing && (
                  <>
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium bg-destructive/10 text-destructive border border-destructive/30">
                      <TagIcon className="w-3 h-3 flex-shrink-0" />
                      <span>{discountInfo.reasonLabelAr}</span>
                    </span>
                    {discountInfo.statusLabelAr && (
                      <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-semibold border ${statusPillClass}`}>
                        {discountInfo.statusLabelAr}
                      </span>
                    )}
                  </>
                )}
              </div>
              {isEditing && onDiscountChange ? (
                <input
                  type="number"
                  value={isNaN(totals.discount) ? 0 : totals.discount}
                  onChange={(e) => onDiscountChange(parseFloat(e.target.value) || 0)}
                  className="w-24 px-2 py-1 text-end text-base sm:text-sm border border-border rounded bg-card text-foreground focus:ring-2 focus:ring-primary font-mono tabular-nums"
                  min="0"
                  placeholder="قيمة الخصم"
                />
              ) : discountInfo.status === "PENDING" && discountInfo.pendingOnlineDiscount > 0 && totals.discount === 0 ? (
                <span className="font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums text-xs">
                  {formatPrice(discountInfo.pendingOnlineDiscount)} (غير مطبق بعد)
                </span>
              ) : discountInfo.status === "CANCELLED" && totals.discount === 0 ? (
                <span className="font-semibold text-muted-foreground font-mono tabular-nums text-xs">
                  0.00 (ملغي)
                </span>
              ) : (
                <span className="font-semibold text-destructive dark:text-destructive font-mono tabular-nums">
                  -{formatPrice(totals.discount)}
                </span>
              )}
            </div>
            {!isEditing && discountInfo.status === "PENDING" && discountInfo.payableOnlineAmount !== null && (
              <div className="text-[11px] text-amber-700 dark:text-amber-400">
                المبلغ عند إتمام الدفع الإلكتروني: {formatPrice(discountInfo.payableOnlineAmount)}
              </div>
            )}
            {isEditing && onDiscountReasonChange && (
              <div className="flex items-center gap-2 pt-1">
                <span className="text-xs text-muted-foreground whitespace-nowrap">سبب الخصم:</span>
                <input
                  type="text"
                  value={editDiscountReason ?? ""}
                  onChange={(e) => onDiscountReasonChange(e.target.value)}
                  placeholder="مثال: كود خصم، عميل مميز، ترقية..."
                  className="flex-1 px-2 py-1 text-xs border border-border rounded bg-card text-foreground focus:ring-2 focus:ring-primary"
                />
              </div>
            )}
          </div>
        )}

        <div className="pt-2 border-t border-border">
          <div className="flex justify-between">
            <span className="text-base font-bold text-foreground">
              الإجمالي:
            </span>
            <span className="text-xl font-bold text-primary dark:text-primary font-mono tabular-nums">
              {formatPrice(totals.total)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
