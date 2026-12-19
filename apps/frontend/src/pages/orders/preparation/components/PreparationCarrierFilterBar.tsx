import React from "react";
import { Link } from "react-router-dom";
import { TruckIcon, XMarkIcon } from "@heroicons/react/24/outline";
import type { PreparationCarrierOption } from "../usePreparationCarrierFilter";

interface PreparationCarrierFilterBarProps {
  carrierFilter: string;
  carrierOptions: PreparationCarrierOption[];
  loading?: boolean;
  onChange: (value: string) => void;
}

export const PreparationCarrierFilterBar: React.FC<PreparationCarrierFilterBarProps> = ({
  carrierFilter,
  carrierOptions,
  loading = false,
  onChange,
}) => {
  const optionExists =
    !carrierFilter ||
    carrierFilter === "__unassigned__" ||
    carrierOptions.some((option) => option.id === carrierFilter);

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="prep-carrier-filter">
      <label
        htmlFor="preparation-carrier-filter"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground"
      >
        <TruckIcon className="h-4 w-4 text-primary" aria-hidden="true" />
        شركة الشحن
      </label>
      <select
        id="preparation-carrier-filter"
        aria-label="تصفية طلبات التجهيز حسب شركة الشحن"
        value={carrierFilter}
        onChange={(event) => onChange(event.target.value)}
        disabled={loading}
        className="h-8 min-w-[168px] max-w-[240px] rounded-lg border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
      >
        <option value="">كل شركات الشحن</option>
        {!optionExists ? (
          <option value={carrierFilter}>شركة محددة</option>
        ) : null}
        {carrierOptions.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
            {option.isActive === false ? " (غير مفعّلة)" : ""}
          </option>
        ))}
        <option value="__unassigned__">بدون شركة شحن</option>
      </select>
      {carrierFilter ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-[11px] font-medium text-muted-foreground transition hover:text-foreground active:scale-[0.98]"
          aria-label="مسح فلتر شركة الشحن"
        >
          <XMarkIcon className="h-3.5 w-3.5" aria-hidden="true" />
          مسح الفلتر
        </button>
      ) : null}
      <Link
        to="/shipping-companies/auto-distribution"
        className="ms-auto inline-flex h-8 items-center gap-1 rounded-lg border border-primary/30 bg-primary/5 px-2.5 text-[11px] font-semibold text-primary transition hover:bg-primary/10 active:scale-[0.98]"
      >
        <TruckIcon className="h-3.5 w-3.5" aria-hidden="true" />
        قواعد التوزيع التلقائي
      </Link>
    </div>
  );
};

export default PreparationCarrierFilterBar;
