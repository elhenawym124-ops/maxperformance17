import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import MediaBuyerCopilotWidget from "../../components/advertising/MediaBuyerCopilotWidget";
import { useFacebookAdsAccountContext } from "../../hooks/useFacebookAdsAccountContext";
import { facebookAdsService } from "../../services/facebookAdsService";
import { getApiErrorMessage } from "../../utils/facebookAdsHelpers";
import {
  getFacebookAdsDateLabel,
  getFacebookAdsDatePresets,
  isFacebookAdsExplicitDateRange,
  type FacebookAdsDatePreset,
  readStoredFacebookAdsFilters,
  resolveFacebookAdsDateRange,
  writeStoredFacebookAdsFilters,
} from "../../utils/facebookAdsReportFilters";
import type { DashboardFilters } from "../../utils/facebookAdsDashboardTypes";
import FacebookAdsDashboardContent from "./facebook-ads-dashboard/FacebookAdsDashboardContent";
import FacebookAdsDashboardHeader from "./facebook-ads-dashboard/FacebookAdsDashboardHeader";
import FacebookAdsDashboardKpiStrip from "./facebook-ads-dashboard/FacebookAdsDashboardKpiStrip";
import FacebookAdsDashboardNotices from "./facebook-ads-dashboard/FacebookAdsDashboardNotices";
import MissingCampaignsNotice from "./facebook-ads-dashboard/MissingCampaignsNotice";
import FacebookAdsSyncProblemNotice from "./facebook-ads-dashboard/FacebookAdsSyncProblemNotice";
import FacebookAdsDashboardSkeleton from "./facebook-ads-dashboard/FacebookAdsDashboardSkeleton";
import { useFacebookAdsDashboardData } from "./facebook-ads-dashboard/useFacebookAdsDashboardData";

const FILTER_STORAGE_KEY = "facebookAds.dashboard.filters.v2";

const pageCanvasStyle: React.CSSProperties = {
  marginInline: "calc(-1 * var(--layout-gutter))",
  paddingInline: "var(--layout-gutter)",
  backgroundColor: "var(--p-canvas)",
};

const defaultFilters: DashboardFilters = {
  searchTerm: "",
  statusFilter: "ALL",
  objectiveFilter: "ALL",
  sourceFilter: "ALL",
  sortBy: "delivery",
  datePreset: "last_30d",
};

const FacebookAdsDashboard: React.FC = () => {
  const { i18n } = useTranslation();
  const isEn = Boolean(
    i18n.language?.startsWith("en") ||
      (typeof window !== "undefined" &&
        localStorage.getItem("language") === "en" &&
        document.documentElement.lang !== "ar")
  );

  const [searchParams] = useSearchParams();
  const {
    adAccounts,
    selectedAdAccount,
    selectedAdAccountId,
    loading: contextLoading,
    error: accountsError,
    requestedAdAccountMissing,
    refreshAdAccounts,
    setSelectedAdAccountId,
    requiresAdAccountSelection,
  } = useFacebookAdsAccountContext();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const linkedChat = searchParams.get("copilot");
  const linkedChatAt = searchParams.get("at");
  useEffect(() => {
    if (linkedChat) setCopilotOpen(true);
  }, [linkedChat, linkedChatAt]);
  const [showHealthTips, setShowHealthTips] = useState(false);
  const [requestedAccountNoticeDismissed, setRequestedAccountNoticeDismissed] = useState(false);
  const autoSyncedAccountsRef = useRef<Set<string>>(new Set());
  const [filters, setFilters] = useState<DashboardFilters>(() =>
    readStoredFacebookAdsFilters(FILTER_STORAGE_KEY, defaultFilters),
  );
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const selectedCurrency =
    selectedAdAccount?.currency ||
    selectedAdAccount?.billingHealth?.currency ||
    "EGP";
  const selectedReportingTimezone = selectedAdAccount?.timezone_name;

  const queryAdAccountId = searchParams.get("adAccountId");
  const activeAdAccountId = selectedAdAccountId || queryAdAccountId || "";

  const dateRange = useMemo(
    () =>
      resolveFacebookAdsDateRange(
        {
          preset: filters.datePreset,
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
        selectedReportingTimezone,
      ),
    [
      filters.datePreset,
      filters.endDate,
      filters.startDate,
      selectedReportingTimezone,
    ],
  );

  useEffect(() => {
    writeStoredFacebookAdsFilters(FILTER_STORAGE_KEY, filters);
  }, [filters]);

  const updateFilters = (patch: Partial<DashboardFilters>) => {
    setFilters((current) => ({ ...current, ...patch }));
  };

  const handleDatePresetChange = (value: FacebookAdsDatePreset) => {
    if (value === "custom") {
      updateFilters({
        datePreset: value,
        startDate: filters.startDate || dateRange.startDate,
        endDate: filters.endDate || dateRange.endDate,
      });
      return;
    }
    updateFilters({ datePreset: value });
  };

  const {
    campaigns,
    performanceSummary,
    decisionSummary,
    campaignProfit,
    loading,
    campaignsError,
    summaryError,
    loadCampaigns,
    updateCampaign,
  } = useFacebookAdsDashboardData({
    activeAdAccountId,
    contextLoading,
    dateRange,
    isEn,
    requiresAdAccountSelection,
    selectedAdAccountId,
  });

  // Auto-save & sync when user switches to a newly assigned Meta ad account not yet saved locally
  const handleSelectAdAccount = useCallback(
    async (nextAccountId: string) => {
      setRequestedAccountNoticeDismissed(true);
      setSelectedAdAccountId(nextAccountId);
      if (!nextAccountId) return;
      const target = adAccounts.find(
        (acc) => (acc.account_id || acc.id) === nextAccountId,
      );
      if (!target || target.isSaved || autoSyncedAccountsRef.current.has(nextAccountId)) {
        return;
      }
      autoSyncedAccountsRef.current.add(nextAccountId);
      try {
        setSyncing(true);
        await facebookAdsService.saveAdAccount({
          accountId: nextAccountId,
          name: target.name || nextAccountId,
          currency: target.currency || "EGP",
          timezone: target.timezone_name || "Africa/Cairo",
          ...(target.systemUserTokenId
            ? { systemUserTokenId: target.systemUserTokenId }
            : {}),
        });
        const syncRes = await facebookAdsService.syncAdAccountCampaigns(nextAccountId, {
          includeStructure: true,
        });
        await Promise.all([refreshAdAccounts(), loadCampaigns(nextAccountId, true)]);
        toast.success(
          syncRes.message ||
            (isEn ? `Synced "${target.name}" from Meta` : `تم ربط ومزامنة "${target.name}" من Meta`),
        );
      } catch (err) {
        console.warn("Auto-sync new ad account warning:", err);
      } finally {
        setSyncing(false);
      }
    },
    [adAccounts, isEn, loadCampaigns, refreshAdAccounts, setSelectedAdAccountId],
  );

  const datePresets = useMemo(
    () => getFacebookAdsDatePresets(isEn),
    [isEn],
  );

  const selectedDateLabel = useMemo(
    () =>
      getFacebookAdsDateLabel(
        {
          preset: filters.datePreset,
          startDate: filters.startDate,
          endDate: filters.endDate,
        },
        datePresets,
        datePresets[0]?.label || (isEn ? "Last 30 Days" : "آخر 30 يوم"),
      ),
    [datePresets, filters.datePreset, filters.endDate, filters.startDate, isEn],
  );
  const hasExplicitDateRange = isFacebookAdsExplicitDateRange({
    preset: filters.datePreset,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });

  const handleManualRefresh = async () => {
    try {
      setRefreshing(true);
      const [, loadedOk] = await Promise.all([
        refreshAdAccounts(),
        selectedAdAccountId ? loadCampaigns(selectedAdAccountId, true) : Promise.resolve(true),
      ]);
      if (loadedOk !== false) {
        toast.success(isEn ? "Campaign data refreshed" : "تم تحديث بيانات الحملات بنجاح");
      } else {
        toast.error(
          isEn
            ? "Could not refresh all campaign data. Please try again."
            : "تعذر تحديث بعض بيانات الحملات، يرجى المحاولة مجدداً",
        );
      }
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, isEn ? "Failed to refresh data" : "فشل تحديث البيانات"));
    } finally {
      setRefreshing(false);
    }
  };

  const handleSyncWithMeta = async () => {
    if (!selectedAdAccountId) return;
    try {
      setSyncing(true);
      const result = await facebookAdsService.syncAdAccountCampaigns(selectedAdAccountId, {
        includeStructure: true,
      });
      await loadCampaigns(selectedAdAccountId, true);
      toast.success(result.message || "تمت مزامنة الحملات بنجاح من Meta");
    } catch (error: unknown) {
      toast.error(getApiErrorMessage(error, "فشلت المزامنة المباشرة مع Meta"));
    } finally {
      setSyncing(false);
      void refreshAdAccounts();
    }
  };

  const showInitialSkeleton =
    (contextLoading && !selectedAdAccount) ||
    (Boolean(selectedAdAccount) && loading && campaigns.length === 0 && !campaignsError);
  const dataWarning =
    summaryError || (campaignsError && campaigns.length > 0 ? campaignsError : null);

  if (showInitialSkeleton) {
    return (
      <div className="flex-1 text-foreground" dir={isEn ? "ltr" : "rtl"} style={pageCanvasStyle}>
        <FacebookAdsDashboardSkeleton isEn={isEn} />
      </div>
    );
  }

  return (
    <div className="flex-1 text-foreground" dir={isEn ? "ltr" : "rtl"} style={pageCanvasStyle}>
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-2.5 py-2.5 sm:gap-3 sm:p-4">
        <FacebookAdsDashboardHeader
          adAccounts={adAccounts}
          datePresets={datePresets}
          filters={filters}
          handleDatePresetChange={handleDatePresetChange}
          handleManualRefresh={handleManualRefresh}
          handleSelectAdAccount={handleSelectAdAccount}
          handleSyncWithMeta={handleSyncWithMeta}
          isEn={isEn}
          performanceSummary={performanceSummary}
          refreshing={refreshing}
          selectedBilling={selectedAdAccount?.billingHealth ?? null}
          selectedAdAccountId={selectedAdAccountId}
          selectedCurrency={selectedCurrency}
          setCopilotOpen={setCopilotOpen}
          setShowHealthTips={setShowHealthTips}
          showHealthTips={showHealthTips}
          syncing={syncing}
          updateFilters={updateFilters}
        />

        <FacebookAdsSyncProblemNotice
          problem={selectedAdAccount?.syncProblem}
          isEn={isEn}
          syncing={syncing}
          onSync={handleSyncWithMeta}
        />

        <FacebookAdsDashboardNotices
          dataWarning={dataWarning}
          isEn={isEn}
          loading={loading}
          onDismissRequestedNotice={() => setRequestedAccountNoticeDismissed(true)}
          onRetry={() => {
            if (selectedAdAccountId) void loadCampaigns(selectedAdAccountId, true);
          }}
          showDataWarning={Boolean(selectedAdAccountId && dataWarning)}
          showRequestedAccountNotice={Boolean(
            requestedAdAccountMissing && selectedAdAccountId && !requestedAccountNoticeDismissed,
          )}
        />

        <MissingCampaignsNotice missing={campaignProfit?.missing} isEn={isEn} />

        {selectedAdAccountId && !(campaignsError && campaigns.length === 0) && (
          <FacebookAdsDashboardKpiStrip
            campaigns={campaigns}
            hasExplicitDateRange={hasExplicitDateRange}
            isEn={isEn}
            performanceSummary={performanceSummary}
            selectedCurrency={selectedCurrency}
            selectedDateLabel={selectedDateLabel}
          />
        )}

        <FacebookAdsDashboardContent
          accountsError={accountsError}
          adAccounts={adAccounts}
          campaigns={campaigns}
          campaignsError={campaignsError}
          decisionSummary={decisionSummary}
          campaignProfit={campaignProfit}
          defaultFilters={defaultFilters}
          filters={filters}
          isEn={isEn}
          loadCampaigns={loadCampaigns}
          loading={loading}
          performanceSummary={performanceSummary}
          refreshAdAccounts={refreshAdAccounts}
          selectedAdAccountId={selectedAdAccountId}
          selectedCurrency={selectedCurrency}
          selectedDateLabel={selectedDateLabel}
          updateCampaign={updateCampaign}
          updateFilters={updateFilters}
        />
      </div>

      <MediaBuyerCopilotWidget
        hideFloatingTrigger
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
      />
    </div>
  );
};

export default FacebookAdsDashboard;
