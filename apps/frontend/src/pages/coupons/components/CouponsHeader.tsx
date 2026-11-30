import React from "react";
import { useTranslation } from "react-i18next";
import { TicketIcon, PlusIcon, ArrowPathIcon } from "@heroicons/react/24/outline";

interface CouponsHeaderProps {
  loading: boolean;
  onRefresh: () => void;
  onCreateOpen: () => void;
}

export const CouponsHeader: React.FC<CouponsHeaderProps> = ({
  loading,
  onRefresh,
  onCreateOpen,
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-1">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl flex items-center gap-2">
          <TicketIcon className="h-5 w-5 text-primary" />
          {t("coupons.pageTitle")}
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
          {t("coupons.pageDescription")}
        </p>
      </div>
      <div className="flex items-center gap-2 self-start sm:self-auto">
        <button
          onClick={onRefresh}
          title="تحديث البيانات"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-card border border-border rounded-lg text-xs font-medium text-foreground hover:bg-muted/50 shadow-2xs active:scale-[0.98] transition-all"
        >
          <ArrowPathIcon className={`h-3.5 w-3.5 ${loading ? "animate-spin text-primary" : ""}`} />
          تحديث
        </button>
        <button
          onClick={onCreateOpen}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg text-xs font-semibold shadow-xs active:scale-[0.98] transition-all"
        >
          <PlusIcon className="h-3.5 w-3.5" />
          {t("coupons.newCoupon")}
        </button>
      </div>
    </div>
  );
};
