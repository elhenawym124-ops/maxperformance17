import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Skeleton } from "../../../../components/ui/skeleton";
import { fetchEducationLookup } from "../api";
import { useNow } from "../lifecycle";
import { filtersKey, parseQueueFilters, writeQueueFilters } from "./filters";
import { leadKey, phoneSearchKey } from "./format";
import type { BranchOption, QueueFilters, QueueItem } from "./types";
import { useConfirmationQueue } from "./useConfirmationQueue";
import { useLeadActions } from "./useLeadActions";
import { useBatchActions } from "./useBatchActions";
import { useSupervisorActions } from "./useSupervisorActions";
import { SupervisorStrip } from "./SupervisorStrip";
import { QueueToolbar } from "./QueueToolbar";
import { QueueRows } from "./QueueRows";
import { BatchBar } from "./BatchBar";
import { PaginationBar } from "./PaginationBar";
import { TeamReport } from "./TeamReport";
import { ConfirmationDialogs } from "./ConfirmationDialogs";

const DEFAULT_CALL_CYCLE = { maxCallsNoAnswer: 0, intervalMinutes: 0, requireCancelReason: false };
const MAX_SELECTION = 100;

export default function ConfirmationView({ isEn = false }: { isEn?: boolean }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = useMemo(() => parseQueueFilters(searchParams), [searchParams]);
  const filterKey = filtersKey(filters);
  const queue = useConfirmationQueue(filters);
  const now = useNow(60_000);

  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [selected, setSelected] = useState<Record<string, QueueItem>>({});
  const [reportOpen, setReportOpen] = useState(false);

  const leadActions = useLeadActions(queue, isEn);
  const selectedItems = Object.values(selected);
  const clearSelection = useCallback(() => setSelected({}), []);
  const listRef = useRef<HTMLElement>(null);
  const batchActions = useBatchActions(queue, isEn, selectedItems, clearSelection);
  const supervisorActions = useSupervisorActions(queue, isEn);

  const data = queue.data;
  const isSupervisor = data?.isSupervisor === true;
  const items = data?.items || [];
  const callCycle = data?.callCycle || DEFAULT_CALL_CYCLE;
  const employees = queue.workload?.employees || [];

  useEffect(() => {
    let alive = true;
    fetchEducationLookup()
      .then((lookup) => {
        if (!alive) return;
        const list = Array.isArray(lookup?.branches) ? lookup.branches : [];
        setBranches(list.map((branch: any) => ({ id: String(branch.id), name: String(branch.name || branch.id) })));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const previousFilterKey = useRef(filterKey);
  useEffect(() => {
    if (previousFilterKey.current !== filterKey) {
      previousFilterKey.current = filterKey;
      setSelected({});
    }
  }, [filterKey]);

  const onFiltersChange = useCallback(
    (patch: Partial<QueueFilters>, options?: { replace?: boolean }) => {
      const current = parseQueueFilters(searchParams);
      setSearchParams(writeQueueFilters(searchParams, { ...current, ...patch }), {
        replace: options?.replace,
      });
    },
    [searchParams, setSearchParams]
  );

  const toggleSelect = (item: QueueItem) => {
    const key = leadKey(item);
    if (selected[key]) {
      const next = { ...selected };
      delete next[key];
      setSelected(next);
      return;
    }
    if (Object.keys(selected).length >= MAX_SELECTION) {
      toast.error(isEn ? "Up to 100 leads can be selected" : "الحد الأقصى 100 حجز");
      return;
    }
    setSelected({ ...selected, [key]: item });
  };

  const toggleSelectAll = () => {
    const allSelected = items.length > 0 && items.every((item) => Boolean(selected[leadKey(item)]));
    const next = { ...selected };
    if (allSelected) {
      for (const item of items) delete next[leadKey(item)];
      setSelected(next);
      return;
    }
    let count = Object.keys(next).length;
    for (const item of items) {
      const key = leadKey(item);
      if (next[key]) continue;
      if (count >= MAX_SELECTION) {
        toast.error(isEn ? "Up to 100 leads can be selected" : "الحد الأقصى 100 حجز");
        break;
      }
      next[key] = item;
      count += 1;
    }
    setSelected(next);
  };

  const changePage = (page: number) => {
    onFiltersChange({ page });
    listRef.current?.scrollIntoView?.({ block: "start" });
  };

  const phoneKey = phoneSearchKey(filters.q);
  const showSamePhone = (phone: string) =>
    onFiltersChange({ bucket: "ALL", q: phoneSearchKey(phone), page: 1 });

  const hasFilters =
    filters.bucket !== "ALL" ||
    filters.assignee !== "all" ||
    Boolean(filters.branchId) ||
    Boolean(filters.locationType) ||
    Boolean(filters.q.trim());

  return (
    <>
      <section
        ref={listRef}
        className="@container w-full min-w-0 shrink-0 scroll-mt-3 overflow-clip rounded-xl border border-border/70 bg-card"
      >
        {isSupervisor ? (
          <SupervisorStrip
            isEn={isEn}
            workload={queue.workload}
            activeAssignee={filters.assignee}
            reportOpen={reportOpen}
            onToggleReport={() => setReportOpen((open) => !open)}
            onFilterAssignee={(assignee) => onFiltersChange({ assignee, page: 1 })}
            onRunDistribution={supervisorActions.handleRunDistribution}
            onRebalance={supervisorActions.handleRebalance}
          />
        ) : null}

        <QueueToolbar
          isEn={isEn}
          counts={data?.counts || null}
          filters={filters}
          branches={branches}
          onFiltersChange={onFiltersChange}
        />

        {isSupervisor && reportOpen ? <TeamReport isEn={isEn} /> : null}

        {queue.error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 px-3 py-2 text-xs text-destructive"
          >
            <span>{queue.error}</span>
            <button
              type="button"
              onClick={() => void queue.refresh()}
              className="inline-flex h-7 items-center rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </div>
        ) : null}

        {queue.loading && !data ? (
          <div className="flex flex-col gap-3 p-3">
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : items.length === 0 && data ? (
          <div className="flex flex-col items-center gap-3 px-3 py-12 text-center text-xs text-muted-foreground">
            <p>
              {hasFilters
                ? isEn
                  ? "Nothing matches these filters"
                  : "لا توجد نتائج مطابقة للفلاتر"
                : isEn
                  ? "No leads to confirm yet"
                  : "لا توجد حجوزات للتأكيد حالياً"}
            </p>
            {hasFilters ? (
              <button
                type="button"
                onClick={() =>
                  onFiltersChange({ bucket: "ALL", assignee: "all", branchId: "", locationType: "", q: "", page: 1 })
                }
                className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-card px-3 font-semibold text-foreground hover:bg-muted active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {isEn ? "Show all leads" : "عرض كل الحجوزات"}
              </button>
            ) : null}
          </div>
        ) : (
          <div aria-busy={queue.stale} className={queue.stale ? "opacity-50 transition-opacity" : ""}>
            <QueueRows
              items={items}
              isEn={isEn}
              callCycle={callCycle}
              now={now}
              isSupervisor={isSupervisor}
              employees={employees}
              selected={selected}
              busyKeys={leadActions.busyKeys}
              actions={leadActions.actions}
              onToggleSelect={toggleSelect}
              onSelectAll={toggleSelectAll}
              onShowSamePhone={phoneKey.length === 10 ? undefined : showSamePhone}
            />
            <PaginationBar
              total={data?.total || 0}
              page={data?.page || filters.page}
              limit={data?.limit || 25}
              isEn={isEn}
              onPageChange={changePage}
            />
          </div>
        )}

        <BatchBar
          isEn={isEn}
          selectedItems={selectedItems}
          employees={employees}
          busy={batchActions.batchBusy}
          onAssign={(userId) => void batchActions.handleBatchAssign(userId)}
          onAutoDistribute={() => void batchActions.handleBatchAuto()}
          onPlaceEvent={() =>
            leadActions.openPlaceEvent(
              selectedItems.map((item) => ({
                kind: item.kind,
                id: item.id,
                studentName: item.studentName,
              }))
            )
          }
          onClear={clearSelection}
        />
      </section>

      <ConfirmationDialogs
        isEn={isEn}
        callCycle={callCycle}
        leadActions={leadActions}
        onPlaceDone={() => {
          void queue.refresh();
          void queue.refreshWorkload();
        }}
      />
    </>
  );
}
