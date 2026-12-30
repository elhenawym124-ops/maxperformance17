import React from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { CompanyTag } from "../../../../components/common/CompanyScopeSelect";
import { useOptionalAuth } from "../../../../hooks/useAuthSimple";
import { useDateFormat } from "../../../../hooks/useDateFormat";
import type { OrderDetailsType } from "../../types";
import {
  OrderStatusBadgeRail,
  type StatusOption,
} from "../OrderStatusBadgeRail";

export interface OrderHeaderTitleProps {
  order: OrderDetailsType;
  onBack: () => void;
  currentStatusConfig?: {
    code: string;
    name: string;
    color?: string;
    icon?: string;
  } | null;
  statusOptions?: StatusOption[];
  onStatusSelect?: (statusCode: string) => void;
  canUpdateStatus?: boolean;
  isEditing: boolean;
  updating: boolean;
  isStatusMenuOpen: boolean;
  setIsStatusMenuOpen: (open: boolean) => void;
  statusMenuRef: React.RefObject<HTMLDivElement | null>;
  statusStyles: {
    backgroundColor: string;
    color: string;
    border: string;
  };
  totalAmount?: number;
}

export const OrderHeaderTitle: React.FC<OrderHeaderTitleProps> = ({
  order,
  onBack,
  currentStatusConfig,
  statusOptions = [],
  onStatusSelect,
  canUpdateStatus = true,
  isEditing,
  updating,
  isStatusMenuOpen,
  setIsStatusMenuOpen,
  statusMenuRef,
  statusStyles,
  totalAmount,
}) => {
  const { t } = useTranslation();
  const user = useOptionalAuth()?.user;
  const severalCompanies = (user?.companies?.filter(({ isActive }) => isActive !== false).length ?? 0) > 1;
  const { formatDateTime } = useDateFormat();

  return (
    <div className="flex items-start sm:items-center min-w-0">
      <button
        type="button"
        onClick={onBack}
        className="me-1.5 sm:me-3 p-1.5 sm:p-2 text-muted-foreground hover:text-foreground rounded-xl hover:bg-muted transition shrink-0"
        aria-label={String(t("common.back", { defaultValue: "رجوع" }))}
      >
        <ArrowLeft className="h-5 w-5 rtl:rotate-180" />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h1 className="text-base sm:text-xl font-bold text-foreground flex flex-wrap items-center gap-1.5 sm:gap-2 leading-tight min-w-0">
            <ShoppingBag className="hidden sm:inline h-6 w-6 text-primary shrink-0" />
            <span className="hidden sm:inline">
              {t("orderDetails.titlePrefix", { defaultValue: "تفاصيل الطلب" })}
            </span>
            <span dir="ltr" className="font-mono tabular-nums text-foreground">
              #{String(order.orderNumber || "").startsWith("cart_")
                ? `INC-${String(order.orderNumber)
                    .replace(/^cart_/, "")
                    .slice(0, 8)
                    .toUpperCase()}`
                : order.orderNumber}
            </span>
            {severalCompanies && <CompanyTag name={user?.company?.name} />}
            {Boolean(
              (order as any).orderSource === "AFFILIATE_DIRECT" ||
                (typeof order.orderNumber === "string" && order.orderNumber.includes("-AFF-"))
            ) && (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold text-primary dark:text-primary border border-primary/20"
                title={
                  (order as any).affiliate?.user?.company?.name
                    ? `أوردر من شركة مرتبطة: ${(order as any).affiliate.user.company.name}`
                    : "أوردر من شركة مرتبطة"
                }
              >
                <span>
                  {(order as any).affiliate?.user?.company?.name
                    ? `مرتبط - ${(order as any).affiliate.user.company.name}`
                    : "مرتبط"}
                </span>
              </span>
            )}
          </h1>
          {totalAmount != null && Number.isFinite(Number(totalAmount)) && (
            <span
              dir="ltr"
              className="sm:hidden inline-flex items-center px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 text-xs font-bold font-mono tabular-nums shrink-0"
              aria-label="إجمالي الطلب"
            >
              {Number(totalAmount).toLocaleString("en-US")}{" "}
              {(order as any).currency || "EGP"}
            </span>
          )}
        </div>
        <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
          <p className="text-muted-foreground whitespace-nowrap tabular-nums text-xs">
            {t("orderDetails.createdAt", {
              date: formatDateTime(order.createdAt),
            })}
          </p>
          <OrderStatusBadgeRail
            order={order}
            currentStatusConfig={currentStatusConfig}
            statusOptions={statusOptions}
            onStatusSelect={onStatusSelect}
            canUpdateStatus={canUpdateStatus}
            isEditing={isEditing}
            updating={updating}
            isStatusMenuOpen={isStatusMenuOpen}
            setIsStatusMenuOpen={setIsStatusMenuOpen}
            statusMenuRef={statusMenuRef}
            statusStyles={statusStyles}
          />
        </div>
      </div>
    </div>
  );
};
