import React from "react";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../../../hooks/useCurrency";
import { CouponStats } from "./types";

interface CouponsStatsStripProps {
  stats: CouponStats | null;
  statsLoading: boolean;
  totalCount: number;
}

export const CouponsStatsStrip: React.FC<CouponsStatsStripProps> = ({
  stats,
  statsLoading,
  totalCount,
}) => {
  const { t } = useTranslation();
  const { formatPrice } = useCurrency();

  return (
    <div className="rounded-xl border border-border/70 bg-card shadow-2xs overflow-hidden">
      <div className="grid grid-cols-2 divide-y divide-border/70 sm:grid-cols-4 sm:divide-y-0 sm:divide-x rtl:">
        <div className="p-3 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium mb-1">
            <span>{t("coupons.statsTotalCoupons")}</span>
            <span className="flex h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-foreground font-mono tabular-nums">
            {statsLoading ? "..." : (stats?.totalCoupons ?? totalCount)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1 font-mono">
            إجمالي الكوبونات المسجلة
          </div>
        </div>

        <div className="p-3 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium mb-1">
            <span>{t("coupons.statsActiveCoupons")}</span>
            <span className="flex h-1.5 w-1.5 rounded-full bg-success" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-success font-mono tabular-nums">
            {statsLoading ? "..." : (stats?.activeCoupons ?? "-")}
          </div>
          <div className="text-[11px] text-success/70 mt-1 font-mono">
            جاهزة للاستخدام الآن
          </div>
        </div>

        <div className="p-3 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium mb-1">
            <span>{t("coupons.statsTotalUsages")}</span>
            <span className="flex h-1.5 w-1.5 rounded-full bg-primary" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-primary font-mono tabular-nums">
            {statsLoading ? "..." : (stats?.totalUsages ?? "-")}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1 font-mono">
            مرات التطبيق بالطلبات
          </div>
        </div>

        <div className="p-3 sm:p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-muted-foreground font-medium mb-1">
            <span>{t("coupons.statsTotalDiscount")}</span>
            <span className="flex h-1.5 w-1.5 rounded-full bg-primary" />
          </div>
          <div className="text-lg sm:text-xl font-bold tracking-tight text-primary font-mono tabular-nums">
            {statsLoading ? "..." : formatPrice(stats?.totalDiscount || 0)}
          </div>
          <div className="text-[11px] text-muted-foreground mt-1 font-mono">
            قيمة الخصومات الممنوحة
          </div>
        </div>
      </div>
    </div>
  );
};
