import React, { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePreparationRequestsContext } from "./context";
import { countRequests, filterRequests, parseChip, REQUEST_CHIPS, type RequestChip } from "./helpers";
import PreparationRequestsList from "./PreparationRequestsList";

/** Chips row above the orders table. Shows the chosen list instead of `children`. */
export const PreparationRequestsPanel: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { t } = useTranslation();
  const { enabled, requests } = usePreparationRequestsContext();
  const [searchParams] = useSearchParams();
  const [active, setActive] = useState<RequestChip | null>(() =>
    parseChip(searchParams.get("requests")),
  );

  if (!enabled || requests.length === 0) return <>{children}</>;

  const counts = countRequests(requests);
  const rows = active ? filterRequests(requests, active) : [];

  return (
    <>
      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 no-scrollbar">
        {REQUEST_CHIPS.map((chip) => {
          const isActive = active === chip;
          return (
            <button
              key={chip}
              type="button"
              aria-pressed={isActive}
              onClick={() => setActive(isActive ? null : chip)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium whitespace-nowrap transition active:scale-[0.98] ${
                isActive
                  ? "bg-primary text-primary-foreground shadow-xs font-semibold"
                  : "border border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              }`}
            >
              <span>{t(`preparation.requests.chips.${chip}`)}</span>
              <span
                className={`inline-flex items-center justify-center rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                  isActive ? "bg-white/20 text-white" : "bg-muted text-foreground"
                }`}
              >
                {counts[chip]}
              </span>
            </button>
          );
        })}
      </div>
      {rows.length > 0 ? <PreparationRequestsList requests={rows} /> : children}
    </>
  );
};

export default PreparationRequestsPanel;
