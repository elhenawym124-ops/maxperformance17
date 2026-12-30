import React from "react";
import { useTranslation } from "react-i18next";
import { usePreparationExits } from "./usePreparationExits";
import { ExitsToolbar } from "./components/ExitsToolbar";
import { ExitsGroups } from "./components/ExitsGroups";
import { ExitsContent } from "./components/ExitsContent";
import { ExitsSelectionBar } from "./components/ExitsSelectionBar";
import { ReturnConfirmDialog } from "./components/ReturnConfirmDialog";

const PreparationExitsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language || "ar";
  const state = usePreparationExits(t, lang);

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

        <div className={state.isSearching ? "" : "@6xl:flex"}>
          {!state.isSearching && (
            <ExitsGroups
              t={t}
              groups={state.data?.groups ?? []}
              total={state.data?.total ?? 0}
              selectedGroup={state.group}
              onSelectGroup={state.selectGroup}
            />
          )}

          <ExitsContent
            t={t}
            lang={lang}
            isSearching={state.isSearching}
            isPending={state.isPending}
            isFetching={state.isFetching}
            isError={state.isError}
            truncated={state.data?.truncated ?? false}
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
            onRequestReturn={(orderNumber) =>
              state.requestReturn([orderNumber])
            }
          />
        </div>

        <ExitsSelectionBar
          t={t}
          selectedCount={state.selectedOrderNumbers.size}
          onReturnSelected={() =>
            state.requestReturn(Array.from(state.selectedOrderNumbers))
          }
          onCopyNumbers={() => void state.copySelectedNumbers()}
          onClear={state.clearSelection}
        />
      </div>

      <ReturnConfirmDialog
        open={
          state.pendingReturnIds !== null && state.pendingReturnIds.length > 0
        }
        count={state.pendingReturnIds?.length ?? 0}
        isSubmitting={state.isReturning}
        onCancel={state.cancelReturn}
        onConfirm={state.confirmReturn}
      />
    </>
  );
};

export default PreparationExitsPage;
