import React from "react";
import { useTranslation } from "react-i18next";
import { usePreparationExits } from "./usePreparationExits";
import { ExitsToolbar } from "./components/ExitsToolbar";
import { ExitsAttention } from "./components/ExitsAttention";
import { ExitsMonthlyCancels } from "./components/ExitsMonthlyCancels";
import { ExitsGroups } from "./components/ExitsGroups";
import { ExitsContent } from "./components/ExitsContent";
import { ExitsSelectionBar } from "./components/ExitsSelectionBar";
import { ReturnConfirmDialog } from "./components/ReturnConfirmDialog";

const PreparationExitsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "ar";
  const state = usePreparationExits(t, lang);

  const shippedCount =
    state.data?.groups.find((item) => item.key === "shipped")?.count ?? 0;

  return (
    <>
      <div className="@container rounded-xl border border-border/70 bg-card overflow-x-clip">
        <ExitsToolbar
          t={t}
          inQueue={state.data?.inQueue ?? 0}
          isFetching={state.isFetching}
          isExporting={state.isExporting}
          searchInput={state.searchInput}
          isSearching={state.isSearching}
          from={state.from}
          to={state.to}
          searchInputRef={state.searchInputRef}
          onSearchChange={state.setSearchInput}
          onClearSearch={() => state.setSearchInput("")}
          onRefresh={() => void state.refetch()}
          onExport={() => void state.exportAll()}
          onRangeChange={state.setRange}
        />

        {!state.isSearching && (
          <ExitsAttention
            t={t}
            items={state.data?.attention ?? []}
            selectedFlag={state.flag}
            onSelectFlag={state.selectFlag}
          />
        )}

        {!state.isSearching && (
          <ExitsMonthlyCancels
            t={t}
            lang={lang}
            companyId={state.companyId}
            month={state.to.slice(0, 7)}
          />
        )}

        <div className={state.isSearching ? "" : "@6xl:flex"}>
          {!state.isSearching && (
            <ExitsGroups
              t={t}
              groups={state.data?.groups ?? []}
              notShipped={state.data?.notShipped ?? 0}
              shippedEarly={state.data?.shippedEarly ?? 0}
              inside={state.data?.inside ?? 0}
              selectedGroup={state.group}
              selectedFlag={state.flag}
              early={state.early}
              filtersOpen={state.filtersOpen}
              hasActiveFilter={state.hasActiveFilter}
              onSelectGroup={state.selectGroup}
              onToggleFilters={state.toggleFilters}
            />
          )}

          <ExitsContent
            t={t}
            lang={lang}
            statusNames={state.statusNames}
            isSearching={state.isSearching}
            isPending={state.isPending}
            isFetching={state.isFetching}
            isError={state.isError}
            truncated={state.data?.truncated ?? false}
            selectedGroup={state.group}
            selectedFlag={state.flag}
            notShipped={state.data?.notShipped ?? 0}
            shippedCount={shippedCount}
            filtersOpen={state.filtersOpen}
            stage={state.stage}
            actor={state.actor}
            stages={state.data?.stages ?? []}
            actors={state.data?.actors ?? []}
            rows={state.rows}
            pagination={state.data?.pagination}
            page={state.page}
            selectedOrderNumbers={state.selectedOrderNumbers}
            expandedRowId={state.expandedRowId}
            onStageChange={state.setStage}
            onActorChange={state.setActor}
            onPageChange={state.setPage}
            onRetry={() => void state.refetch()}
            onToggleSelect={state.toggleSelect}
            onToggleSelectAll={state.toggleSelectAll}
            onToggleExpand={state.toggleExpand}
            onRequestReturn={state.requestReturn}
          />
        </div>

        <ExitsSelectionBar
          t={t}
          selectedCount={state.selectedOrderNumbers.size}
          onReturnSelected={state.requestReturnSelected}
          onCopyNumbers={() => void state.copySelectedNumbers()}
          onClear={state.clearSelection}
        />
      </div>

      <ReturnConfirmDialog
        rows={state.pendingReturnRows}
        isSubmitting={state.isReturning}
        onCancel={state.cancelReturn}
        onConfirm={state.confirmReturn}
      />
    </>
  );
};

export default PreparationExitsPage;
