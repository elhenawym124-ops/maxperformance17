import React from "react";
import { useTranslation } from "react-i18next";
import type { ScanEntry } from "./useHandoverScan";

const TONE = {
  OK: "border-success/40 bg-success/15 text-success",
  STOP: "border-destructive/40 bg-destructive/15 text-destructive",
  ALREADY: "border-warning/40 bg-warning/15 text-warning",
} as const;

export const verdictKey = (entry: ScanEntry): string => {
  const { result } = entry;
  if (!result) return "preparation.batches.verdict.STOP";
  if (result.verdict === "ALREADY" && result.reason === "OUT") {
    return "preparation.batches.verdict.ALREADY_OUT";
  }
  return `preparation.batches.verdict.${result.verdict}`;
};

export const ScanResultView: React.FC<{ entry: ScanEntry | null }> = ({ entry }) => {
  const { t } = useTranslation();
  const result = entry?.result ?? null;
  const tone = entry ? (result ? TONE[result.verdict] : TONE.STOP) : "border-border/70";

  return (
    <div
      role="status"
      aria-live="assertive"
      className={`min-h-40 rounded-xl border-2 p-4 text-center ${tone}`}
    >
      {entry ? (
        <div className="space-y-2">
          <div className="text-4xl font-bold">{t(verdictKey(entry))}</div>
          {result?.order ? (
            <div className="font-mono text-3xl font-semibold tabular-nums text-foreground">
              <bdi dir="ltr">{result.order.orderNumber}</bdi>
            </div>
          ) : null}
          {result?.order?.customerName ? (
            <div className="text-base text-foreground">{result.order.customerName}</div>
          ) : null}
          {result?.batchNumber ? (
            <div className="text-sm text-muted-foreground">
              {t("preparation.batches.batch", { number: result.batchNumber })}
            </div>
          ) : null}
          {result?.verdict === "STOP" && result.reason ? (
            <div className="text-lg font-semibold">
              {t(`preparation.batches.reason.${result.reason}`)}
            </div>
          ) : null}
          {result?.reason === "NOT_FOUND" || !result ? (
            <div className="font-mono text-base tabular-nums text-foreground">
              <bdi dir="ltr">{entry.code}</bdi>
            </div>
          ) : null}
          {entry.error ? <div className="text-base font-semibold">{entry.error}</div> : null}
        </div>
      ) : null}
    </div>
  );
};

export default ScanResultView;
