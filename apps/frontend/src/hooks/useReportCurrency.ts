import { useCallback } from "react";
import { useAuth } from "./useAuthSimple";
import { useCurrency } from "./useCurrency";

/**
 * Money inside reports. The server leaves these figures out for users who may not see
 * them; a dash says so, where a plain formatter would print a misleading zero.
 */
export const useReportCurrency = () => {
  const { user } = useAuth();
  const currency = useCurrency();
  const { formatPrice: format } = currency;
  const financialsHidden = user?.canViewFinancials === false;
  const formatPrice = useCallback<typeof format>(
    (...args) => (financialsHidden ? "—" : format(...args)),
    [financialsHidden, format],
  );
  return { ...currency, formatPrice, financialsHidden };
};
