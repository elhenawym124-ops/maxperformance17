import React from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Copy, Undo2 } from "lucide-react";
import type { Order } from "../../Orders";
import type { OrdersMobileListHelpers } from "../OrdersMobileList";
import { resolveOrderDiscountDisplay } from "../../utils/discountDisplay";
import { getOrderCarrierLabel, getSuggestedCarrierLabel } from "../../../../utils/carrierDisplay";
import { CompanyTag } from "../../../../components/common/CompanyScopeSelect";
import { orderKey } from "../../utils/orderCompany";

export interface OrdersMobileComfortableItemProps {
  order: Order;
  isSelected: boolean;
  canSelectOrders: boolean;
  rawNumber: string;
  compactOrderNumber: string;
  compactTime: string;
  customerName: string;
  customerPhone?: string;
  customerCity?: string;
  unifiedStatus: {
    text: string;
    labelKey: string;
    className: string;
    style: React.CSSProperties | undefined;
  };
  helpers: OrdersMobileListHelpers;
  onToggleSelection: (orderNumber: string) => void;
}

export const OrdersMobileComfortableItem: React.FC<OrdersMobileComfortableItemProps> = ({
  order,
  isSelected,
  canSelectOrders,
  rawNumber,
  compactOrderNumber,
  compactTime,
  customerName,
  customerPhone,
  customerCity,
  unifiedStatus,
  helpers,
  onToggleSelection,
}) => {
  const { t } = useTranslation();
  const { formatPrice, getOrderAmount, formatDate } = helpers;

  const isAffiliateDirect =
    order.orderSource === "AFFILIATE_DIRECT" ||
    (typeof order.orderNumber === "string" && order.orderNumber.includes("-AFF-")) ||
    (typeof compactOrderNumber === "string" && compactOrderNumber.includes("-AFF-"));
  const affiliateCompanyName =
    order.affiliate?.user?.company?.name ||
    (order.affiliate as any)?.company?.name ||
    null;
  const carrierName = getOrderCarrierLabel(order);
  const suggestedCarrierName = carrierName ? null : getSuggestedCarrierLabel(order);

  return (
    <>
      {/* Row 1: Order # + Customer Name + Amount + Chevron */}
      <div className="flex items-center justify-between gap-2 min-w-0 w-full">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {canSelectOrders && (
            <input
              type="checkbox"
              aria-label={String(
                t("orders.selectOrder", { orderNumber: rawNumber }),
              )}
              className="h-4 w-4 rounded border-border text-primary focus:ring-primary shrink-0 cursor-pointer"
              checked={isSelected}
              onChange={() => onToggleSelection(orderKey(order))}
              onClick={(e) => e.stopPropagation()}
            />
          )}

          <div className="flex items-center gap-1 shrink-0">
            <span
              dir="ltr"
              className="inline-flex items-center rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-[11px] font-bold font-mono tabular-nums text-foreground shadow-xs"
            >
              #{compactOrderNumber}
            </span>
            {isAffiliateDirect && (
              <span
                className="inline-flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-bold text-primary border border-primary/30 dark:text-primary shrink-0"
                title={affiliateCompanyName ? `أوردر من شركة مرتبطة: ${affiliateCompanyName}` : "أوردر من شركة مرتبطة"}
              >
                <span>{affiliateCompanyName ? `مرتبط - ${affiliateCompanyName}` : "مرتبط"}</span>
              </span>
            )}
            {(order.status === "DUPLICATE_ORDER" || Boolean(order.metadata?.duplicate)) && (
              <span
                className="inline-flex items-center gap-0.5 rounded-full bg-warning/10 px-1.5 py-0.5 text-[10px] font-bold text-warning border border-warning/30 dark:text-warning shrink-0"
                title={
                  order.metadata?.duplicate?.duplicateOfOrderNumber
                    ? `طلب مكرر من #${order.metadata.duplicate.duplicateOfOrderNumber}`
                    : "طلب مكرر"
                }
              >
                <Copy className="w-2.5 h-2.5 text-warning dark:text-warning" />
                <span>مكرر</span>
              </span>
            )}
            {!order.isViewed && (
              <span
                className="inline-block h-2 w-2 rounded-full bg-destructive ring-2 ring-destructive dark:ring-destructive/50 shrink-0"
                title={t("orders.newLabel")}
              />
            )}
            {carrierName ? (
              <span
                className="inline-flex max-w-[120px] items-center truncate rounded-full border border-primary/30 bg-primary/5 px-1.5 py-0.5 text-[10px] font-semibold text-primary shrink-0"
                title={`شركة الشحن: ${carrierName}`}
                data-testid="order-mobile-carrier"
              >
                {carrierName}
              </span>
            ) : suggestedCarrierName ? (
              <span
                className="inline-flex max-w-[140px] items-center truncate rounded-full border border-dashed border-border/80 bg-muted/30 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground shrink-0"
                title={`الشركة المقترحة حسب قواعد التوزيع: ${suggestedCarrierName}`}
                data-testid="order-mobile-suggested-carrier"
              >
                مقترحة: {suggestedCarrierName}
              </span>
            ) : null}
          </div>

          <span className="truncate text-xs sm:text-sm font-semibold text-foreground min-w-0 flex-1">
            {customerName}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="flex flex-col items-end">
            <span className="text-xs sm:text-sm font-bold font-mono tabular-nums text-foreground shrink-0">
              {formatPrice(getOrderAmount(order), order.currency)}
            </span>
            {(() => {
              const dInfo = resolveOrderDiscountDisplay(order);
              if (!dInfo.hasAnyDiscountInfo) return null;
              if (dInfo.appliedDiscount > 0) {
                return (
                  <span
                    className="text-[10px] text-destructive font-medium truncate max-w-[110px] leading-tight"
                    title={`خصم: ${dInfo.reasonLabelAr}`}
                  >
                    {dInfo.reasonLabelAr}
                  </span>
                );
              }
              if (dInfo.status === "PENDING") {
                return (
                  <span className="text-[9px] font-semibold text-amber-700 dark:text-amber-400 truncate max-w-[110px] leading-tight">
                    خصم معلّق
                  </span>
                );
              }
              if (dInfo.status === "CANCELLED") {
                return (
                  <span className="text-[9px] text-muted-foreground truncate max-w-[110px] leading-tight">
                    بدون خصم (ملغي)
                  </span>
                );
              }
              return null;
            })()}
            {((order.discountApprovalStatus || (order.metadata as any)?.discountApprovalStatus) === "PENDING_APPROVAL" || order.needsDiscountApproval) && (
              <span className="text-[9px] font-bold text-warning dark:text-warning bg-warning/10 px-1 py-0.2 rounded border border-warning/30">
                بانتظار الاعتماد
              </span>
            )}
          </div>

          <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground group-hover:text-foreground group-active:-translate-x-0.5 shrink-0 transition-transform duration-150" />
        </div>
      </div>

      {/* Row 2: Relative Time + Phone/City + Status Badge */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground w-full min-w-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate">
          <CompanyTag name={order.companyName} className="shrink-0" />
          <span
            className="shrink-0 font-medium text-muted-foreground"
            title={formatDate(order.createdAt || new Date().toISOString())}
          >
            {compactTime}
          </span>

          {customerPhone && (
            <>
              <span className="text-border shrink-0">•</span>
              <span
                dir="ltr"
                className="font-mono tabular-nums text-[11px] text-muted-foreground shrink-0"
              >
                {customerPhone}
              </span>
            </>
          )}

          {customerCity && (
            <>
              <span className="text-border shrink-0">•</span>
              <span className="truncate text-[11px] text-muted-foreground min-w-0">
                {customerCity}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(order.turboReturnReason || (order as any).turboDelayReason) && (
            <span
              className="inline-flex items-center gap-0.5 text-[10px] font-medium text-destructive max-w-[120px] truncate"
              title={`سبب المرتجع: ${order.turboReturnReason || (order as any).turboDelayReason}`}
            >
              <Undo2 className="h-3 w-3 shrink-0" />
              <span className="truncate">{order.turboReturnReason || (order as any).turboDelayReason}</span>
            </span>
          )}
          <span
            className={`${unifiedStatus.className} text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 shadow-xs`}
            style={unifiedStatus.style}
            aria-label={unifiedStatus.label}
          >
            {unifiedStatus.text}
          </span>
        </div>
      </div>

      {/* Row 3: Creator & Assigned Employee Attribution */}
      <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground pt-1 border-t border-border/70 w-full min-w-0">
        <div className="flex items-center gap-1 min-w-0 truncate">
          <span className="text-muted-foreground/80 shrink-0">المنشئ:</span>
          <span className="font-medium text-foreground truncate">
            {order.createdByName || (order.createdBy ? "موظف" : (order.sourceType === "storefront" ? "متجر" : "…"))}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <span className="text-muted-foreground/80">المسؤول:</span>
          <span className="font-medium text-foreground">
            {order.assignedToName || (order.assignedTo ? "موظف" : "غير موزع")}
          </span>
          {order.assignmentStrategy === "round_robin" && (
            <span className="text-[9px] text-primary dark:text-primary font-normal">(آلي)</span>
          )}
        </div>
      </div>
    </>
  );
};

export default OrdersMobileComfortableItem;
