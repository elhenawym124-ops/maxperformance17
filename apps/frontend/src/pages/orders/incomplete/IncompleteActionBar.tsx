import React from "react";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ArrowRight, Ban, FileText, RotateCw, ShoppingBag } from "lucide-react";
import { getStatusBadgeClasses, getStatusLabel } from "../incompleteUtils";

interface IncompleteActionBarProps {
  cartId: string;
  status?: string;
  lastActivity?: string;
  totalLabel?: string;
  hasOrder: boolean;
  converting: boolean;
  hasCustomerPhone: boolean;
  formatDate: (value: string) => string;
  onBack: () => void;
  onConvertToOrder: () => void;
  onLogContact: () => void;
  onOpenCancelModal: () => void;
}

// نفس هيكل OrderHeader في صفحة تفاصيل الطلب — السلة المتروكة تظهر كحالة داخل نفس الشاشة
export const IncompleteActionBar: React.FC<IncompleteActionBarProps> = ({
  cartId,
  status,
  lastActivity,
  totalLabel,
  hasOrder,
  converting,
  hasCustomerPhone,
  formatDate,
  onBack,
  onConvertToOrder,
  onLogContact,
  onOpenCancelModal,
}) => {
  const { t } = useTranslation();
  const displayId = String(cartId || "")
    .replace(/^cart_/, "")
    .slice(0, 8)
    .toUpperCase();

  return (
    <div className="mb-3 sm:mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-4">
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
            <h1 className="text-base sm:text-xl font-bold font-heading text-foreground flex flex-wrap items-center gap-1.5 sm:gap-2 leading-tight min-w-0">
              <ShoppingBag className="hidden sm:inline h-6 w-6 text-primary shrink-0" />
              <span className="hidden sm:inline">
                {t("orders.incompleteDetailsTitle", {
                  defaultValue: "تفاصيل الطلب غير المكتمل",
                })}
              </span>
              <span dir="ltr" className="inline-block font-mono tabular-nums text-foreground">
                #{displayId ? `INC-${displayId}` : cartId}
              </span>
            </h1>
            {totalLabel && (
              <span className="sm:hidden inline-flex items-center px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 text-xs font-bold leading-snug font-mono tabular-nums shrink-0">
                {totalLabel}
              </span>
            )}
          </div>

          <div className="mt-1 sm:mt-1.5 flex flex-wrap items-center gap-2 text-xs sm:text-sm leading-snug">
            {lastActivity && (
              <p className="text-muted-foreground tabular-nums text-xs leading-snug">
                {t("orders.incompleteLastActivity", { defaultValue: "آخر نشاط" })}
                {": "}
                {formatDate(lastActivity)}
              </p>
            )}
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 sm:px-3 sm:py-1 text-xs sm:text-sm font-medium leading-snug ${getStatusBadgeClasses(status)}`}
            >
              {getStatusLabel(status, t)}
            </span>
          </div>
        </div>
      </div>

      <div className="w-full lg:w-auto mt-0.5 lg:mt-0">
        <div className="no-scrollbar flex items-center gap-1.5 sm:gap-2 overflow-x-auto py-0.5 sm:flex-wrap">
          {hasOrder && (
            <>
              <button
                type="button"
                onClick={onConvertToOrder}
                disabled={converting || !hasCustomerPhone}
                className="inline-flex items-center justify-center gap-1.5 h-9 sm:h-auto px-3 sm:py-2 border border-primary/30 text-xs sm:text-sm font-semibold rounded-xl text-primary bg-primary/10 hover:bg-primary/20 whitespace-nowrap shrink-0 transition active:scale-97 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                title={
                  !hasCustomerPhone
                    ? t("orders.incompleteConvertNoPhone", {
                        defaultValue: "لا يمكن التحويل لعدم وجود هاتف",
                      })
                    : undefined
                }
              >
                {converting ? (
                  <RotateCw className="h-4 w-4 shrink-0 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4 shrink-0 rtl:rotate-180" />
                )}
                <span>
                  {converting
                    ? t("orders.incompleteConverting", {
                        defaultValue: "جاري التحويل...",
                      })
                    : t("orders.incompleteQuickConvert", {
                        defaultValue: "تحويل لطلب",
                      })}
                </span>
              </button>

              <button
                type="button"
                onClick={onLogContact}
                className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:h-auto sm:w-auto sm:px-3 sm:py-2 border border-border/70 text-xs sm:text-sm font-semibold rounded-xl text-foreground bg-card hover:bg-muted whitespace-nowrap shrink-0 transition active:scale-97 shadow-xs"
                title={t("orders.incompleteLogContact", { defaultValue: "تسجيل تواصل" })}
                aria-label={String(
                  t("orders.incompleteLogContact", { defaultValue: "تسجيل تواصل" })
                )}
              >
                <FileText className="h-4 w-4 shrink-0" />
                <span className="sr-only sm:not-sr-only">
                  {t("orders.incompleteLogContact", { defaultValue: "تسجيل تواصل" })}
                </span>
              </button>

              <button
                type="button"
                onClick={onOpenCancelModal}
                disabled={converting}
                className="inline-flex items-center justify-center gap-1.5 h-9 w-9 sm:h-auto sm:w-auto sm:px-3 sm:py-2 border border-destructive/30 text-xs sm:text-sm font-semibold rounded-xl text-destructive bg-destructive/10 hover:bg-destructive/20 whitespace-nowrap shrink-0 transition active:scale-97 shadow-xs disabled:opacity-50 disabled:cursor-not-allowed"
                title={t("orders.incompleteCancelOrder", { defaultValue: "إلغاء السلة" })}
                aria-label={String(
                  t("orders.incompleteCancelOrder", { defaultValue: "إلغاء السلة" })
                )}
              >
                <Ban className="h-4 w-4 shrink-0" />
                <span className="sr-only sm:not-sr-only">{t("orders.incompleteCancel", { defaultValue: "إلغاء" })}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default IncompleteActionBar;
