import React from "react";
import type { TFunction } from "i18next";
import { getStatusDisplay } from "../../../../utils/statusRegistry";
import {
  formatExitDateTime,
  getActorDisplay,
  type ExitMove,
} from "../preparationExitsApi";

interface ExitMovesProps {
  t: TFunction;
  lang: string;
  moves: ExitMove[];
}

export const ExitMoves: React.FC<ExitMovesProps> = ({ t, lang, moves }) => {
  if (moves.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {t("preparationExits.table.noMoves")}
      </p>
    );
  }

  return (
    <ol className="relative ms-2 space-y-2.5 border-s border-border/70 ps-4">
      {moves.map((move, index) => {
        const fromInfo = move.from ? getStatusDisplay(move.from) : null;
        const toInfo = getStatusDisplay(move.to);
        const actor = getActorDisplay(move.by, t);

        return (
          <li key={`${move.at}-${move.to}-${index}`} className="relative text-xs">
            <span
              className="absolute -start-[21px] top-1.5 size-2 rounded-full border border-card bg-petrol"
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                {fromInfo && (
                  <>
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${fromInfo.colorClass}`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${fromInfo.dotClass}`}
                        aria-hidden="true"
                      />
                      {fromInfo.label}
                    </span>
                    <span className="text-muted-foreground" aria-hidden="true">
                      ←
                    </span>
                  </>
                )}
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${toInfo.colorClass}`}
                >
                  <span
                    className={`size-1.5 rounded-full ${toInfo.dotClass}`}
                    aria-hidden="true"
                  />
                  {toInfo.label}
                </span>
              </div>

              <span className="text-muted-foreground">
                {actor.label}
                {actor.isAuto && (
                  <span className="ms-1 text-[11px] text-muted-foreground/80">
                    {t("preparationExits.autoTag")}
                  </span>
                )}
              </span>

              <span className="text-muted-foreground">
                {formatExitDateTime(move.at, lang)}
              </span>
            </div>

            {move.reason && (
              <p className="mt-0.5 text-muted-foreground break-words">
                {move.reason}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
};
