import { useCallback, useState } from "react";
import { toast } from "sonner";
import { bulkAssignLeadsApi } from "./api";
import { errorMessage } from "./format";
import type { QueueItem } from "./types";
import type { UseConfirmationQueueResult } from "./useConfirmationQueue";

export function useBatchActions(
  queue: UseConfirmationQueueResult,
  isEn: boolean,
  selectedItems: QueueItem[],
  onDone: () => void
) {
  const [batchBusy, setBatchBusy] = useState(false);

  const runBatch = useCallback(
    async (targetUserId: string | null, successLabel: string, failureLabel: string) => {
      if (batchBusy || selectedItems.length === 0) return;
      setBatchBusy(true);
      try {
        const res = await bulkAssignLeadsApi(selectedItems, targetUserId);
        const left = res.skippedCount > 0 ? (isEn ? `, ${res.skippedCount} left` : `، وفضل ${res.skippedCount}`) : "";
        toast.success(`${successLabel}: ${res.assignedCount}${left}`);
        onDone();
        void queue.refresh();
        void queue.refreshWorkload();
      } catch (err) {
        toast.error(errorMessage(err, failureLabel));
      } finally {
        setBatchBusy(false);
      }
    },
    [batchBusy, selectedItems, isEn, onDone, queue.refresh, queue.refreshWorkload]
  );

  const handleBatchAssign = useCallback(
    (userId: string) =>
      runBatch(userId, isEn ? "Assigned" : "تم التعيين", isEn ? "Bulk assignment failed" : "فشل التعيين الجماعي"),
    [runBatch, isEn]
  );

  const handleBatchAuto = useCallback(
    () =>
      runBatch(
        null,
        isEn ? "Distributed" : "تم التوزيع",
        isEn ? "Automatic distribution failed" : "فشل التوزيع التلقائي"
      ),
    [runBatch, isEn]
  );

  return { batchBusy, handleBatchAssign, handleBatchAuto };
}
