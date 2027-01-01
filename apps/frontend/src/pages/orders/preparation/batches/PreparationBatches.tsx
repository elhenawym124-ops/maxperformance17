import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { usePreparationRequestsContext } from "../requests/context";
import BatchEquation from "./BatchEquation";
import BatchRow from "./BatchRow";
import HandoverScanDialog from "./HandoverScanDialog";
import { sumBatches } from "./helpers";
import { useInvalidateBatches, usePreparationBatches } from "./usePreparationBatches";

export const PreparationBatches: React.FC = () => {
  const { t } = useTranslation();
  const { enabled, setPaused } = usePreparationRequestsContext();
  const { batches } = usePreparationBatches();
  const invalidate = useInvalidateBatches();
  const [listOpen, setListOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  if (!enabled) return null;

  const todays = batches.filter((b) => b.today);
  const sum = sumBatches(todays);

  return (
    <div className="border-y border-border/70 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {todays.length > 0 ? (
          <>
            <span className="text-sm font-semibold text-foreground">
              {t("preparation.batches.today")}
            </span>
            <div className="min-w-0 flex-1">
              <BatchEquation total={sum.total} counts={sum.counts} />
            </div>
          </>
        ) : (
          <div className="flex-1" />
        )}
        <button
          type="button"
          onClick={() => {
            setScanOpen(true);
            setPaused(true);
          }}
          className="inline-flex min-h-10 items-center rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition active:scale-[0.97]"
        >
          {t("preparation.batches.scan")}
        </button>
        {batches.length > 0 ? (
          <button
            type="button"
            aria-expanded={listOpen}
            aria-label={String(t("preparation.batches.toggle"))}
            onClick={() => setListOpen((v) => !v)}
            className="inline-flex size-10 items-center justify-center rounded-lg border border-border/70 text-muted-foreground transition active:scale-[0.97]"
          >
            <ChevronDown className={`size-4 transition ${listOpen ? "rotate-180" : ""}`} />
          </button>
        ) : null}
      </div>
      {listOpen && batches.length > 0 ? (
        <ul className="mt-2 divide-y divide-border/70 border-t border-border/70">
          {batches.map((batch) => (
            <BatchRow key={batch.id} batch={batch} />
          ))}
        </ul>
      ) : null}
      <HandoverScanDialog
        open={scanOpen}
        onClose={() => {
          setScanOpen(false);
          setPaused(false);
          void invalidate();
        }}
      />
    </div>
  );
};

export default PreparationBatches;
