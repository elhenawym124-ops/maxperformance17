import { useCallback } from "react";
import { toast } from "sonner";
import { rebalanceLeadsApi, runLeadDistributionApi } from "./api";
import { errorMessage } from "./format";
import type { WorkloadEmployee } from "./types";
import type { UseConfirmationQueueResult } from "./useConfirmationQueue";

export function useSupervisorActions(queue: UseConfirmationQueueResult, isEn: boolean) {
  const handleRunDistribution = useCallback(async () => {
    try {
      const res = await runLeadDistributionApi();
      toast.success(
        res.message || (isEn ? `Distributed: ${res.distributedCount}` : `تم توزيع: ${res.distributedCount}`)
      );
      void queue.refresh();
      void queue.refreshWorkload();
    } catch (err) {
      toast.error(errorMessage(err, isEn ? "Distribution failed" : "فشل توزيع اللحجوزات"));
      throw err;
    }
  }, [isEn, queue.refresh, queue.refreshWorkload]);

  const handleRebalance = useCallback(
    async (employee: WorkloadEmployee) => {
      try {
        const res = await rebalanceLeadsApi(employee.id);
        toast.success(isEn ? `Moved ${res.reassignedCount} leads` : `تم نقل ${res.reassignedCount} حجز`);
        void queue.refresh();
        void queue.refreshWorkload();
      } catch (err) {
        toast.error(errorMessage(err, isEn ? "Could not move leads" : "فشل نقل اللحجوزات"));
        throw err;
      }
    },
    [isEn, queue.refresh, queue.refreshWorkload]
  );

  return { handleRunDistribution, handleRebalance };
}
