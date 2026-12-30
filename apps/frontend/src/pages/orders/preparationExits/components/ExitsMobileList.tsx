import React from "react";
import { Link } from "react-router-dom";
import type { TFunction } from "i18next";
import { ChevronDown, ChevronUp, ExternalLink, RotateCcw } from "lucide-react";
import { getStatusDisplay } from "../../../../utils/statusRegistry";
import {
  formatExitDateTime,
  getActorDisplay,
  getExactStatus,
  getGroupLabel,
  getOrderDetailsPath,
  getPrepQueueSearchPath,
  type PreparationExitRow,
} from "../preparationExitsApi";
import { forgetStoredCarrierFilter } from "../../preparation/usePreparationCarrierFilter";
import { ExitMoves } from "./ExitMoves";

interface ExitsMobileListProps {
  t: TFunction;
  lang: string;
  rows: PreparationExitRow[];
  isSearching: boolean;
  selectedOrderNumbers: ReadonlySet<string>;
  expandedRowId: string | null;
  onToggleSelect: (orderNumber: string) => void;
  onToggleExpand: (rowId: string) => void;
  onRequestReturn: (orderNumber: string) => void;
}

export const ExitsMobileList: React.FC<ExitsMobileListProps> = ({
  t,
  lang,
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
        const fromInfo = row.fromStage
          ? getStatusDisplay(row.fromStage)
          : null;
        const exactStatus = getExactStatus(row);
        const nowInfo = getStatusDisplay(row.nowStatus);
        const groupLabel = getGroupLabel(row.group, t);
        const actor = getActorDisplay(row.by, t);

        return (
          <li
            key={row.id}
            className={`px-3 py-3 ${checked ? "bg-petrol-tint/40" : ""}`}
          >
            {isSearching && row.group === "in_queue" && (
              <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs">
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

            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {row.canReturn && (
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

              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${nowInfo.colorClass}`}
              >
                <span
                  className={`size-1.5 rounded-full ${nowInfo.dotClass}`}
                  aria-hidden="true"
                />
                {nowInfo.label}
              </span>
            </div>

            <div className="mt-1.5 text-sm text-foreground">
              <span>
                {fromInfo
                  ? t("preparationExits.table.movedSummary", {
                      from: fromInfo.label,
                      to: groupLabel,
                    })
                  : t("preparationExits.table.wentSummary", {
                      to: groupLabel,
                    })}
              </span>
              {exactStatus && (
                <span className="ms-1.5 text-xs text-muted-foreground">
                  {exactStatus}
                </span>
              )}
            </div>

            {row.by && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                <span>
                  {actor.label}
                  {actor.isAuto && (
                    <span className="ms-1">{t("preparationExits.autoTag")}</span>
                  )}
                </span>
                <span>{formatExitDateTime(row.at, lang)}</span>
              </div>
            )}

            {(row.customerName || row.customerPhone) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                <span>{row.customerName}</span>
                <a href={`tel:${row.customerPhone}`} dir="ltr" className="tabular-nums text-petrol">
                  {row.customerPhone}
                </a>
              </div>
            )}

            {row.reason && (
              <p
                title={row.reason}
                className="mt-1 text-xs text-muted-foreground line-clamp-1"
              >
                {row.reason}
              </p>
            )}

            <div className="mt-2.5 flex items-center gap-2">
              {row.canReturn && (
                <button
                  type="button"
                  onClick={() => onRequestReturn(row.orderNumber)}
                  className="inline-flex min-h-10 flex-1 items-center sm:flex-none justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                >
                  <RotateCcw className="size-3.5" />
                  <span>{t("preparationExits.table.returnToPrep")}</span>
                </button>
              )}

              <Link
                to={getOrderDetailsPath(row.orderNumber)}
                className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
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
              <div className="mt-3 border-t border-border/70 pt-3">
                <ExitMoves t={t} lang={lang} moves={row.moves} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
