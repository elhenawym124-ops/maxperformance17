import React from 'react';
import type { SidebarPriceRangeOption, SidebarPriceRangeValue } from './types';

interface FiltersSidebarPriceProps {
  showPriceFilter: boolean;
  shellClassName: string;
  priceLabel: string;
  fieldPrefix: string;
  prefersArabicCopy: boolean;
  selectedPriceRange: SidebarPriceRangeValue | null;
  priceRangeOptions: SidebarPriceRangeOption[];
  isPcHub: boolean;
  isRoseBoutique: boolean;
  isDistrictMarket: boolean;
  onPriceRangeSelect: (value: SidebarPriceRangeValue) => void;
}

export const FiltersSidebarPrice: React.FC<FiltersSidebarPriceProps> = ({
  showPriceFilter,
  shellClassName,
  priceLabel,
  fieldPrefix,
  prefersArabicCopy,
  selectedPriceRange,
  priceRangeOptions,
  isPcHub,
  isRoseBoutique,
  isDistrictMarket,
  onPriceRangeSelect,
}) => {
  if (!showPriceFilter || priceRangeOptions.length === 0) {
    return null;
  }

  const headingClass = isPcHub
    ? 'mb-4 text-[11px] font-black tracking-[0.22em] text-[#6d717c]'
    : isRoseBoutique
      ? 'mb-4 text-[11px] font-black tracking-[0.22em] text-[#a26c73]'
      : isDistrictMarket
        ? 'mb-4 text-[11px] font-black tracking-[0.22em] text-[#8c6956]'
        : 'mb-3 text-sm font-semibold tracking-wide text-foreground';

  return (
    <div className={shellClassName} data-testid="filters-sidebar-price">
      <h3 className={`font-heading uppercase ${headingClass}`}>{priceLabel}</h3>
      <div className="space-y-2">
        {priceRangeOptions.map((range) => (
          <label
            key={range.value}
            htmlFor={`${fieldPrefix}-${range.value}`}
            className={`flex items-center gap-3 cursor-pointer group ${
              isPcHub
                ? 'rounded-[1rem] border border-transparent px-3 py-2.5 hover:border-[#f4e2a3] hover:bg-[#fffdf5]'
                : isRoseBoutique
                  ? 'rounded-[1rem] border border-transparent px-3 py-2.5 hover:border-[#f0ddd5] hover:bg-[#fff8f5]'
                  : isDistrictMarket
                    ? 'rounded-[1rem] px-2 py-2 hover:bg-[#f7eee6]'
                    : ''
            }`}
          >
            <input
              id={`${fieldPrefix}-${range.value}`}
              type="radio"
              name="price-range"
              checked={selectedPriceRange === range.value}
              onChange={() => onPriceRangeSelect(range.value)}
              className="w-4 h-4 rounded border-border text-primary focus:ring-ring accent-primary"
            />
            <span
              dir={prefersArabicCopy ? 'rtl' : 'ltr'}
              className={`text-sm transition-colors tabular-nums ${
                isPcHub
                  ? 'font-medium text-[#1f242c] group-hover:text-[#7a5d00]'
                  : isRoseBoutique
                    ? 'font-medium text-[#3d2a2f] group-hover:text-[#8f4d41]'
                    : 'text-foreground group-hover:text-primary'
              }`}
            >
              {range.label}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
};

export default FiltersSidebarPrice;
