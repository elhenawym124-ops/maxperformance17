import { DEFAULT_CURRENCY, getCurrencyByCode, isEnglishLocale } from "../../../utils/currency";

export const formatOrderMoney = (
  amount: number | string | null | undefined,
  currencyCode: string = DEFAULT_CURRENCY,
  language?: string,
): string => {
  const value = amount === null || amount === undefined || amount === "" ? NaN : Number(amount);
  if (Number.isNaN(value)) return "-";
  const digits = value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  const unit = isEnglishLocale(language || "ar")
    ? currencyCode
    : getCurrencyByCode(currencyCode)?.symbol || currencyCode;
  return `${digits} ${unit}`;
};

/** "طلب واحد", "طلبان", "3 طلبات", "12 طلبًا". */
export const formatOrdersCount = (count: number): string => {
  if (count === 1) return "طلب واحد";
  if (count === 2) return "طلبان";
  const lastTwo = count % 100;
  return `${count} ${lastTwo >= 3 && lastTwo <= 10 ? "طلبات" : "طلبًا"}`;
};
