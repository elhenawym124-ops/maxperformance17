import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CalendarDays,
  CreditCard,
  Eye,
  Megaphone,
  MousePointerClick,
  Plus,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Target,
  TrendingUp,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import MetricCard from "../../components/advertising/dashboard/MetricCard";
import SelectFilter from "../../components/advertising/dashboard/SelectFilter";
import CampaignsListSection from "../../components/advertising/dashboard/CampaignsListSection";
import DecisionSummarySection from "../../components/advertising/dashboard/DecisionSummarySection";
import MediaBuyerCopilotWidget from "../../components/advertising/MediaBuyerCopilotWidget";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { useFacebookAdsAccountContext } from "../../hooks/useFacebookAdsAccountContext";
import {
  type FacebookAdsDecisionSummary,
  type FacebookAdsPerformanceSummary,
  type FacebookCampaign,
  facebookAdsService,
} from "../../services/facebookAdsService";
import {
  formatCurrency,
  formatNumber,
  formatPercentage,
  getApiErrorMessage,
  getCampaignEffectiveStatus,
  getPrimaryResultMeta,
  isCampaignDelivering,
  isSalesCampaignObjective,
  normalizeFundingDisplay,
} from "../../utils/facebookAdsHelpers";
import {
  getFacebookAdsDateLabel,
  getFacebookAdsDatePresets,
  isFacebookAdsExplicitDateRange,
  type FacebookAdsDatePreset,
  readStoredFacebookAdsFilters,
  resolveFacebookAdsDateRange,
  writeStoredFacebookAdsFilters,
} from "../../utils/facebookAdsReportFilters";
import type {
  CampaignSortKey,
  DashboardFilters,
} from "../../utils/facebookAdsDashboardTypes";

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

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const accountContext = useFacebookAdsAccountContext();
  const [campaigns, setCampaigns] = useState<FacebookCampaign[]>([]);
  const [performanceSummary, setPerformanceSummary] =
    useState<FacebookAdsPerformanceSummary | null>(null);
  const [decisionSummary, setDecisionSummary] =
    useState<FacebookAdsDecisionSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [showHealthTips, setShowHealthTips] = useState(false);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [requestedAccountNoticeDismissed, setRequestedAccountNoticeDismissed] = useState(false);
  const requestSeqRef = useRef(0);
  const autoSyncedAccountsRef = useRef<Set<string>>(new Set());
  const [filters, setFilters] = useState<DashboardFilters>(() =>
    readStoredFacebookAdsFilters(FILTER_STORAGE_KEY, defaultFilters),
  );

  const {
    adAccounts,
    selectedAdAccount,
    selectedAdAccountId,
    loading: contextLoading,
    error: accountsError,
    requestedAdAccountMissing,
    refreshAdAccounts,
    setSelectedAdAccountId,
  } = accountContext;

  const selectedCurrency =
    selectedAdAccount?.currency ||
    selectedAdAccount?.billingHealth?.currency ||
    "EGP";
  const selectedReportingTimezone = selectedAdAccount?.timezone_name;

  const selectedAccountBalance =
    (selectedAdAccount?.billingHealth?.balance as number | undefined) ?? null;
  const selectedFundingDisplay =
    (selectedAdAccount?.billingHealth?.fundingSourceDisplay as string | undefined) || null;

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

        await Promise.allSettled([campaignPromise, performancePromise, decisionsPromise]);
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

  const queryAdAccountId = searchParams.get("adAccountId");
  const activeAdAccountId = selectedAdAccountId || queryAdAccountId || "";

  useEffect(() => {
    if (activeAdAccountId) {
      loadCampaigns(activeAdAccountId);
      return;
    }

    if (contextLoading) return;

    if (accountContext.requiresAdAccountSelection) {
      setCampaigns([]);
      setPerformanceSummary(null);
      setDecisionSummary(null);
      setCampaignsError(null);
      setSummaryError(null);
      setLoading(false);
      return;
    }

    if (selectedAdAccountId) {
      loadCampaigns(selectedAdAccountId);
    }
  }, [
    accountContext.requiresAdAccountSelection,
    activeAdAccountId,
    contextLoading,
    loadCampaigns,
    selectedAdAccountId,
  ]);

  const businessGroups = useMemo(() => {
    const groups = new Map<string, { label: string; accounts: typeof adAccounts }>();
    adAccounts.forEach((account) => {
      const key = account.business?.id || "unassigned";
      const label = account.business?.name || (isEn ? "Personal / Unassigned" : "حسابات بدون Business ظاهر");
      if (!groups.has(key)) groups.set(key, { label, accounts: [] });
      groups.get(key)!.accounts.push(account);
    });
    return Array.from(groups.entries());
  }, [adAccounts, isEn]);

  const stats = useMemo(() => {
    const delivering = campaigns.filter(isCampaignDelivering).length;
    const activeButBlocked = campaigns.filter(
      (campaign) =>
        getCampaignEffectiveStatus(campaign) === "ACTIVE" &&
        !isCampaignDelivering(campaign),
    ).length;
    const activeDailyBudget = campaigns.reduce(
      (sum, campaign) =>
        isCampaignDelivering(campaign) && campaign.budgetType === "DAILY"
          ? sum + campaign.budgetAmount
          : sum,
      0,
    );
    const activeLifetimeBudget = campaigns.reduce(
      (sum, campaign) =>
        isCampaignDelivering(campaign) && campaign.budgetType === "LIFETIME"
          ? sum + campaign.budgetAmount
          : sum,
      0,
    );

    return {
      total: campaigns.length,
      delivering,
      activeButBlocked,
      activeDailyBudget,
      activeLifetimeBudget,
    };
  }, [campaigns]);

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
    }
  };

  // Objective-aware KPI mode: Sales/eCommerce vs Awareness/Engagement/Leads/Traffic
  const hasSalesFocus = useMemo(() => {
    const hasSalesObjective = campaigns.some((c) => isSalesCampaignObjective(c.objective));
    const hasRevenue = Number(performanceSummary?.totals.purchaseValue || 0) > 0;
    const hasMultiplePurchases = Number(performanceSummary?.totals.purchases || 0) >= 2;
    return hasSalesObjective || hasRevenue || hasMultiplePurchases;
  }, [campaigns, performanceSummary?.totals.purchaseValue, performanceSummary?.totals.purchases]);

  const showInitialSkeleton =
    (contextLoading && !selectedAdAccount) ||
    (Boolean(selectedAdAccount) && loading && campaigns.length === 0 && !campaignsError);

  if (showInitialSkeleton) {
    return (
      <div className="flex-1 text-foreground" dir={isEn ? "ltr" : "rtl"} style={pageCanvasStyle}>
        <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-2.5 py-2.5 sm:gap-3 sm:p-4">
          <p className="sr-only" role="status">
            {isEn ? "Loading Meta ads..." : "جاري تحميل إعلانات Meta..."}
          </p>
          <section className="rounded-xl border border-border/70 bg-card p-2.5 sm:p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="h-7 w-32 animate-pulse rounded-lg bg-muted" />
              <div className="h-7 w-40 animate-pulse rounded-full bg-muted" />
            </div>
            <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border/50 pt-2.5">
              <div className="h-9 w-44 max-w-[45%] animate-pulse rounded-lg bg-muted" />
              <div className="h-9 w-28 animate-pulse rounded-lg bg-muted" />
            </div>
          </section>
          <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 xl:grid-cols-4">
            {[0, 1, 2, 3].map((item) => (
              <div key={item} className="bg-card p-3 sm:p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="h-3 w-20 animate-pulse rounded bg-muted" />
                  <div className="h-4 w-4 animate-pulse rounded bg-muted" />
                </div>
                <div className="mt-2 h-5 w-24 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </section>
          <div className="h-20 animate-pulse rounded-xl bg-muted/60" />
          <section className="rounded-xl border border-border/70 bg-card p-3">
            <div className="flex items-center gap-2">
              <div className="h-8 w-20 animate-pulse rounded-lg bg-muted" />
              <div className="h-8 w-20 animate-pulse rounded-lg bg-muted" />
              <div className="ms-auto h-8 w-full max-w-xs animate-pulse rounded-lg bg-muted" />
            </div>
            {[0, 1, 2].map((item) => (
              <div key={item} className="mt-3 flex items-center gap-3">
                <div className="h-8 w-8 animate-pulse rounded-full bg-muted" />
                <div className="h-4 flex-1 animate-pulse rounded bg-muted" />
                <div className="h-4 w-16 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </section>
        </div>
      </div>
    );
  }

  const totals = performanceSummary?.totals;
  const deltas = performanceSummary?.deltas;
  const accountHealth = performanceSummary?.accountHealth;
  const formatDelta = (val?: number | null, invertGood = false) => {
    if (val === undefined || val === null || !Number.isFinite(val)) return undefined;
    const sign = val > 0 ? "+" : "";
    return {
      text: `${sign}${val}%`,
      isPositive: invertGood ? val <= 0 : val >= 0,
    };
  };
  const normalizedBalanceText = normalizeFundingDisplay(
    selectedFundingDisplay,
    selectedAccountBalance,
    selectedCurrency,
    isEn,
  );
  const compactBalanceText =
    normalizedBalanceText
      ?.replace(/^(?:الرصيد المتوفر|Available Balance)\s*:\s*/i, "")
      .trim() || normalizedBalanceText;
  const totalCpm =
    totals && totals.impressions > 0
      ? totals.cpm ?? (totals.spend / totals.impressions) * 1000
      : 0;
  const primaryTotalResult = getPrimaryResultMeta(totals, null, isEn);
  const dataWarning =
    summaryError || (campaignsError && campaigns.length > 0 ? campaignsError : null);

  return (
    <div className="flex-1 text-foreground" dir={isEn ? "ltr" : "rtl"} style={pageCanvasStyle}>
      <div className="mx-auto flex max-w-7xl flex-col gap-2.5 px-2.5 py-2.5 sm:gap-3 sm:p-4">
        {/* Balanced 2-Row Executive Header - zero accidental flex-wrap gaps */}
        <section className="rounded-xl border border-border/70 bg-card p-2.5 sm:p-3.5">
          {/* Row 1: Identity, Live Count, Clean Balance Pill + Primary CTAs */}
          <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1 sm:gap-2 min-w-0">
              <h1 className="inline-flex shrink-0 items-center gap-1.5 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                <span className="hidden h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary sm:inline-flex sm:h-7 sm:w-7">
                  <Megaphone className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                </span>
                <span>{isEn ? "Meta Ads" : "إعلانات Meta"}</span>
              </h1>

              {stats.delivering > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success/15 px-2.5 py-1 text-xs font-semibold text-success">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-success" />
                  <span className="font-mono tabular-nums">{stats.delivering}</span>
                  <span>{isEn ? "active" : "حملة نشطة"}</span>
                </span>
              )}

              {normalizedBalanceText && (
                <Link
                  to={`/advertising/facebook-ads/budget-alerts${selectedAdAccountId ? `?adAccountId=${selectedAdAccountId}` : ""}`}
                  className="inline-flex min-h-11 sm:min-h-0 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-muted/60 px-2.5 py-1 text-[11px] font-semibold text-foreground hover:bg-muted transition-colors max-w-full"
                  title={normalizedBalanceText}
                  aria-label={normalizedBalanceText}
                >
                  <CreditCard className="h-3 w-3 shrink-0 text-primary" />
                  <span className="truncate sm:overflow-visible sm:whitespace-nowrap font-mono tabular-nums" dir="auto">
                    <span className="sm:hidden">{compactBalanceText}</span>
                    <span className="hidden sm:inline">{normalizedBalanceText}</span>
                  </span>
                </Link>
              )}

              {accountHealth && (
                <button
                  type="button"
                  onClick={() => setShowHealthTips((prev) => !prev)}
                  aria-expanded={showHealthTips}
                  aria-controls="facebook-ads-account-health-tips"
                  aria-label={
                    isEn
                      ? `Account health ${accountHealth.score} out of 100`
                      : `مؤشر صحة الحساب ${accountHealth.score} من 100`
                  }
                  title={isEn ? "Meta 2026 Account Health & Opportunity Score" : "مؤشر صحة الحساب وفرص التحسين (Meta 2026)"}
                  className={`inline-flex min-h-11 sm:min-h-0 shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    accountHealth.score >= 85
                      ? "border-success/30 bg-success/10 text-success hover:bg-success/15"
                      : accountHealth.score >= 70
                        ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
                        : "border-warning/40 bg-warning/10 text-warning hover:bg-warning/15"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span className="font-mono tabular-nums">{accountHealth.score}/100</span>
                  <span className="hidden md:inline">
                    · {isEn ? accountHealth.labelEn : accountHealth.label}
                  </span>
                </button>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setCopilotOpen(true)}
                className="inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-semibold text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary transition-colors active:scale-[0.97] cursor-pointer"
                title={isEn ? "Open AI Media Buyer Copilot" : "الميديا باير الذكي"}
              >
                <Bot className="h-3.5 w-3.5 text-primary" />
                <span className="whitespace-nowrap">{isEn ? "AI Copilot" : "الميديا باير الذكي"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/advertising/facebook-ads/create-ad${
                      selectedAdAccountId ? `?adAccountId=${selectedAdAccountId}` : ""
                    }`,
                  )
                }
                className="inline-flex h-11 sm:h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity active:scale-[0.97] cursor-pointer"
                title={isEn ? "Full Ad Creation Wizard" : "معالج إنشاء إعلان كامل"}
              >
                <Plus className="h-4 w-4" />
                <span>{isEn ? "Create Ad" : "إنشاء إعلان"}</span>
              </button>

              <button
                type="button"
                onClick={handleManualRefresh}
                disabled={refreshing}
                title={isEn ? "Refresh" : "تحديث"}
                aria-label={isEn ? "Refresh" : "تحديث"}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-0 sm:px-2.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors active:scale-[0.97] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">{isEn ? "Refresh" : "تحديث"}</span>
              </button>
            </div>
          </div>

          {/* Row 2: Account Selector, Date Preset + Sync Action */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
              <div className="min-w-0 flex-1 sm:flex-none sm:w-56">
                <Select
                  value={selectedAdAccountId || "__none__"}
                  onValueChange={(val) => {
                    if (val !== null) {
                      void handleSelectAdAccount(val === "__none__" ? "" : String(val));
                    }
                  }}
                  items={[
                    {
                      value: "__none__",
                      label: isEn ? "-- Select Ad Account --" : "-- اختار حساب إعلاني --",
                    },
                    ...businessGroups.flatMap(([, group]) =>
                      group.accounts.map((acc) => ({
                        value: acc.account_id || acc.id,
                        label: acc.name,
                      })),
                    ),
                  ]}
                >
                  <SelectTrigger
                    aria-label={isEn ? "Ad Account" : "الحساب الإعلاني"}
                    className="min-h-11 sm:min-h-0 w-full min-w-0 px-2.5 text-xs font-semibold shadow-none"
                  >
                    <SelectValue className="truncate font-semibold" />
                  </SelectTrigger>
                  <SelectContent align="start">
                    <SelectItem value="__none__" className="text-xs text-muted-foreground">
                      {isEn ? "-- Select Ad Account --" : "-- اختار حساب إعلاني --"}
                    </SelectItem>
                    {businessGroups.map(([key, group]) => (
                      <SelectGroup key={key}>
                        <SelectLabel className="text-[11px] font-bold">
                          {group.label}
                        </SelectLabel>
                        {group.accounts.map((acc) => (
                          <SelectItem
                            key={acc.id}
                            value={acc.account_id || acc.id}
                            className="text-xs"
                          >
                            {acc.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-[124px] sm:w-44 shrink-0">
                <SelectFilter
                  compact
                  icon={CalendarDays}
                  label={isEn ? "Date Range" : "الفترة"}
                  value={filters.datePreset}
                  onChange={(val) => handleDatePresetChange(val as FacebookAdsDatePreset)}
                  options={datePresets}
                  triggerClassName="min-h-11 sm:min-h-0"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleSyncWithMeta}
                disabled={syncing || !selectedAdAccountId}
                title={isEn ? "Sync campaigns from Meta" : "مزامنة الحملات من Meta"}
                aria-label={isEn ? "Sync campaigns from Meta" : "مزامنة الحملات من Meta"}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-auto items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/10 px-0 sm:px-2.5 text-xs font-semibold text-primary hover:bg-primary hover:text-primary-foreground transition-colors active:scale-[0.97] disabled:opacity-50 cursor-pointer"
              >
                <Zap className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">{isEn ? "Sync Meta" : "مزامنة Meta"}</span>
              </button>

            </div>
          </div>

          {filters.datePreset === "custom" && (
            <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border/50 pt-2.5">
              <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                <span>{isEn ? "Start date" : "من تاريخ"}</span>
                <input
                  type="date"
                  dir="ltr"
                  value={filters.startDate || ""}
                  max={filters.endDate || undefined}
                  onChange={(event) => updateFilters({ startDate: event.target.value || undefined })}
                  className="h-11 w-full rounded-lg border border-border/70 bg-card px-2.5 text-xs text-foreground sm:h-9"
                />
              </label>
              <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
                <span>{isEn ? "End date" : "إلى تاريخ"}</span>
                <input
                  type="date"
                  dir="ltr"
                  value={filters.endDate || ""}
                  min={filters.startDate || undefined}
                  onChange={(event) => updateFilters({ endDate: event.target.value || undefined })}
                  className="h-11 w-full rounded-lg border border-border/70 bg-card px-2.5 text-xs text-foreground sm:h-9"
                />
              </label>
            </div>
          )}

          {/* Expandable Account Health & Opportunity Tips */}
          {showHealthTips && accountHealth && accountHealth.tips.length > 0 && (
            <div id="facebook-ads-account-health-tips" className="mt-2.5 border-t border-border/70 pt-2.5">
              <div className="mb-1.5 flex items-center justify-between text-xs font-bold text-foreground">
                <span className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  {isEn
                    ? `Opportunity & Account Health (${accountHealth.score}/100)`
                    : `مؤشر صحة الحساب وفرص التحسين (${accountHealth.score}/100)`}
                </span>
                <button
                  type="button"
                  onClick={() => setShowHealthTips(false)}
                  className="inline-flex min-h-11 items-center text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer sm:min-h-0"
                >
                  {isEn ? "Hide" : "إخفاء"}
                </button>
              </div>
              <ul className="space-y-1">
                {accountHealth.tips.map((tip) => (
                  <li key={tip.id} className="flex items-start gap-2 text-xs text-foreground">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        tip.impact === "HIGH"
                          ? "bg-destructive"
                          : tip.impact === "MEDIUM"
                            ? "bg-warning"
                            : "bg-success"
                      }`}
                    />
                    <span>{isEn ? tip.textEn : tip.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {requestedAdAccountMissing && selectedAdAccountId && !requestedAccountNoticeDismissed && (
          <section
            role="status"
            className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <p className="min-w-0 flex-1">
              {isEn
                ? "The ad account in the link is not available for this company. Showing another account instead."
                : "الحساب الإعلاني المذكور في الرابط غير متاح لهذه الشركة؛ يتم عرض حساب آخر بدلاً منه."}
            </p>
            <button
              type="button"
              onClick={() => setRequestedAccountNoticeDismissed(true)}
              aria-label={isEn ? "Dismiss" : "إخفاء"}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-warning/20 hover:text-foreground"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </section>
        )}

        {selectedAdAccountId && dataWarning && (
          <section
            role="status"
            className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning/10 px-3 py-2 text-xs leading-relaxed text-foreground"
          >
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            <p className="min-w-0 flex-1">{dataWarning}</p>
            <button
              type="button"
              onClick={() => {
                if (selectedAdAccountId) void loadCampaigns(selectedAdAccountId, true);
              }}
              disabled={loading}
              className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-card px-2 text-[11px] font-semibold text-foreground hover:bg-muted disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? "animate-spin" : ""}`} />
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </section>
        )}

        {/* Objective-Aware KPI Strip (single surface, one accent) */}
        {selectedAdAccountId && !(campaignsError && campaigns.length === 0) && (
        <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border/70 bg-border/70 xl:grid-cols-4">
          <MetricCard embedded
            label={isEn ? "Total Spend" : "إجمالي الإنفاق"}
            value={totals ? formatCurrency(totals.spend || 0, selectedCurrency) : "-"}
            icon={Wallet}
            delta={formatDelta(deltas?.spend, false)}
            subtitle={
              totalCpm > 0
                ? `${selectedDateLabel} · CPM ${formatCurrency(totalCpm, selectedCurrency)}`
                : selectedDateLabel
            }
            subtitleDir={hasExplicitDateRange ? "ltr" : undefined}
            subtitleClassName={hasExplicitDateRange ? "font-mono tabular-nums" : undefined}
          />
          {hasSalesFocus ? (
            <>
              <MetricCard embedded
                label={isEn ? "Tracked Purchases" : "المبيعات المسجلة"}
                value={totals ? formatNumber(totals.purchases || 0) : "-"}
                icon={ShoppingBag}
                subtitle={
                  totals && (totals.purchaseValue || 0) > 0
                    ? `${isEn ? "Value:" : "القيمة:"} ${formatCurrency(totals.purchaseValue, selectedCurrency)}`
                    : undefined
                }
              />
              <MetricCard embedded
                label={isEn ? "Blended ROAS" : "عائد الإنفاق ROAS"}
                value={
                  (totals?.purchaseValue || 0) > 0
                    ? formatNumber(totals?.roas || 0, 2) + "x"
                    : "-"
                }
                icon={TrendingUp}
                featured
                badge={
                  (totals?.purchaseValue || 0) > 0
                    ? {
                        text:
                          (totals?.roas || 0) >= 2.5
                            ? isEn ? "Profitable" : "ممتاز"
                            : (totals?.roas || 0) >= 1.5
                              ? isEn ? "Healthy" : "جيد"
                              : isEn ? "Watch" : "متابعة",
                        isPositive: (totals?.roas || 0) >= 1.5,
                      }
                    : undefined
                }
                subtitle={
                  totals && (totals.reach || 0) > 0
                    ? `${isEn ? "Reach:" : "الوصول:"} ${formatNumber(totals.reach)}`
                    : undefined
                }
              />
              <MetricCard embedded
                label="CPA"
                value={
                  (totals?.purchases || 0) > 0
                    ? formatCurrency(totals?.cpa || 0, selectedCurrency)
                    : "-"
                }
                icon={Target}
                subtitle={
                  totals && (totals.clicks || 0) > 0
                    ? `CPC ${formatCurrency(totals.cpc || 0, selectedCurrency)} · CTR ${formatPercentage(totals.ctr || 0)}`
                    : undefined
                }
              />
            </>
          ) : (
            <>
              <MetricCard embedded
                label={
                  isEn
                    ? `Results (${primaryTotalResult.label})`
                    : `النتائج (${primaryTotalResult.label})`
                }
                value={totals ? formatNumber(primaryTotalResult.value) : "-"}
                icon={Target}
                featured
                badge={
                  primaryTotalResult.value > 0 && primaryTotalResult.cost > 0
                    ? {
                        text: `${formatCurrency(primaryTotalResult.cost, selectedCurrency)}`,
                        isPositive: true,
                      }
                    : undefined
                }
                subtitle={totals ? (() => {
                  const parts: string[] = [];
                  if ((totals?.messages || 0) > 0) {
                    parts.push(
                      isEn
                        ? `Msgs: ${formatNumber(totals?.messages)}`
                        : `رسائل: ${formatNumber(totals?.messages)}`,
                    );
                  }
                  if ((totals?.postEngagements || 0) > 0) {
                    parts.push(
                      isEn
                        ? `Eng: ${formatNumber(totals?.postEngagements)}`
                        : `تفاعل: ${formatNumber(totals?.postEngagements)}`,
                    );
                  }
                  if ((totals?.videoViews || 0) > 0) {
                    parts.push(
                      isEn
                        ? `Video: ${formatNumber(totals?.videoViews)}`
                        : `فيديو: ${formatNumber(totals?.videoViews)}`,
                    );
                  }
                  return parts.slice(0, 2).join(" · ") || primaryTotalResult.costUnit;
                })() : undefined}
              />
              <MetricCard embedded
                label={isEn ? "Reach & Impressions" : "الوصول والظهور"}
                value={totals ? formatNumber(totals.reach || totals.impressions || 0) : "-"}
                icon={Eye}
                delta={formatDelta(deltas?.reach, false)}
                subtitle={
                  totals
                    ? isEn
                      ? `Impr: ${formatNumber(totals.impressions || 0)} · Freq ${formatNumber(totals.frequency || 0, 2)}x`
                      : `الظهور: ${formatNumber(totals.impressions || 0)} · التكرار ${formatNumber(totals.frequency || 0, 2)}x`
                    : undefined
                }
              />
              <MetricCard embedded
                label={isEn ? "Clicks & CPC" : "النقرات وتكلفة النقرة"}
                value={totals ? formatNumber(totals.clicks || 0) : "-"}
                icon={MousePointerClick}
                badge={
                  (totals?.ctr || 0) > 0
                    ? {
                        text: `CTR ${formatPercentage(totals?.ctr || 0)}`,
                        isPositive: (totals?.ctr || 0) >= 1.5,
                      }
                    : undefined
                }
                subtitle={
                  totals && (totals.clicks || 0) > 0
                    ? `CPC ${formatCurrency(totals.cpc || 0, selectedCurrency)} · ${isEn ? "Links:" : "رابط:"} ${formatNumber(totals.linkClicks || 0)}`
                    : undefined
                }
              />
            </>
          )}
        </section>
        )}

        {accountsError && adAccounts.length === 0 ? (
          <section
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-6 text-center"
          >
            <AlertTriangle className="mx-auto h-8 w-8 text-destructive" />
            <h2 className="mt-2 text-sm font-bold">
              {isEn ? "Could not load ad accounts" : "تعذر تحميل الحسابات الإعلانية"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground" dir="auto">
              {accountsError}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => void refreshAdAccounts()}
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-4 text-xs font-semibold text-foreground hover:bg-muted"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {isEn ? "Retry" : "إعادة المحاولة"}
              </button>
              <Link
                to="/advertising/facebook-ads/connection"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                <ArrowUpRight className="h-4 w-4" />
                {isEn ? "Connect / Manage Ad Accounts" : "إدارة وربط الحسابات الإعلانية"}
              </Link>
            </div>
          </section>
        ) : !selectedAdAccountId ? (
          <section className="rounded-xl border border-dashed border-border bg-card p-4 sm:p-6 text-center">
            <h3 className="text-sm font-bold">
              {isEn ? "No Ad Account Selected" : "لم يتم اختيار حساب إعلاني"}
            </h3>
            <p className="mt-1 text-xs text-muted-foreground">
              {isEn
                ? "Select an account above to inspect campaigns, spend, and intelligence signals."
                : "اختر حسابك الإعلاني من القائمة العلوية لعرض الحملات والنتائج الحية، أو قم بربط حساب جديد."}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Link
                to="/advertising/facebook-ads/connection"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 transition-opacity"
              >
                <ArrowUpRight className="h-4 w-4" />
                {isEn ? "Connect / Manage Ad Accounts" : "إدارة وربط الحسابات الإعلانية"}
              </Link>
            </div>
          </section>
        ) : campaignsError && campaigns.length === 0 ? (
          <section
            role="alert"
            className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 sm:p-6 text-center"
          >
            <AlertTriangle className="mx-auto h-8 w-8 text-destructive" />
            <h2 className="mt-2 text-sm font-bold">
              {isEn ? "Could not load campaigns" : "تعذر تحميل الحملات من Meta"}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground" dir="auto">
              {campaignsError}
            </p>
            <button
              type="button"
              onClick={() => void loadCampaigns(selectedAdAccountId, true)}
              disabled={loading}
              className="mt-4 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-4 text-xs font-bold text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              {isEn ? "Retry" : "إعادة المحاولة"}
            </button>
          </section>
        ) : (
          <>
            {/* Actionable Decisions Strip */}
            <DecisionSummarySection
              decisionSummary={decisionSummary}
              performanceSummary={performanceSummary}
              selectedCurrency={selectedCurrency}
              selectedAdAccountId={selectedAdAccountId}
              part="decisions"
            />

            {/* Live Interactive Campaigns List */}
            <CampaignsListSection
              campaigns={campaigns}
              performanceSummary={performanceSummary}
              selectedCurrency={selectedCurrency}
              selectedAdAccountId={selectedAdAccountId}
              selectedDateLabel={selectedDateLabel}
              filters={filters}
              updateFilters={updateFilters}
              defaultFilters={defaultFilters}
              onCampaignUpdated={(updatedCampaign) => {
                setCampaigns((prev) =>
                  prev.map((c) =>
                    c.id === updatedCampaign.id ? { ...c, ...updatedCampaign } : c,
                  ),
                );
              }}
              onRefresh={() => {
                if (selectedAdAccountId) {
                  loadCampaigns(selectedAdAccountId, true);
                }
              }}
            />

            {/* High-Priority Alert Banners */}
            <DecisionSummarySection
              decisionSummary={decisionSummary}
              performanceSummary={performanceSummary}
              selectedCurrency={selectedCurrency}
              selectedAdAccountId={selectedAdAccountId}
              part="alerts"
            />
          </>
        )}
      </div>

      {/* AI Media Buyer Copilot Drawer (triggered cleanly from header - zero bottom FAB overlap) */}
      <MediaBuyerCopilotWidget
        hideFloatingTrigger
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
      />
    </div>
  );
};

export default FacebookAdsDashboard;
