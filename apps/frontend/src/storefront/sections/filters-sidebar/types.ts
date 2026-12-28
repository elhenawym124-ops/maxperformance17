import { formatStorefrontCurrency } from '../../utils/currency';

export interface FiltersSidebarProps {
  settings?: {
    title?: string;
    subtitle?: string;
    badge?: string;
    mobileTitle?: string;
    mobileSubtitle?: string;
    mobileApplyText?: string;
    mobileResetText?: string;
    showSearch?: boolean;
    searchLabel?: string;
    searchPlaceholder?: string;
    searchButtonText?: string;
    showSort?: boolean;
    sortLabel?: string;
    showCategories?: boolean;
    categoryLabel?: string;
    showPriceFilter?: boolean;
    simpleCatalog?: boolean;
    categoryStyle?: 'list' | 'dropdown';
    priceLabel?: string;
    allProductsLabel?: string;
    clearButtonText?: string;
    showMobileLabel?: string;
    hideMobileLabel?: string;
    showSizeFilter?: boolean;
    [key: string]: unknown;
  };
}

export const isShopIndexRoute = (pathname: string): boolean =>
  pathname.replace(/\/+$/, '').endsWith('/shop');

export type SidebarPriceRangeValue = string;

export interface SidebarPriceRangeOption {
  value: SidebarPriceRangeValue;
  label: string;
  minPrice?: number;
  maxPrice?: number;
}

export const formatPriceRangeLabel = (
  option: Pick<SidebarPriceRangeOption, 'minPrice' | 'maxPrice'>,
  currency: string,
  locale: string,
  direction: 'rtl' | 'ltr',
) => {
  if (option.minPrice === undefined && option.maxPrice !== undefined) {
    return direction === 'rtl'
      ? `أقل من ${formatStorefrontCurrency(option.maxPrice, currency, locale)}`
      : `Under ${formatStorefrontCurrency(option.maxPrice, currency, locale)}`;
  }

  if (option.minPrice !== undefined && option.maxPrice !== undefined) {
    return `${formatStorefrontCurrency(option.minPrice, currency, locale)} - ${formatStorefrontCurrency(option.maxPrice, currency, locale)}`;
  }

  if (option.minPrice !== undefined) {
    return direction === 'rtl'
      ? `أكثر من ${formatStorefrontCurrency(option.minPrice, currency, locale)}`
      : `Over ${formatStorefrontCurrency(option.minPrice, currency, locale)}`;
  }

  return '';
};

/** Splits the store's own price span into at most four ranges with round limits. */
export const buildPriceRanges = (
  lowest: number,
  highest: number,
): Array<Omit<SidebarPriceRangeOption, 'label'>> => {
  // A free or placeholder product must not pull every limit down to zero.
  const start = Math.max(lowest, highest / 100);
  if (!(highest > start)) return [];

  const at = (part: number) => start * (highest / start) ** (part / 4);
  const limits = [1, 2, 3]
    .map((part) => {
      const unit = 10 ** Math.round(Math.log10(at(part) - at(part - 1)));
      return Number((Math.round(at(part) / unit) * unit).toFixed(3));
    })
    .filter((limit, i, all) => limit > start && limit < highest && all.indexOf(limit) === i);
  if (limits.length === 0) return [];

  return [undefined, ...limits].map((minPrice, i) => {
    const maxPrice = limits[i];
    return {
      value: `${minPrice ?? 0}-${maxPrice ?? 'up'}`,
      ...(minPrice !== undefined && { minPrice }),
      ...(maxPrice !== undefined && { maxPrice }),
    };
  });
};

export const parsePriceParam = (value: string | null): number | null => {
  if (value === null || value.trim() === '') {
    return null;
  }

  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
};

export const resolveSidebarPriceRangeValue = (
  searchParams: URLSearchParams,
  options: SidebarPriceRangeOption[],
): SidebarPriceRangeValue | null => {
  const minPrice = parsePriceParam(searchParams.get('minPrice'));
  const maxPrice = parsePriceParam(searchParams.get('maxPrice'));
  const match = options.find(
    (option) =>
      (option.minPrice ?? null) === minPrice && (option.maxPrice ?? null) === maxPrice,
  );

  return match?.value ?? null;
};
