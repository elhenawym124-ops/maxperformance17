import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  type FacebookAdsDecisionSummary,
  type FacebookAdsPerformanceSummary,
  type FacebookCampaign,
  type FacebookCampaignProfitReport,
  facebookAdsService,
} from "../../../services/facebookAdsService";
import { getApiErrorMessage } from "../../../utils/facebookAdsHelpers";

export type LoadCampaigns = (
  adAccountId?: string,
  forceRefresh?: boolean,
) => Promise<boolean | undefined>;

interface UseFacebookAdsDashboardDataArgs {
  activeAdAccountId: string;
  contextLoading: boolean;
  dateRange: { startDate: string; endDate: string };
  isEn: boolean;
  requiresAdAccountSelection: boolean;
  selectedAdAccountId: string;
}

export function useFacebookAdsDashboardData({
  activeAdAccountId,
  contextLoading,
  dateRange,
  isEn,
  requiresAdAccountSelection,
  selectedAdAccountId,
}: UseFacebookAdsDashboardDataArgs) {
  const [campaigns, setCampaigns] = useState<FacebookCampaign[]>([]);
  const [performanceSummary, setPerformanceSummary] =
    useState<FacebookAdsPerformanceSummary | null>(null);
  const [decisionSummary, setDecisionSummary] =
    useState<FacebookAdsDecisionSummary | null>(null);
  const [campaignProfit, setCampaignProfit] = useState<FacebookCampaignProfitReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const requestSeqRef = useRef(0);

  const updateCampaign = useCallback((updatedCampaign: FacebookCampaign) => {
    setCampaigns((prev) =>
      prev.map((campaign) =>
        campaign.id === updatedCampaign.id ? { ...campaign, ...updatedCampaign } : campaign,
      ),
    );
  }, []);

  const loadCampaigns = useCallback(
    async (adAccountId = selectedAdAccountId, forceRefresh = false) => {
      const reqId = ++requestSeqRef.current;

      if (!adAccountId) {
        try {
          setLoading(true);
          setCampaignsError(null);
          setSummaryError(null);
          const localCampaigns = await facebookAdsService.getCampaigns(undefined as any);
          if (reqId !== requestSeqRef.current) return;
          setCampaigns(localCampaigns || []);
        } catch (error: unknown) {
          if (reqId !== requestSeqRef.current) return;
          setCampaigns([]);
          setCampaignsError(
            getApiErrorMessage(error, isEn ? "Could not load campaigns" : "تعذر تحميل الحملات"),
          );
        } finally {
          if (reqId === requestSeqRef.current) setLoading(false);
        }
        if (reqId === requestSeqRef.current) {
          setPerformanceSummary(null);
          setDecisionSummary(null);
        }
        return;
      }

      try {
        setLoading(true);
        let campaignsFailed = false;
        let performanceFailed = false;
        setCampaignsError(null);
        setSummaryError(null);
        const campaignPromise = facebookAdsService
          .getCampaigns(adAccountId)
          .then((campaignData) => {
            if (reqId !== requestSeqRef.current) return [];
            setCampaignsError(null);
            setCampaigns(campaignData);
            setLoading(false);
            return campaignData;
          })
          .catch((err) => {
            campaignsFailed = true;
            console.error("Error loading campaigns:", err);
            if (reqId === requestSeqRef.current) {
              setLoading(false);
              setCampaignsError(
                getApiErrorMessage(
                  err,
                  isEn
                    ? "Could not receive campaign data from Meta. Please try again."
                    : "لم يتم استلام بيانات الحملات من Meta؛ حاول مرة أخرى.",
                ),
              );
            }
            return [];
          });

        const performancePromise = facebookAdsService
          .getAdsPerformanceSummary(
            dateRange.startDate,
            dateRange.endDate,
            adAccountId,
            forceRefresh,
          )
          .then((summary) => {
            if (reqId !== requestSeqRef.current) return null;
            setSummaryError(null);
            setPerformanceSummary(summary);
            return summary;
          })
          .catch((e) => {
            performanceFailed = true;
            console.warn("Performance summary fetch warning:", e);
            if (reqId === requestSeqRef.current) {
              setSummaryError(
                isEn
                  ? "Some performance data could not be loaded."
                  : "تعذر تحميل جزء من بيانات الأداء.",
              );
            }
            return null;
          });

        const decisionsPromise = facebookAdsService
          .getAdsDecisionSummary(
            dateRange.startDate,
            dateRange.endDate,
            adAccountId,
            forceRefresh,
          )
          .then((decisions) => {
            if (reqId !== requestSeqRef.current) return null;
            setDecisionSummary(decisions);
            return decisions;
          })
          .catch((e) => {
            console.warn("Decision summary fetch warning:", e);
            return null;
          });

        // Shown only with the spend of the same days: the profit takes one off the other.
        const profitPromise = Promise.all([
          facebookAdsService.getCampaignProfit({
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            adAccountId,
          }),
          performancePromise,
        ])
          .then(([profit, summary]) => {
            if (summary && reqId === requestSeqRef.current) setCampaignProfit(profit);
          })
          .catch((e) => console.warn("Campaign profit fetch warning:", e));

        await Promise.allSettled([
          campaignPromise,
          performancePromise,
          decisionsPromise,
          profitPromise,
        ]);
        return !campaignsFailed && !performanceFailed;
      } catch (error: unknown) {
        if (reqId === requestSeqRef.current) {
          const message = getApiErrorMessage(
            error,
            isEn
              ? "Could not receive campaign data from Meta. Please try again."
              : "لم يتم استلام بيانات الحملات من Meta؛ حاول مرة أخرى.",
          );
          setCampaignsError(message);
          toast.error(message);
        }
        return false;
      } finally {
        if (reqId === requestSeqRef.current) setLoading(false);
      }
    },
    [dateRange.endDate, dateRange.startDate, isEn, selectedAdAccountId],
  );

  useEffect(() => {
    // Orders of the days or the account shown before must not meet the new spend.
    setCampaignProfit(null);
    if (activeAdAccountId) {
      loadCampaigns(activeAdAccountId);
      return;
    }

    if (contextLoading) return;

    if (requiresAdAccountSelection) {
      setCampaigns([]);
      setPerformanceSummary(null);
      setDecisionSummary(null);
      setCampaignsError(null);
      setSummaryError(null);
      setLoading(false);
      // No ad account is linked, and the store may still get orders from ads.
      const reqId = ++requestSeqRef.current;
      facebookAdsService
        .getCampaignProfit({ startDate: dateRange.startDate, endDate: dateRange.endDate })
        .then((profit) => {
          if (reqId === requestSeqRef.current) setCampaignProfit(profit);
        })
        .catch((e: unknown) => console.warn("Campaign profit fetch warning:", e));
      return;
    }

    if (selectedAdAccountId) {
      loadCampaigns(selectedAdAccountId);
    }
  }, [
    activeAdAccountId,
    contextLoading,
    dateRange.endDate,
    dateRange.startDate,
    loadCampaigns,
    requiresAdAccountSelection,
    selectedAdAccountId,
  ]);

  return {
    campaigns,
    performanceSummary,
    decisionSummary,
    campaignProfit,
    loading,
    campaignsError,
    summaryError,
    loadCampaigns,
    updateCampaign,
  };
}
