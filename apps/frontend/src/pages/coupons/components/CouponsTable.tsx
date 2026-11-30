import React from "react";
import { useTranslation } from "react-i18next";
import { useDateFormat } from "../../../hooks/useDateFormat";
import { useCurrency } from "../../../hooks/useCurrency";
import {
  TicketIcon,
  EyeIcon,
  PencilIcon,
  TrashIcon,
  ClipboardDocumentIcon,
} from "@heroicons/react/24/outline";
import { Coupon } from "./types";

interface CouponsTableProps {
  coupons: Coupon[];
  loading: boolean;
  page: number;
  totalPages: number;
  totalCount: number;
  onPageChange: (newPage: number) => void;
  onCopyCode: (code: string) => void;
  onToggleStatus: (coupon: Coupon) => void;
  onView: (coupon: Coupon) => void;
  onEdit: (coupon: Coupon) => void;
  onDelete: (coupon: Coupon) => void;
  getTypeText: (type: string) => string;
  getTypeColor: (type: string) => string;
}

export const CouponsTable: React.FC<CouponsTableProps> = ({
  coupons,
  loading,
  page,
  totalPages,
  totalCount,
  onPageChange,
  onCopyCode,
  onToggleStatus,
  onView,
  onEdit,
  onDelete,
  getTypeText,
  getTypeColor,
}) => {
  const { t } = useTranslation();
  const { formatDate } = useDateFormat();
  const { formatPrice } = useCurrency();

  return (
    <>
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border/70 text-right rtl:text-right ltr:text-left">
          <thead className="bg-muted/40 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
            <tr>
              <th className="px-4 py-2.5">{t("coupons.tableCode")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableName")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableType")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableValue")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableUsage")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableValidity")}</th>
              <th className="px-4 py-2.5">{t("coupons.tableStatus")}</th>
              <th className="px-4 py-2.5 text-center">{t("coupons.tableActions")}</th>
            </tr>
          </thead>
          <tbody className="bg-card divide-y divide-border/70">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-16 text-center">
                  <div className="inline-flex items-center justify-center">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                  </div>
                </td>
              </tr>
            ) : coupons.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-16 text-center">
                  <TicketIcon className="mx-auto h-10 w-10 text-muted-foreground/60" />
                  <h3 className="mt-2 text-xs font-semibold text-foreground">
                    {t("coupons.noCoupons")}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {t("coupons.noCouponsDesc")}
                  </p>
                </td>
              </tr>
            ) : (
              coupons.map((coupon) => (
                <tr
                  key={coupon.id}
                  className="hover:bg-muted/50 transition-colors"
                >
                  {/* Code */}
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/30">
                        {coupon.code || coupon.id}
                      </span>
                      <button
                        onClick={() => onCopyCode(coupon.code || coupon.id)}
                        title="نسخ الكود"
                        className="text-muted-foreground hover:text-primary transition-colors"
                      >
                        <ClipboardDocumentIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>

                  {/* Name & Description */}
                  <td className="px-4 py-2.5">
                    <div className="text-xs font-semibold text-foreground">
                      {coupon.name}
                    </div>
                    {coupon.description && (
                      <div className="text-[11px] text-muted-foreground truncate max-w-xs">
                        {coupon.description}
                      </div>
                    )}
                    {coupon.minOrderAmount && coupon.minOrderAmount > 0 ? (
                      <div className="text-[11px] text-primary font-mono tabular-nums">
                        الحد الأدنى: {formatPrice(coupon.minOrderAmount)}
                      </div>
                    ) : null}
                  </td>

                  {/* Type */}
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${getTypeColor(
                        coupon.type,
                      )}`}
                    >
                      {getTypeText(coupon.type)}
                    </span>
                  </td>

                  {/* Value */}
                  <td className="px-4 py-2.5 whitespace-nowrap text-xs font-bold text-foreground font-mono tabular-nums" dir="ltr">
                    {coupon.type?.toLowerCase() === "percentage"
                      ? `${coupon.value}%`
                      : coupon.type?.toLowerCase() === "free_shipping"
                        ? t("coupons.typeFreeShipping")
                        : formatPrice(coupon.value)}
                  </td>

                  {/* Usage Progress */}
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="text-xs font-medium text-foreground font-mono tabular-nums">
                      {coupon.usageCount || 0} / {coupon.usageLimit || "∞"}
                    </div>
                    {coupon.usageLimit && coupon.usageLimit > 0 ? (
                      <div className="w-20 bg-muted rounded-full h-1 mt-1 overflow-hidden">
                        <div
                          className="bg-primary h-1 rounded-full transition-all"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.max(0, (coupon.usageCount / coupon.usageLimit) * 100),
                            )}%`,
                          }}
                        />
                      </div>
                    ) : null}
                  </td>

                  {/* Validity */}
                  <td className="px-4 py-2.5 whitespace-nowrap text-[11px] text-muted-foreground font-mono tabular-nums">
                    <div>من: {formatDate(coupon.validFrom)}</div>
                    <div>إلى: {formatDate(coupon.validTo)}</div>
                  </td>

                  {/* Status & Quick Toggle */}
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <button
                      onClick={() => onToggleStatus(coupon)}
                      title="انقر للتبديل الفوري"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border transition-all ${
                        coupon.isActive
                          ? "bg-success/10 text-success border-success/30"
                          : "bg-destructive/10 text-destructive border-destructive/30"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          coupon.isActive ? "bg-success" : "bg-destructive"
                        }`}
                      />
                      {coupon.isActive ? t("coupons.active") : t("coupons.inactive")}
                    </button>
                  </td>

                  {/* Actions */}
                  <td className="px-4 py-2.5 whitespace-nowrap text-center">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => onView(coupon)}
                        title="عرض التفاصيل"
                        className="p-1 rounded text-muted-foreground hover:text-primary hover:bg-muted/50 transition-colors"
                      >
                        <EyeIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onEdit(coupon)}
                        title="تعديل الكوبون"
                        className="p-1 rounded text-muted-foreground hover:text-primary hover:bg-muted/50 transition-colors"
                      >
                        <PencilIcon className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={() => onDelete(coupon)}
                        title="حذف الكوبون"
                        className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-muted/50 transition-colors"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Bar */}
      {totalPages > 1 && (
        <div className="px-6 py-4 border-t border-border/70 bg-muted/30 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">
            {t("coupons.pageInfo", { page, totalPages })} (إجمالي {totalCount} كوبون)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => onPageChange(Math.max(1, page - 1))}
              className="px-3 py-1.5 rounded-lg border border-border text-foreground disabled:opacity-40 hover:bg-muted/50 transition-colors"
            >
              {t("coupons.pagePrev")}
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, page + 1))}
              className="px-3 py-1.5 rounded-lg border border-border text-foreground disabled:opacity-40 hover:bg-muted/50 transition-colors"
            >
              {t("coupons.pageNext")}
            </button>
          </div>
        </div>
      )}
    </>
  );
};
