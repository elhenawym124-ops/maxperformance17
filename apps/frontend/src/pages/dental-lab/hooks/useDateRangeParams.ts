import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/** The chosen period (YYYY-MM-DD), kept in the address so a refresh or coming back keeps it */
export function useDateRangeParams() {
  const [searchParams, setSearchParams] = useSearchParams();
  const setDateRange = useCallback(
    (from: string, to: string) =>
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (from) next.set("from", from);
          else next.delete("from");
          if (to) next.set("to", to);
          else next.delete("to");
          return next;
        },
        { replace: true }
      ),
    [setSearchParams]
  );
  return { dateFrom: searchParams.get("from") || "", dateTo: searchParams.get("to") || "", setDateRange };
}
