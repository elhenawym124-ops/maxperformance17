import React from "react";
import { Link } from "react-router-dom";
import {
  TruckIcon,
  ArrowPathIcon,
  ArrowDownTrayIcon,
} from "@heroicons/react/24/outline";

interface ShipmentsHeaderProps {
  onExportCsv: () => void;
  onRefresh: () => void;
  loading: boolean;
}

// One quiet toolbar: no filled buttons here, because the page already has a
// primary action (إضافة شحنة) and a primary submit (تصفية البيان). Four CTAs in
// four different colour weights was the thing making the header shout.
const ACTION =
  "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/60 active:scale-[0.97]";

export const ShipmentsHeader: React.FC<ShipmentsHeaderProps> = ({
  onExportCsv,
  onRefresh,
  loading,
}) => {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <h1 className="flex items-center gap-2 text-lg font-bold text-foreground sm:text-2xl">
        <TruckIcon className="h-6 w-6 shrink-0 text-primary" />
        <span>بيان تفاصيل الأوردرات في شركات الشحن</span>
      </h1>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap">
        <button
          type="button"
          onClick={onExportCsv}
          className={ACTION}
          title="تصدير البيان إلى CSV"
        >
          <ArrowDownTrayIcon className="h-4 w-4 text-muted-foreground" />
          <span>تصدير البيان</span>
        </button>

        <Link to="/tickets" className={ACTION} title="تذاكر وشات الشحن">
          <span>تذاكر الشحن</span>
        </Link>

        <Link to="/shipping-companies" className={ACTION} title="إدارة شركات الشحن">
          <span>الشركات</span>
        </Link>

        <Link to="/shipping-settlement" className={ACTION} title="التسويات المالية">
          <span>التسويات</span>
        </Link>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="shrink-0 rounded-lg border border-border/70 bg-card p-1.5 text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground active:scale-[0.97] disabled:opacity-50"
          title="تحديث البيانات"
          aria-label="تحديث البيانات"
        >
          <ArrowPathIcon className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>
    </div>
  );
};
