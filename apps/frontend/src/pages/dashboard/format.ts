import { getCurrencySymbol } from "../../utils/currency";

export const formatCount = (value: number | null | undefined): string =>
  Number(value ?? 0).toLocaleString("en-US", { maximumFractionDigits: 1 });

export const formatMoney = (value: number | null | undefined, currency?: string | null): string => {
  const amount = Number(value ?? 0);
  const digits = Math.abs(amount) < 100 && !Number.isInteger(amount) ? 2 : 0;
  return `${amount.toLocaleString("en-US", { maximumFractionDigits: digits })} ${getCurrencySymbol(currency || undefined)}`;
};

export const formatShort = (value: number): string =>
  Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(value);

/** Change against the period before; null when there is nothing to compare with. */
export const percentChange = (
  current: number | null | undefined,
  previous: number | null | undefined,
): number | null => {
  if (!previous || current == null) return null;
  return ((current - previous) / previous) * 100;
};
