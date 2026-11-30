import React from "react";
import { useTranslation } from "react-i18next";
import { TrashIcon, XMarkIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { Coupon } from "./types";

interface CouponDeleteModalProps {
  isOpen: boolean;
  onClose: () => void;
  coupon: Coupon | null;
  onDelete: () => void;
  actionLoading: boolean;
}

export const CouponDeleteModal: React.FC<CouponDeleteModalProps> = ({
  isOpen,
  onClose,
  coupon,
  onDelete,
  actionLoading,
}) => {
  const { t } = useTranslation();

  if (!isOpen || !coupon) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-md bg-card rounded-2xl shadow-2xl border border-border/70 p-6">
        <div className="flex items-center justify-between pb-3 border-b border-border/70">
          <h3 className="text-lg font-bold text-destructive flex items-center gap-2">
            <TrashIcon className="h-5 w-5 text-destructive" />
            {t("coupons.modalDeleteTitle")}
          </h3>
          <button
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <XMarkIcon className="h-6 w-6" />
          </button>
        </div>
        <div className="py-4 text-sm text-foreground">
          <p>{t("coupons.deleteConfirm")}</p>
          <div className="mt-3 p-3 bg-destructive/5 rounded-lg border border-destructive/20">
            <p className="font-mono font-bold text-destructive">
              {coupon.code}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {coupon.name}
            </p>
          </div>
        </div>
        <div className="flex justify-end gap-3 pt-3 border-t border-border/70">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-border rounded-lg text-sm font-medium text-foreground hover:bg-muted/50"
          >
            {t("coupons.cancel")}
          </button>
          <button
            type="button"
            disabled={actionLoading}
            onClick={onDelete}
            className="px-5 py-2 rounded-lg text-sm font-semibold text-destructive-foreground bg-destructive hover:bg-destructive/90 disabled:opacity-50 inline-flex items-center gap-2"
          >
            {actionLoading ? (
              <ArrowPathIcon className="h-4 w-4 animate-spin" />
            ) : (
              t("coupons.delete")
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
