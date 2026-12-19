import React from "react";
import { Truck } from "lucide-react";

export interface ShippingCompanyRef {
  id: string;
  name: string;
  slug?: string;
  providerKey?: string;
  integrationMode?: string;
  phone?: string;
  website?: string;
  isActive?: boolean;
}

interface CarrierTabsBarProps {
  companies: ShippingCompanyRef[];
  selectedCompanyId: string;
  onSelectCompany: (companyId: string) => void;
  totalShipmentsCount?: number;
}

export const CarrierTabsBar: React.FC<CarrierTabsBarProps> = ({
  companies,
  selectedCompanyId,
  onSelectCompany,
  totalShipmentsCount = 0,
}) => {
  return (
    <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 no-scrollbar border-b border-border/70">
      {/* All Companies Tab */}
      <button
        type="button"
        onClick={() => onSelectCompany("ALL")}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5 ${
          selectedCompanyId === "ALL"
            ? "bg-primary text-primary-foreground shadow-xs"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
        }`}
      >
        <Truck className="h-3.5 w-3.5" />
        <span>جميع شركات الشحن</span>
        {totalShipmentsCount > 0 && (
          <span
            className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
              selectedCompanyId === "ALL"
                ? "bg-white/20 text-white"
                : "bg-muted text-muted-foreground"
            }`}
          >
            {totalShipmentsCount}
          </span>
        )}
      </button>

      {/* Dynamic Companies Tabs */}
      {companies.map((c) => {
        const isSelected = selectedCompanyId === c.id;
        const isLive =
          c.integrationMode === "LIVE" ||
          c.providerKey === "TURBO" ||
          c.providerKey === "BOSTA";

        return (
          <button
            key={c.id}
            type="button"
            onClick={() => onSelectCompany(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors flex items-center gap-2 ${
              isSelected
                ? "bg-primary text-primary-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-muted/70"
            }`}
          >
            <span>{c.name}</span>

            {/* Integration state: one dot instead of a repeated "ربط مباشر" pill per tab */}
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                isLive
                  ? isSelected
                    ? "bg-primary-foreground"
                    : "bg-success"
                  : isSelected
                    ? "bg-primary-foreground/50"
                    : "bg-muted-foreground/40"
              }`}
              title={isLive ? "ربط مباشر" : "شحن يدوي"}
              aria-label={isLive ? "ربط مباشر" : "شحن يدوي"}
            />
          </button>
        );
      })}
    </div>
  );
};

export default CarrierTabsBar;
