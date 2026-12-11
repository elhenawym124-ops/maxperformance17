import React from "react";
import { Search, X, Filter } from "lucide-react";
import { DateInput } from '../../../components/ui/DateInput';

export interface ShipmentFilterBarProps {
  localSearch: string;
  setLocalSearch: (val: string) => void;
  localDateFrom: string;
  setLocalDateFrom: (val: string) => void;
  localDateTo: string;
  setLocalDateTo: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClearSearch: () => void;
}

const LABEL = "mb-1 block text-[11px] font-medium text-muted-foreground";

export const ShipmentFilterBar: React.FC<ShipmentFilterBarProps> = ({
  localSearch,
  setLocalSearch,
  localDateFrom,
  setLocalDateFrom,
  localDateTo,
  setLocalDateTo,
  onSubmit,
  onClearSearch,
}) => {
  return (
    <form onSubmit={onSubmit} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-12">
      {/* Search Input */}
      <div className="col-span-2 sm:col-span-6">
        <label htmlFor="shipment-statement-search" className={LABEL}>
          بحث
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id="shipment-statement-search"
            type="text"
            placeholder="رقم الطلب، البوليصة، العميل، الهاتف، المندوب، الفرع..."
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-border/70 bg-background pe-9 ps-9 text-start text-xs text-foreground transition-all placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 sm:text-sm"
          />
          {localSearch && (
            <button
              type="button"
              onClick={onClearSearch}
              className="absolute end-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-all hover:bg-muted hover:text-foreground"
              title="مسح البحث"
              aria-label="مسح البحث"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Date From */}
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor="shipment-date-from" className={LABEL}>
          من تاريخ
        </label>
        <DateInput
          id="shipment-date-from"
          value={localDateFrom}
          onChange={(e) => setLocalDateFrom(e.target.value)}
          className="w-full h-10 text-xs sm:text-sm"
        />
      </div>

      {/* Date To */}
      <div className="col-span-1 sm:col-span-2">
        <label htmlFor="shipment-date-to" className={LABEL}>
          إلى تاريخ
        </label>
        <DateInput
          id="shipment-date-to"
          value={localDateTo}
          onChange={(e) => setLocalDateTo(e.target.value)}
          className="w-full h-10 text-xs sm:text-sm"
        />
      </div>

      {/* Submit Button */}
      <div className="col-span-2 sm:col-span-2">
        <button
          type="submit"
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-xs font-bold text-primary-foreground shadow-xs transition-all hover:bg-primary/90 active:scale-[0.97] sm:text-sm"
        >
          <Filter className="h-3.5 w-3.5 shrink-0" />
          <span>تصفية البيان</span>
        </button>
      </div>
    </form>
  );
};

export default ShipmentFilterBar;
