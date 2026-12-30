import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../services/apiClient";
import { useAuth } from "./useAuthSimple";
import { shouldRetryDashboard } from "../pages/dashboard/loadFailure";
import type { DashboardResponse } from "../pages/dashboard/types";

interface UseDashboardOptions {
  startDate?: string;
  endDate?: string;
}

/** The server answers in about a second, so a longer wait means the request got lost on the way. */
const REQUEST_TIMEOUT_MS = 12_000;

export function useDashboardData(options?: UseDashboardOptions) {
  const { startDate, endDate } = options ?? {};
  const { user } = useAuth();
  const companyId = user?.companyId || user?.company?.id || "unknown";

  return useQuery<DashboardResponse>({
    queryKey: ["company-dashboard", companyId, startDate, endDate],
    queryFn: async ({ signal }) => {
      const params: Record<string, string> = {};
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      const response = await apiClient.get<DashboardResponse>("/company-dashboard", {
        params,
        signal,
        timeout: REQUEST_TIMEOUT_MS,
        _skipErrorToast: true, // the page says it itself
      });
      return response.data;
    },
    retry: shouldRetryDashboard,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
    placeholderData: (prev) => prev,
  });
}
