import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../../../hooks/useAuthSimple";
import { socketService } from "../../../../services/socketService";
import {
  approvePrepRequest,
  fetchPrepRequests,
  prepRequestErrorMessage,
  rejectPrepRequest,
  waybillDonePrepRequest,
  withdrawPrepRequest,
} from "./api";
import { pendingOldestFirst } from "./helpers";
import { DISABLED_STATE, type PreparationRequestsState } from "./context";
import { useRequestBeep } from "./useRequestBeep";

export const PREP_REQUESTS_KEY = "preparation-requests";

/** Invalidates this feature's queries and the preparation orders list. */
export const useInvalidatePrepRequests = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const companyId = user?.companyId || "default";
  return useCallback(() => {
    queryClient.invalidateQueries({ queryKey: [PREP_REQUESTS_KEY] });
    queryClient.invalidateQueries({ queryKey: ["preparation-queue", companyId, "orders"] });
  }, [queryClient, companyId]);
};

export const usePreparationRequests = (): PreparationRequestsState => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const invalidate = useInvalidatePrepRequests();
  const companyId = user?.companyId || undefined;
  const isMerchantUser = user?.role === "MERCHANT";
  const active = Boolean(user) && !isMerchantUser;
  const [focusId, setFocusId] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);

  const query = useQuery({
    queryKey: [PREP_REQUESTS_KEY, companyId],
    queryFn: fetchPrepRequests,
    enabled: active,
    refetchInterval: 60_000,
  });

  useEffect(() => {
    if (!active) return undefined;
    socketService.on("preparation:request", invalidate);
    return () => {
      socketService.off("preparation:request", invalidate);
    };
  }, [active, invalidate]);

  const data = active && query.data?.enabled ? query.data : null;
  const pending = useMemo(() => pendingOldestFirst(data?.requests ?? []), [data]);
  const pendingByOrder = useMemo(() => {
    const map = new Map<string, (typeof pending)[number]>();
    pending.forEach((r) => map.set(r.order.orderNumber, r));
    return map;
  }, [pending]);

  useRequestBeep(
    pending.map((r) => r.id),
    Boolean(data),
  );

  const mutation = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onError: (error) =>
      toast.error(prepRequestErrorMessage(error, t("preparation.requests.genericError"))),
    onSettled: invalidate,
  });

  const run = useCallback(
    async (fn: () => Promise<unknown>) => {
      try {
        await mutation.mutateAsync(fn);
        return true;
      } catch {
        return false;
      }
    },
    [mutation],
  );

  if (!data) return DISABLED_STATE;

  return {
    enabled: true,
    reasons: data.reasons,
    requests: data.requests,
    pending,
    pendingByOrder,
    focusId,
    setFocusId,
    busy: mutation.isPending,
    paused,
    setPaused,
    approve: (r) => run(() => approvePrepRequest(r.id, r.updatedAt)),
    reject: (input) => run(() => rejectPrepRequest(input)),
    withdraw: (id) => run(() => withdrawPrepRequest(id)),
    waybillDone: (id) => run(() => waybillDonePrepRequest(id)),
  };
};
