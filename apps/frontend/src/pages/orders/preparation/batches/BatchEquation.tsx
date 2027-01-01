import React from "react";
import { useTranslation } from "react-i18next";
import { equationParts, stateTone } from "./helpers";
import type { BatchState } from "./types";

interface Props {
  total: number;
  counts: Record<BatchState, number>;
  onPick?: (state: BatchState) => void;
  active?: BatchState | null;
}

/** `total = 100 label + 4 label ...`: only the states that are not zero. */
export const BatchEquation: React.FC<Props> = ({ total, counts, onPick, active }) => {
  const { t } = useTranslation();
  const parts = equationParts(counts);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm">
      <span className="font-mono font-semibold tabular-nums text-foreground">{total}</span>
      <span className="text-muted-foreground">=</span>
      {parts.map(({ state, count }, index) => {
        const body = (
          <>
            <span className="font-mono tabular-nums">{count}</span>{" "}
            {t(`preparation.batches.state.${state}`)}
          </>
        );
        return (
          <React.Fragment key={state}>
            {index > 0 ? <span className="text-muted-foreground">+</span> : null}
            {onPick ? (
              <button
                type="button"
                aria-pressed={active === state}
                onClick={() => onPick(state)}
                className={`rounded-md px-1 py-0.5 transition active:scale-[0.97] hover:bg-muted/70 ${stateTone(state)} ${
                  active === state ? "bg-muted underline" : ""
                }`}
              >
                {body}
              </button>
            ) : (
              <span className={stateTone(state)}>{body}</span>
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
};

export default BatchEquation;
