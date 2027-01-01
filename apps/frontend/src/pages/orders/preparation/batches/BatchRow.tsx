import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import BatchEquation from "./BatchEquation";
import BatchOrdersList from "./BatchOrdersList";
import { formatDay, formatTime } from "./helpers";
import type { Batch, BatchState } from "./types";

export const BatchRow: React.FC<{ batch: Batch }> = ({ batch }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState<BatchState | null>(null);
  const when = [batch.today ? "" : formatDay(batch.createdAt), formatTime(batch.createdAt)]
    .filter(Boolean)
    .join(" ");

  return (
    <li className="py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-semibold text-foreground">
          {t("preparation.batches.batch", { number: batch.number })}
        </span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{when}</span>
        {batch.createdByName ? (
          <span className="text-xs text-muted-foreground">{batch.createdByName}</span>
        ) : null}
      </div>
      <BatchEquation
        total={batch.total}
        counts={batch.counts}
        active={open}
        onPick={(state) => setOpen((current) => (current === state ? null : state))}
      />
      {open ? <BatchOrdersList batchId={batch.id} state={open} /> : null}
    </li>
  );
};

export default BatchRow;
