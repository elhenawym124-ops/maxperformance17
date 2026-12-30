import React from "react";
import type { TFunction } from "i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getStatusDisplay } from "../../../../utils/statusRegistry";
import {
  getActorDisplay,
  type ExitActorSummary,
  type ExitStageSummary,
  type PreparationExitRow,
  type PreparationExitsPagination,
} from "../preparationExitsApi";
import { ExitsTable } from "./ExitsTable";
import { ExitsMobileList } from "./ExitsMobileList";

interface ExitsContentProps {
  t: TFunction;
  lang: string;
  isSearching: boolean;
  isPending: boolean;
  isFetching: boolean;
  isError: boolean;
  truncated: boolean;
  stage: string;
  actor: string;
  stages: ExitStageSummary[];
  actors: ExitActorSummary[];
  rows: PreparationExitRow[];
  pagination?: PreparationExitsPagination;
  page: number;
  selectedOrderNumbers: ReadonlySet<string>;
  expandedRowId: string | null;
  onStageChange: (value: string) => void;
  onActorChange: (value: string) => void;
  onPageChange: (nextPage: number) => void;
  onRetry: () => void;
  onToggleSelect: (orderNumber: string) => void;
  onToggleSelectAll: () => void;
  onToggleExpand: (rowId: string) => void;
  onRequestReturn: (orderNumber: string) => void;
}

export const ExitsContent: React.FC<ExitsContentProps> = ({
  t,
  lang,
  isSearching,
  isPending,
  isFetching,
  isError,
  truncated,
  stage,
  actor,
  stages,
  actors,
  rows,
  pagination,
  page,
  selectedOrderNumbers,
  expandedRowId,
  onStageChange,
  onActorChange,
  onPageChange,
  onRetry,
  onToggleSelect,
  onToggleSelectAll,
  onToggleExpand,
  onRequestReturn,
}) => {
  const totalPages = pagination?.pages ?? 1;

  return (
    <div className="min-w-0 flex-1">
      {!isSearching && (
        <div className="grid grid-cols-2 gap-2 border-b border-border/70 px-3 py-2.5 sm:flex sm:px-5">
          <select
            aria-label={t("preparationExits.filters.wasIn")}
            value={stage}
            onChange={(e) => onStageChange(e.target.value)}
            className="h-10 min-w-0 rounded-lg sm:h-9 sm:min-w-[180px] border border-border/70 bg-background px-2.5 text-sm text-foreground focus-visible:border-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/30"
          >
            <option value="">{t("preparationExits.filters.anyStage")}</option>
            {stages.map((item) => (
              <option key={item.code} value={item.code}>
                {`${getStatusDisplay(item.code).label} (${item.count})`}
              </option>
            ))}
          </select>
          <select
            aria-label={t("preparationExits.filters.movedBy")}
            value={actor}
            onChange={(e) => onActorChange(e.target.value)}
            className="h-10 min-w-0 rounded-lg sm:h-9 sm:min-w-[180px] border border-border/70 bg-background px-2.5 text-sm text-foreground focus-visible:border-petrol focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/30"
          >
            <option value="">{t("preparationExits.filters.anyActor")}</option>
            {actors.map((item) => {
              const display = getActorDisplay(
                { name: item.name, kind: item.kind },
                t,
              );
              return (
                <option key={item.key} value={item.key}>
                  {`${display.label} (${item.count})`}
                </option>
              );
            })}
          </select>
        </div>
      )}

      {!isSearching && truncated && (
        <div className="border-b border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground sm:px-5">
          {t("preparationExits.truncatedNotice")}
        </div>
      )}

      {isPending ? (
        <div className="divide-y divide-border/70" aria-busy="true">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="flex items-center gap-4 px-3 py-3.5 sm:px-5 animate-pulse"
            >
              <div className="h-4 w-24 rounded bg-muted" />
              <div className="h-4 w-20 rounded bg-muted" />
              <div className="h-4 flex-1 rounded bg-muted" />
              <div className="h-4 w-20 rounded bg-muted hidden sm:block" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <p className="text-sm font-medium text-destructive">
            {t("preparationExits.states.error")}
          </p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border/70 bg-background px-4 text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            {t("preparationExits.states.retry")}
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="px-4 py-12 text-center text-sm text-muted-foreground">
          {isSearching
            ? t("preparationExits.states.emptySearch")
            : t("preparationExits.states.emptyPeriod")}
        </div>
      ) : (
        <>
          <ExitsTable
            t={t}
            lang={lang}
            rows={rows}
            isSearching={isSearching}
            selectedOrderNumbers={selectedOrderNumbers}
            expandedRowId={expandedRowId}
            onToggleSelect={onToggleSelect}
            onToggleSelectAll={onToggleSelectAll}
            onToggleExpand={onToggleExpand}
            onRequestReturn={onRequestReturn}
          />
          <ExitsMobileList
            t={t}
            lang={lang}
            rows={rows}
            isSearching={isSearching}
            selectedOrderNumbers={selectedOrderNumbers}
            expandedRowId={expandedRowId}
            onToggleSelect={onToggleSelect}
            onToggleExpand={onToggleExpand}
            onRequestReturn={onRequestReturn}
          />
        </>
      )}

      {pagination && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-border/70 px-3 py-2.5 sm:px-5">
          <button
            type="button"
            disabled={page <= 1 || isFetching}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            <ChevronRight className="size-4 rtl:rotate-0 ltr:rotate-180" />
            <span>{t("preparationExits.pagination.previous")}</span>
          </button>

          <span className="font-mono tabular-nums text-sm text-muted-foreground">
            {`${page} / ${totalPages}`}
          </span>

          <button
            type="button"
            disabled={page >= totalPages || isFetching}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-lg border border-border/70 bg-background px-3 text-sm font-medium text-foreground transition-transform hover:bg-muted active:scale-[0.97] disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-petrol/40"
          >
            <span>{t("preparationExits.pagination.next")}</span>
            <ChevronLeft className="size-4 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>
      )}
    </div>
  );
};
