import { useCallback, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../../../../hooks/useAuthSimple";
import { socketService } from "../../../../services/socketService";
import { usePreparationRequestsContext } from "../requests/context";
import { fetchBatches, fetchBatchOrders } from "./api";

export const PREP_BATCHES_KEY = "preparation-batches";

export const useInvalidateBatches = () => {
  const queryClient = useQueryClient();
  return useCallback(
    () => queryClient.invalidateQueries({ queryKey: [PREP_BATCHES_KEY] }),
    [queryClient],
  );
};

export const usePreparationBatches = () => {
  const { user } = useAuth();
  const { enabled } = usePreparationRequestsContext();
  const invalidate = useInvalidateBatches();
  const companyId = user?.companyId || undefined;

  const query = useQuery({
    queryKey: [PREP_BATCHES_KEY, companyId],
    queryFn: fetchBatches,
    enabled,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!enabled) return undefined;
    socketService.on("preparation:request", invalidate);
    return () => {
      socketService.off("preparation:request", invalidate);
    };
  }, [enabled, invalidate]);

  return { enabled, batches: enabled && query.data?.enabled ? query.data.batches : [] };
};

export const useBatchOrders = (batchId: string, open: boolean) => {
  const { user } = useAuth();
  const companyId = user?.companyId || undefined;
  return useQuery({
    queryKey: [PREP_BATCHES_KEY, companyId, "detail", batchId],
    queryFn: () => fetchBatchOrders(batchId),
    enabled: open,
  });
};
