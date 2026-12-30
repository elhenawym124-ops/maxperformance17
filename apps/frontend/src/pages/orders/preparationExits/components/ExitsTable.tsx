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

interface ExitsTableProps {
  t: TFunction;
  lang: string;
  rows: PreparationExitRow[];
  isSearching: boolean;
  selectedOrderNumbers: ReadonlySet<string>;
  expandedRowId: string | null;
  onToggleSelect: (orderNumber: string) => void;
  onToggleSelectAll: () => void;
  onToggleExpand: (rowId: string) => void;
  onRequestReturn: (orderNumber: string) => void;
}

const isInteractiveTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("a, button, input, label, select, textarea"));
};

export const ExitsTable: React.FC<ExitsTableProps> = ({
  t,
  lang,
  rows,
  isSearching,
  selectedOrderNumbers,
  expandedRowId,
  onToggleSelect,
  onToggleSelectAll,
  onToggleExpand,
  onRequestReturn,
}) => {
  const selectable = rows.filter((row) => row.canReturn);
  const allSelected =
    selectable.length > 0 &&
    selectable.every((row) => selectedOrderNumbers.has(row.orderNumber));

  return (
    <div className="hidden @4xl:block overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border/70 bg-muted/40 text-xs font-medium text-muted-foreground">
            <th className="w-10 px-2 py-2.5 text-start">
              {selectable.length > 0 && (
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={onToggleSelectAll}
                  aria-label={t("preparationExits.table.selectAll")}
                  className="size-4 rounded border-border accent-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                />
              )}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.order")}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.wasIn")}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.wentTo")}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.movedBy")}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.when")}
            </th>
            <th className="px-2 py-2.5 text-start">
              {t("preparationExits.table.now")}
            </th>
            <th className="px-2 py-2.5 text-end">
              {t("preparationExits.table.actions")}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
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
              <React.Fragment key={row.id}>
                <tr
                  onClick={(e) => {
                    if (!isInteractiveTarget(e.target)) {
                      onToggleExpand(row.id);
                    }
                  }}
                  className={`cursor-pointer transition-colors hover:bg-muted/40 ${
                    checked ? "bg-petrol-tint/40" : ""
                  }`}
                >
                  <td className="px-2 py-3 align-top">
                    {row.canReturn && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleSelect(row.orderNumber)}
                        aria-label={t("preparationExits.table.selectOrder", {
                          orderNumber: row.orderNumber,
                        })}
                        className="mt-0.5 size-4 rounded border-border accent-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                      />
                    )}
                  </td>

                  <td className="px-2 py-3 align-top">
                    {isSearching && row.group === "in_queue" && (
                      <div className="mb-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium text-petrol">
                          {t("preparationExits.table.inQueueAnswer")}
                        </span>
                        <Link
                          to={getPrepQueueSearchPath(row.orderNumber)}
                          onClick={forgetStoredCarrierFilter}
                          className="text-petrol underline underline-offset-2 hover:text-petrol-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40 rounded"
                        >
                          {t("preparationExits.table.openInPrep")}
                        </Link>
                      </div>
                    )}
                    <div
                      dir="ltr"
                      className="font-mono tabular-nums font-semibold text-foreground text-start w-fit"
                    >
                      {row.orderNumber}
                    </div>
                    {row.customerName && (
                      <div className="mt-0.5 text-xs text-muted-foreground truncate max-w-[180px]">
                        {row.customerName}
                      </div>
                    )}
                    {row.customerPhone && (
                      <a
                        href={`tel:${row.customerPhone}`}
                        dir="ltr"
                        className="mt-0.5 block w-fit text-xs tabular-nums text-muted-foreground hover:text-petrol"
                      >
                        {row.customerPhone}
                      </a>
                    )}
                  </td>

                  <td className="px-2 py-3 align-top">
                    {fromInfo ? (
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${fromInfo.colorClass}`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${fromInfo.dotClass}`}
                          aria-hidden="true"
                        />
                        {fromInfo.label}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>

                  <td className="px-2 py-3 align-top">
                    <div className="font-medium text-foreground whitespace-nowrap">
                      {groupLabel}
                    </div>
                    {exactStatus && (
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {exactStatus}
                      </div>
                    )}
                  </td>

                  <td className="px-2 py-3 align-top max-w-[220px]">
                    <div className="text-foreground">
                      <span>{actor.label}</span>
                      {actor.isAuto && (
                        <span className="ms-1.5 text-xs text-muted-foreground">
                          {t("preparationExits.autoTag")}
                        </span>
                      )}
                    </div>
                    {row.reason && (
                      <div
                        title={row.reason}
                        className="mt-0.5 text-xs text-muted-foreground line-clamp-1"
                      >
                        {row.reason}
                      </div>
                    )}
                  </td>

                  <td className="px-2 py-3 align-top whitespace-nowrap text-xs text-muted-foreground">
                    {formatExitDateTime(row.at, lang)}
                  </td>

                  <td className="px-2 py-3 align-top">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${nowInfo.colorClass}`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${nowInfo.dotClass}`}
                        aria-hidden="true"
                      />
                      {nowInfo.label}
                    </span>
                  </td>

                  <td className="px-2 py-3 align-top">
                    <div className="flex items-center justify-end gap-1.5">
                      {row.canReturn && (
                        <button
                          type="button"
                          onClick={() => onRequestReturn(row.orderNumber)}
                          className="inline-flex min-h-8 items-center gap-1 rounded-md border border-border/70 bg-background px-2.5 text-xs font-medium text-foreground whitespace-nowrap transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                        >
                          <RotateCcw className="size-3.5" />
                          <span>{t("preparationExits.table.returnToPrep")}</span>
                        </button>
                      )}

                      <Link
                        to={getOrderDetailsPath(row.orderNumber)}
                        aria-label={t("preparationExits.table.openOrder")}
                        title={t("preparationExits.table.openOrder")}
                        className="inline-flex size-8 items-center justify-center rounded-md border border-border/70 bg-background text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                      >
                        <ExternalLink className="size-3.5" />
                      </Link>

                      <button
                        type="button"
                        aria-expanded={expanded}
                        aria-label={t("preparationExits.table.toggleMoves")}
                        onClick={() => onToggleExpand(row.id)}
                        className="inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-transform hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
                      >
                        {expanded ? (
                          <ChevronUp className="size-4" />
                        ) : (
                          <ChevronDown className="size-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>

                {expanded && (
                  <tr className="bg-muted/20">
                    <td colSpan={8} className="px-6 py-3">
                      <ExitMoves t={t} lang={lang} moves={row.moves} />
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
