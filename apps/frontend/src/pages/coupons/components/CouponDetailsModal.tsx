import React from "react";
import { useTranslation } from "react-i18next";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { useCurrency } from "../../../hooks/useCurrency";
import {
  TicketIcon,
  XMarkIcon,
  ClipboardDocumentIcon,
} from "@heroicons/react/24/outline";
import { Coupon } from "./types";

interface CouponDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  coupon: Coupon | null;
  onEdit: (coupon: Coupon) => void;
  onCopyCode: (code: string) => void;
  getTypeText: (type: string) => string;
  getTypeColor: (type: string) => string;
}

export const CouponDetailsModal: React.FC<CouponDetailsModalProps> = ({
  isOpen,
  onClose,
  coupon,
  onEdit,
  onCopyCode,
  getTypeText,
  getTypeColor,
}) => {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const { formatPrice } = useCurrency();

  if (!isOpen || !coupon) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 overflow-y-auto backdrop-blur-xs">
      <div className="relative w-full max-w-2xl bg-card rounded-2xl shadow-2xl border border-border/70 p-6 my-8 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-border/70">
          <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
            <TicketIcon className="h-5 w-5 text-primary" />
            {t("coupons.modalViewTitle")}
          </h3>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>

        <div className="space-y-4 pt-4">
          <div className="bg-primary/5 p-5 rounded-xl border border-primary/20 text-center">
            <div className="inline-flex items-center gap-2">
              <span className="text-3xl font-black text-primary font-mono tracking-wider">
                {coupon.code || coupon.id}
              </span>
              <button
                onClick={() => onCopyCode(coupon.code || coupon.id)}
                className="p-1.5 rounded-lg text-primary hover:bg-primary/10"
              >
                <ClipboardDocumentIcon className="h-5 w-5" />
              </button>
            </div>
            <div className="text-lg font-bold text-foreground mt-2">
              {coupon.name}
            </div>
            {coupon.description && (
              <div className="text-sm text-muted-foreground mt-1 max-w-lg mx-auto">
                {coupon.description}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.tableType")}
              </label>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getTypeColor(
                    coupon.type,
                  )}`}
                >
                  {getTypeText(coupon.type)}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.value")}
              </label>
              <div className="mt-1 text-sm font-bold text-foreground">
                {coupon.type?.toLowerCase() === "percentage"
                  ? `${coupon.value}%`
                  : coupon.type?.toLowerCase() === "free_shipping"
                    ? t("coupons.typeFreeShipping")
                    : formatPrice(coupon.value)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.minOrderAmount")}
              </label>
              <div className="mt-1 text-sm text-foreground">
                {coupon.minOrderAmount && coupon.minOrderAmount > 0
                  ? formatPrice(coupon.minOrderAmount)
                  : "0"}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.maxDiscount")}
              </label>
              <div className="mt-1 text-sm text-foreground">
                {coupon.maxDiscountAmount && coupon.maxDiscountAmount > 0
                  ? formatPrice(coupon.maxDiscountAmount)
                  : t("coupons.notSpecified")}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.totalUsageLimit")}
              </label>
              <div className="mt-1 text-sm font-semibold text-foreground">
                {coupon.usageCount || 0} / {coupon.usageLimit || "∞"}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.tableStatus")}
              </label>
              <div className="mt-1">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                    coupon.isActive
                      ? "bg-success/10 text-success"
                      : "bg-destructive/10 text-destructive"
                  }`}
                >
                  {coupon.isActive ? t("coupons.active") : t("coupons.inactive")}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.startDate")}
              </label>
              <div className="mt-1 text-sm text-foreground">
                {formatDate(coupon.validFrom)}
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-muted-foreground">
                {t("coupons.endDate")}
              </label>
              <div className="mt-1 text-sm text-foreground">
                {formatDate(coupon.validTo)}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-border/70">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(coupon);
              }}
              className="px-4 py-2 border border-primary/40 rounded-lg text-sm font-semibold text-primary hover:bg-primary/10"
            >
              {t("coupons.modalEditTitle")}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-muted hover:bg-muted/70 rounded-lg text-sm font-medium text-foreground"
            >
              {t("coupons.close")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
