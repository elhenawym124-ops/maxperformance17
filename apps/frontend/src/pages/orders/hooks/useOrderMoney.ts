import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../../../hooks/useCurrency";
import { formatOrderMoney } from "../utils/orderMoney";

/** Money on the order page, written with the same digits as the dates and counts beside it. */
export const useOrderMoney = () => {
  const { i18n } = useTranslation();
  const { currency } = useCurrency();
  const language = i18n?.language;
  const formatPrice = useCallback(
    (amount: number | string | null | undefined, currencyCode?: string) =>
      formatOrderMoney(amount, currencyCode || currency, language),
    [currency, language],
  );
  return { formatPrice };
};
