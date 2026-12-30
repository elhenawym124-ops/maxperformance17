import React from "react";
import { Link } from "react-router-dom";
import type { TFunction } from "i18next";
import { ChevronDown, ChevronUp, ExternalLink, RotateCcw } from "lucide-react";
import {
  formatExitDateTime,
  getActorDisplay,
  getExactStatus,
  getOrderDetailsPath,
  getPrepQueueSearchPath,
  getRowDestination,
  getStatusInfo,
  type PreparationExitRow,
} from "../preparationExitsApi";
import { forgetStoredCarrierFilter } from "../../preparation/usePreparationCarrierFilter";
import { ExitMoves } from "./ExitMoves";
import { RowFlagsBadges, StatusPill } from "./StatusPill";

interface ExitsMobileListProps {
  t: TFunction;
  lang: string;
  statusNames: Record<string, string>;
  rows: PreparationExitRow[];
  isSearching: boolean;
  selectedOrderNumbers: ReadonlySet<string>;
  expandedRowId: string | null;
  onToggleSelect: (orderNumber: string) => void;
  onToggleExpand: (rowId: string) => void;
  onRequestReturn: (row: PreparationExitRow) => void;
}

export const ExitsMobileList: React.FC<ExitsMobileListProps> = ({
  t,
  lang,
  statusNames,
  rows,
  isSearching,
  selectedOrderNumbers,
  expandedRowId,
  onToggleSelect,
  onToggleExpand,
  onRequestReturn,
}) => {
  return (
    <ul className="divide-y divide-border/70 @4xl:hidden">
      {rows.map((row) => {
        const expanded = expandedRowId === row.id;
        const checked = selectedOrderNumbers.has(row.orderNumber);
        const canSelect = row.canReturn && !row.customerAsked;
        const fromInfo = row.fromStage
          ? getStatusInfo(row.fromStage, statusNames)
          : null;
        const destination = getRowDestination(row, statusNames, t);
        const exactStatus = getExactStatus(row, statusNames);
        const nowInfo = getStatusInfo(row.nowStatus, statusNames);
        const actor = getActorDisplay(row.by, t);

        return (
          <li
            key={row.id}
            className={`px-3 py-2.5 ${checked ? "bg-petrol-tint/40" : ""}`}
          >
            {isSearching && row.group === "in_queue" && (
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="font-medium text-petrol">
                  {t("preparationExits.table.inQueueAnswer")}
                </span>
                <Link
                  to={getPrepQueueSearchPath(row.orderNumber)}
                  onClick={forgetStoredCarrierFilter}
                  className="text-petrol underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 rounded"
                >
                  {t("preparationExits.table.openInPrep")}
                </Link>
              </div>
            )}

            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 pt-0.5">
                {canSelect && (
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleSelect(row.orderNumber)}
                    aria-label={t("preparationExits.table.selectOrder", {
                      orderNumber: row.orderNumber,
                    })}
                    className="size-4 shrink-0 rounded border-border accent-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                  />
                )}
                <span
                  dir="ltr"
                  className="font-mono tabular-nums text-sm font-semibold text-foreground"
                >
                  {row.orderNumber}
                </span>
              </div>

              <div className="flex flex-col items-end shrink-0">
                <StatusPill info={nowInfo} />
                {row.trackingNumber && (
                  <span
                    dir="ltr"
                    className="mt-0.5 font-mono tabular-nums text-xs text-muted-foreground"
                  >
                    {row.trackingNumber}
                  </span>
                )}
              </div>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-foreground">
              {fromInfo && (
                <>
                  <StatusPill info={fromInfo} compact />
                  <span className="text-muted-foreground" aria-hidden="true">
                    ←
                  </span>
                </>
              )}
              <span className="font-medium">{destination}</span>
              {exactStatus && (
                <span className="text-muted-foreground">{exactStatus}</span>
              )}
            </div>
            <RowFlagsBadges row={row} t={t} />

            {row.by && (
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
                <span>
                  {actor.label}
                  {actor.isAuto && (
                    <span className="ms-1">{t("preparationExits.autoTag")}</span>
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatExitDateTime(row.at, lang)}</span>
              </div>
            )}

            {(row.customerName || row.customerPhone) && (
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span>{row.customerName}</span>
                {row.customerPhone && (
                  <a
                    href={`tel:${row.customerPhone}`}
                    dir="ltr"
                    className="tabular-nums text-petrol"
                  >
                    {row.customerPhone}
                  </a>
                )}
              </div>
            )}

            {row.reason && (
              <p
                title={row.reason}
                className="mt-0.5 text-xs text-muted-foreground line-clamp-1"
              >
                {row.reason}
              </p>
            )}

            <div className="mt-2 flex items-center gap-1.5">
              {row.canReturn && (
                <button
                  type="button"
                  onClick={() => onRequestReturn(row)}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                >
                  <RotateCcw className="size-3.5" />
                  <span>{t("preparationExits.table.returnToPrep")}</span>
                </button>
              )}

              <Link
                to={getOrderDetailsPath(row.orderNumber)}
                className="inline-flex min-h-10 flex-1 items-center justify-center gap-1 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
              >
                <ExternalLink className="size-3.5" />
                <span>{t("preparationExits.table.openOrder")}</span>
              </Link>

              <button
                type="button"
                aria-expanded={expanded}
                aria-label={t("preparationExits.table.toggleMoves")}
                onClick={() => onToggleExpand(row.id)}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-transform hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
              >
                {expanded ? (
                  <ChevronUp className="size-4" />
                ) : (
                  <ChevronDown className="size-4" />
                )}
              </button>
            </div>

            {expanded && (
              <div className="mt-2.5 border-t border-border/70 pt-2.5">
                <ExitMoves
                  t={t}
                  lang={lang}
                  statusNames={statusNames}
                  moves={row.moves}
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
