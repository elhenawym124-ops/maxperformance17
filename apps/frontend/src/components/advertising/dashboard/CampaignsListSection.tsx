import React, { useMemo, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Edit2,
  Eye,
  Filter,
  Loader2,
  Megaphone,
  PauseCircle,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { toast } from "sonner";
import MiniMetric from "./MiniMetric";
import SelectFilter from "./SelectFilter";
import CampaignQuickViewModal from "./CampaignQuickViewModal";
import {
  CAMPAIGN_OBJECTIVES,
  type FacebookCampaign,
  type FacebookAdsPerformanceSummary,
  facebookAdsService,
} from "../../../services/facebookAdsService";
import {
  formatCurrency,
  formatDate,
  formatNumber,
  formatPercentage,
  getCampaignDeliveryBadge,
  getCampaignDeliveryLabel,
  getCampaignDeliverySortRank,
  getCampaignEffectiveStatus,
  getDeliveryLabel,
  getHealthDecision,
  isCampaignDelivering,
  isSalesCampaignObjective,
  matchesDeliveryFilter,
  type DeliveryFilter,
} from "../../../utils/facebookAdsHelpers";
import type {
  CampaignSortKey,
  DashboardFilters,
} from "../../../utils/facebookAdsDashboardTypes";

interface CampaignsListSectionProps {
  campaigns: FacebookCampaign[];
  performanceSummary: FacebookAdsPerformanceSummary | null;
  selectedCurrency: string;
  selectedAdAccountId: string;
  selectedDateLabel: string;
  filters: DashboardFilters;
  updateFilters: (patch: Partial<DashboardFilters>) => void;
  defaultFilters: DashboardFilters;
  onCampaignUpdated?: (updatedCampaign: FacebookCampaign) => void;
  onRefresh?: () => void;
}

const PAGE_SIZE = 35;

const getDeliveryFilterOptions = (isEn: boolean): Array<{ value: DeliveryFilter; label: string }> => [
  { value: "ALL", label: isEn ? "All Statuses" : "كل الحالات" },
  { value: "DELIVERING", label: isEn ? "Active Only" : "النشط فقط" },
  { value: "WITH_ISSUES", label: isEn ? "With Issues" : "به مشكلة" },
  { value: "PAUSED_OR_OFF", label: isEn ? "Paused / Not Delivering" : "متوقف / لا يسلم" },
  { value: "ARCHIVED_DELETED", label: isEn ? "Archived / Deleted" : "مؤرشف / محذوف" },
];

const getSortOptions = (isEn: boolean): Array<{ value: CampaignSortKey; label: string }> => [
  { value: "delivery", label: isEn ? "Delivery Status" : "حالة التسليم" },
  { value: "spend", label: isEn ? "Highest Spend" : "الأعلى إنفاقاً" },
  { value: "roas", label: isEn ? "Highest ROAS" : "الأعلى ROAS" },
  { value: "budget", label: isEn ? "Budget" : "الميزانية" },
  { value: "lastSync", label: isEn ? "Last Updated" : "آخر تحديث" },
  { value: "name", label: isEn ? "Name" : "الاسم" },
];

const getObjectiveLabel = (objective: string) =>
  CAMPAIGN_OBJECTIVES.find((item) => item.value === objective)?.label ||
  objective;

const CampaignsListSection: React.FC<CampaignsListSectionProps> = ({
  campaigns,
  performanceSummary,
  selectedCurrency,
  selectedAdAccountId,
  selectedDateLabel,
  filters,
  updateFilters,
  defaultFilters,
  onCampaignUpdated,
  onRefresh,
}) => {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isEn = i18n.language?.startsWith("en") || localStorage.getItem("language") === "en";
  const [showExtraFilters, setShowExtraFilters] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const statusChips = useMemo(() => getDeliveryFilterOptions(isEn), [isEn]);

  // Quick View / Edit & Diagnosis Modal state
  const [quickViewCampaign, setQuickViewCampaign] = useState<FacebookCampaign | null>(null);
  const [quickViewPerformance, setQuickViewPerformance] = useState<
    FacebookAdsPerformanceSummary["campaigns"][number]["performance"] | null
  >(null);

  // Status and budget overrides for instant optimistic UI
  const [statusOverrides, setStatusOverrides] = useState<Record<string, string>>({});
  const [budgetOverrides, setBudgetOverrides] = useState<Record<string, number>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Inline budget edit state
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [editBudgetValue, setEditBudgetValue] = useState<string>("");
  const [savingBudget, setSavingBudget] = useState(false);

  // Reset limit when filters or account changes
  React.useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [filters, selectedAdAccountId]);

  // Toggle campaign status handler (optimistic)
  const handleToggleStatus = async (campaign: FacebookCampaign) => {
    const currentEffective =
      statusOverrides[campaign.id] || getCampaignEffectiveStatus(campaign);
    const isCurrentlyActive = currentEffective === "ACTIVE";
    const nextStatus = isCurrentlyActive ? "PAUSED" : "ACTIVE";

    // Optimistic local state update
    setStatusOverrides((prev) => ({ ...prev, [campaign.id]: nextStatus }));
    setTogglingId(campaign.id);

    try {
      if (isCurrentlyActive) {
        await facebookAdsService.pauseCampaign(campaign.id);
        toast.success(
          isEn
            ? `Paused "${campaign.name}"`
            : `تم إيقاف حملة "${campaign.name}"`,
        );
      } else {
        await facebookAdsService.resumeCampaign(campaign.id);
        toast.success(
          isEn
            ? `Activated "${campaign.name}"`
            : `تم تنشيط حملة "${campaign.name}"`,
        );
      }
    } catch (err) {
      // Rollback on error
      setStatusOverrides((prev) => ({ ...prev, [campaign.id]: currentEffective }));
      toast.error(
        isEn
          ? `Failed to update status for "${campaign.name}"`
          : `تعذر تحديث حالة "${campaign.name}" على Meta`,
      );
    } finally {
      setTogglingId(null);
    }
  };

  // Inline budget edit handlers
  const startEditBudget = (campaignId: string, currentBudget: number) => {
    setEditingBudgetId(campaignId);
    setEditBudgetValue(String(currentBudget));
  };

  const cancelEditBudget = () => {
    setEditingBudgetId(null);
    setEditBudgetValue("");
  };

  const handleSaveBudget = async (campaign: FacebookCampaign) => {
    const num = parseFloat(editBudgetValue);
    if (isNaN(num) || num <= 0) {
      toast.error(isEn ? "Please enter a valid budget" : "يرجى إدخال رقم ميزانية صحيح");
      return;
    }

    setSavingBudget(true);
    try {
      await facebookAdsService.updateCampaign(campaign.id, { budgetAmount: num });
      setBudgetOverrides((prev) => ({ ...prev, [campaign.id]: num }));
      setEditingBudgetId(null);
      toast.success(
        isEn
          ? `Budget updated for "${campaign.name}"`
          : `تم تحديث ميزانية "${campaign.name}" بنجاح`,
      );
    } catch (err) {
      toast.error(
        isEn
          ? `Failed to update budget for "${campaign.name}"`
          : `فشل تحديث ميزانية "${campaign.name}"`,
      );
    } finally {
      setSavingBudget(false);
    }
  };

  const performanceByCampaignKey = useMemo(() => {
    const map = new Map<
      string,
      FacebookAdsPerformanceSummary["campaigns"][number]["performance"]
    >();

    performanceSummary?.campaigns.forEach((campaign) => {
      map.set(campaign.id, campaign.performance);
      if (campaign.facebookCampaignId) {
        map.set(campaign.facebookCampaignId, campaign.performance);
      }
    });

    return map;
  }, [performanceSummary?.campaigns]);

  const getCampaignPerformance = useCallback(
    (campaign: FacebookCampaign) =>
      (campaign.facebookCampaignId &&
        performanceByCampaignKey.get(campaign.facebookCampaignId)) ||
      performanceByCampaignKey.get(campaign.id),
    [performanceByCampaignKey],
  );

  const handleOpenQuickView = useCallback(
    (campaign: FacebookCampaign) => {
      const perf = getCampaignPerformance(campaign);
      setQuickViewCampaign(campaign);
      setQuickViewPerformance(perf || null);
    },
    [getCampaignPerformance],
  );

  const handleCloseQuickView = useCallback(() => {
    setQuickViewCampaign(null);
    setQuickViewPerformance(null);
  }, []);

  const handleModalCampaignUpdated = useCallback(
    (updated: FacebookCampaign) => {
      if (updated.status) {
        setStatusOverrides((prev) => ({ ...prev, [updated.id]: updated.status }));
      }
      if (updated.budgetAmount) {
        setBudgetOverrides((prev) => ({ ...prev, [updated.id]: updated.budgetAmount }));
      }
      onCampaignUpdated?.(updated);
      onRefresh?.();
    },
    [onCampaignUpdated, onRefresh],
  );

  const objectiveOptions = useMemo(
    () =>
      Array.from(new Set(campaigns.map((campaign) => campaign.objective)))
        .filter(Boolean)
        .sort(),
    [campaigns],
  );

  const filteredCampaigns = useMemo(() => {
    const search = filters.searchTerm.trim().toLowerCase();

    return [...campaigns]
      .filter((campaign) => {
        if (!matchesDeliveryFilter(campaign, filters.statusFilter)) return false;
        if (
          filters.objectiveFilter !== "ALL" &&
          campaign.objective !== filters.objectiveFilter
        ) {
          return false;
        }
        if (filters.sourceFilter === "META" && !campaign.facebookCampaignId) {
          return false;
        }
        if (filters.sourceFilter === "LOCAL" && campaign.facebookCampaignId) {
          return false;
        }
        if (!search) return true;

        return [
          campaign.name,
          campaign.objective,
          campaign.facebookCampaignId,
          campaign.metaAccountId,
          campaign.pixelId,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(search);
      })
      .sort((a, b) => {
        const perfA = getCampaignPerformance(a);
        const perfB = getCampaignPerformance(b);

        if (filters.sortBy === "spend") {
          return (perfB?.spend || 0) - (perfA?.spend || 0);
        }
        if (filters.sortBy === "roas") {
          return (perfB?.roas || 0) - (perfA?.roas || 0);
        }
        if (filters.sortBy === "budget") {
          return b.budgetAmount - a.budgetAmount;
        }
        if (filters.sortBy === "name") {
          return a.name.localeCompare(b.name, "ar");
        }
        if (filters.sortBy === "lastSync") {
          return (
            new Date(b.facebookUpdatedTime || b.lastSyncAt || b.updatedAt).getTime() -
            new Date(a.facebookUpdatedTime || a.lastSyncAt || a.updatedAt).getTime()
          );
        }
        return getCampaignDeliverySortRank(a) - getCampaignDeliverySortRank(b);
      });
  }, [campaigns, filters, getCampaignPerformance]);

  const visibleCampaigns = filteredCampaigns.slice(0, visibleLimit);
  const currentVisibleCampaignCount = visibleCampaigns.length;
  const currentFilteredCampaignCount = filteredCampaigns.length;

  return (
    <section className="rounded-xl border border-border/70 bg-card">
      {/* Integrated Unified Toolbar */}
      <div className="border-b border-border/70 p-2.5 sm:p-3.5">
        <div className="flex flex-col gap-2.5">
          {/* Status Segmented Control & Summary Counter */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex max-w-full items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
              {statusChips.map((chip) => {
                const isSelected = filters.statusFilter === chip.value;
                return (
                  <button
                    key={chip.value}
                    type="button"
                    onClick={() => updateFilters({ statusFilter: chip.value })}
                    className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-primary text-primary-foreground"
                        : "border border-border/70 bg-card text-foreground hover:bg-muted"
                    }`}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold font-mono tabular-nums text-foreground">
                {formatNumber(currentFilteredCampaignCount)} {isEn ? "campaigns" : "حملة"}
              </span>
              <span>•</span>
              <span dir="ltr" className="text-xs font-medium">{selectedDateLabel}</span>
            </div>
          </div>

          {/* Search, Sort, and Collapsible Filter Controls */}
          <div className="grid items-center gap-2 sm:grid-cols-[1fr_auto_auto]">
            <div className="relative h-9 min-w-0">
              <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={filters.searchTerm}
                onChange={(event) => updateFilters({ searchTerm: event.target.value })}
                placeholder={
                  isEn
                    ? "Search campaigns by name, objective, or Meta ID..."
                    : "ابحث باسم الحملة أو الهدف أو Meta ID..."
                }
                className="h-9 w-full rounded-lg border border-border/70 bg-background ps-9 pe-3 text-xs font-medium text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="flex-1 sm:w-44">
                <SelectFilter
                  compact
                  icon={Clock3}
                  label={isEn ? "Sort By" : "الترتيب"}
                  value={filters.sortBy}
                  onChange={(value) => updateFilters({ sortBy: value as CampaignSortKey })}
                  options={getSortOptions(isEn)}
                />
              </div>

              <button
                type="button"
                onClick={() => setShowExtraFilters((prev) => !prev)}
                className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  showExtraFilters
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/70 bg-card text-foreground hover:bg-muted"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{showExtraFilters ? (isEn ? "Fewer" : "أقل") : (isEn ? "Filters" : "فلاتر")}</span>
              </button>
            </div>
          </div>

          {showExtraFilters && (
            <div className="grid gap-2.5 sm:grid-cols-2 pt-2.5 border-t border-border dark:border-border">
              <SelectFilter
                icon={Target}
                label={isEn ? "Objective" : "الهدف الإعلاني"}
                value={filters.objectiveFilter}
                onChange={(value) => updateFilters({ objectiveFilter: value })}
                options={[
                  { value: "ALL", label: isEn ? "All Objectives" : "كل الأهداف" },
                  ...objectiveOptions.map((objective) => ({
                    value: objective,
                    label: getObjectiveLabel(objective),
                  })),
                ]}
              />

              <SelectFilter
                icon={SlidersHorizontal}
                label={isEn ? "Source" : "المصدر"}
                value={filters.sourceFilter}
                onChange={(value) =>
                  updateFilters({ sourceFilter: value as DashboardFilters["sourceFilter"] })
                }
                options={[
                  { value: "ALL", label: isEn ? "All Sources" : "كل المصادر" },
                  { value: "META", label: isEn ? "Meta Synced Only" : "Meta فقط" },
                  { value: "LOCAL", label: isEn ? "Local Only" : "محلي فقط" },
                ]}
              />
            </div>
          )}
        </div>
      </div>

      {/* Campaigns Listing */}
      {campaigns.length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-6 sm:p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/40 dark:text-primary shadow-xs">
            <Megaphone className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-foreground dark:text-white">
            {isEn ? "No campaigns in this account yet" : "لا توجد حملات في هذا الحساب بعد"}
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm">
            {isEn
              ? "Start launching your first product ad campaign or sync your existing campaigns from Meta."
              : "ابدأ بإطلاق أول حملة إعلانية لمنتجاتك أو قم بمزامنة حملاتك الحالية من Meta."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
            <Link
              to="/advertising/facebook-ads/create-ad"
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-white shadow-xs hover:bg-primary transition"
            >
              <Sparkles className="h-4 w-4" />
              <span>{isEn ? "Create First Ad" : "إنشاء أول إعلان للمنتج"}</span>
            </Link>
          </div>
        </div>
      ) : currentVisibleCampaignCount === 0 ? (
        <div className="flex flex-col items-center gap-3 p-6 sm:p-12 text-center">
          <Search className="h-10 w-10 text-muted-foreground dark:text-foreground" />
          <h3 className="text-base font-bold text-foreground dark:text-white">
            {isEn ? "No matching campaigns" : "لا توجد حملات مطابقة"}
          </h3>
          <p className="text-xs text-muted-foreground">
            {isEn
              ? "Try adjusting your search query or switching delivery status filters."
              : "جرب تعديل كلمة البحث أو تغيير فلتر حالة التسليم."}
          </p>
          <button
            type="button"
            onClick={() => updateFilters(defaultFilters)}
            className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted dark:border-border dark:text-muted-foreground dark:hover:bg-muted transition-all"
          >
            {isEn ? "Reset All Filters" : "إعادة ضبط جميع الفلاتر"}
          </button>
        </div>
      ) : (
        <div>
          {/* Desktop Table Header - Columns for Vertical Scanning */}
          <div className="hidden lg:grid grid-cols-12 items-center gap-2.5 border-b border-border bg-muted px-4 py-2 text-xs font-bold text-muted-foreground dark:border-border dark:bg-muted dark:text-muted-foreground">
            <div className="col-span-4 flex items-center gap-2">
              <span>{isEn ? "Campaign & Status" : "الحملة والحالة"}</span>
            </div>
            <div className="col-span-2 text-center">
              <span>{isEn ? "Daily Budget" : "الميزانية اليومية"}</span>
            </div>
            <div className="col-span-1 text-center">
              <span>{isEn ? "Spend" : "الإنفاق"}</span>
            </div>
            <div className="col-span-1 text-center">
              <span>{isEn ? "Sales" : "المبيعات"}</span>
            </div>
            <div className="col-span-1 text-center">
              <span>CPA</span>
            </div>
            <div className="col-span-1 text-center">
              <span>ROAS</span>
            </div>
            <div className="col-span-1 text-center">
              <span>CTR / Freq</span>
            </div>
            <div className="col-span-1 text-end">
              <span>{isEn ? "Actions" : "الإجراء"}</span>
            </div>
          </div>

          {/* Campaigns Row List */}
          <div className="divide-y divide-border dark:divide-border">
            {visibleCampaigns.map((campaign) => {
              const performance = getCampaignPerformance(campaign);
              const decision = getHealthDecision(performance, campaign.objective);
              const blockerText =
                campaign.deliveryReadiness?.reasonText ||
                campaign.deliveryReadiness?.reasons?.[0]?.label;

              const effectiveStatus =
                statusOverrides[campaign.id] || getCampaignEffectiveStatus(campaign);
              const isActive = effectiveStatus === "ACTIVE";
              const currentBudget = budgetOverrides[campaign.id] ?? campaign.budgetAmount;
              const isEditingBudget = editingBudgetId === campaign.id;
              const isToggling = togglingId === campaign.id;

              return (
                <article
                  key={campaign.id}
                  className="p-3 sm:px-4 sm:py-2.5 transition-colors hover:bg-muted/40"
                >
                  {/* Desktop Grid Layout (lg+) */}
                  <div className="hidden lg:grid grid-cols-12 items-center gap-2">
                    {/* Col 1-4: Switch + Campaign Info */}
                    <div className="col-span-4 flex items-start gap-2.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(campaign)}
                        disabled={isToggling}
                        title={isActive ? (isEn ? "Pause Campaign" : "إيقاف الحملة") : (isEn ? "Resume Campaign" : "تنشيط الحملة")}
                        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/20 ${
                          isActive ? "bg-success" : "bg-muted-foreground/30"
                        }`}
                      >
                        {isToggling ? (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="h-2.5 w-2.5 animate-spin text-white" />
                          </span>
                        ) : (
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                              isActive ? (isEn ? "translate-x-4" : "-translate-x-4") : "translate-x-0"
                            }`}
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => handleOpenQuickView(campaign)}
                          className="block max-w-full truncate text-start text-xs font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
                          title={campaign.name}
                        >
                          {campaign.name}
                        </button>

                        {/* Metadata & status sub-row */}
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-foreground/80">
                            {getObjectiveLabel(campaign.objective)}
                          </span>
                          {decision.label && decision.label !== "مستقر" && (
                            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${decision.className}`}>
                              {isEn ? decision.labelEn : decision.label}
                            </span>
                          )}
                          {!isActive && (
                            <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground">
                              {isEn ? "Paused" : "متوقف"}
                            </span>
                          )}
                          {!campaign.facebookCampaignId && (
                            <span className="inline-flex items-center gap-1 text-warning font-semibold">
                              <span className="inline-block h-1.5 w-1.5 rounded-full bg-warning" />
                              {isEn ? "Local" : "محلي"}
                            </span>
                          )}
                          {blockerText && !isCampaignDelivering(campaign) && isActive && (
                            <span
                              title={blockerText}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-warning"
                            >
                              <PauseCircle className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[160px]">
                                {blockerText.includes("لا توجد مجموعات") || campaign.adSets?.length === 0
                                  ? (isEn ? "Awaiting Ad Sets" : "بانتظار المجموعات")
                                  : blockerText}
                              </span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Col 5-6: Budget */}
                    <div className="col-span-2 flex items-center justify-center">
                      {isEditingBudget ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={editBudgetValue}
                            onChange={(e) => setEditBudgetValue(e.target.value)}
                            className="h-6 w-20 rounded-md border border-primary bg-white px-1 text-xs font-semibold tabular-nums text-foreground outline-none dark:bg-muted dark:text-white"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveBudget(campaign);
                              if (e.key === "Escape") cancelEditBudget();
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveBudget(campaign)}
                            disabled={savingBudget}
                            className="rounded p-0.5 text-success hover:bg-success/10 dark:hover:bg-success/40"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditBudget}
                            className="rounded p-0.5 text-muted-foreground hover:bg-muted dark:hover:bg-muted"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="group/b flex items-center gap-1.5 rounded-lg border border-border bg-muted px-2 py-0.5 dark:border-border dark:bg-muted" dir="ltr">
                          <span className="text-xs font-bold tabular-nums text-foreground dark:text-white">
                            {formatCurrency(currentBudget, selectedCurrency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditBudget(campaign.id, currentBudget)}
                            title={isEn ? "Edit Budget" : "تعديل الميزانية"}
                            className="rounded p-0.5 text-muted-foreground opacity-0 group-hover/b:opacity-100 hover:text-primary transition-all"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Col 7: Spend */}
                    <div className="col-span-1 text-center" dir="ltr">
                      <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                        {formatCurrency(performance?.spend || 0, selectedCurrency)}
                      </span>
                    </div>

                    {/* Col 8: Purchases */}
                    <div className="col-span-1 text-center" dir="ltr">
                      <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                        {formatNumber(performance?.purchases || 0)}
                      </span>
                    </div>

                    {/* Col 9: CPA */}
                    <div className="col-span-1 text-center" dir="ltr">
                      <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                        {(performance?.purchases || 0) > 0
                          ? formatCurrency(performance?.cpa || 0, selectedCurrency)
                          : "—"}
                      </span>
                    </div>

                    {/* Col 10: ROAS */}
                    <div className="col-span-1 text-center" dir="ltr">
                      <span
                        className={`whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                          (performance?.roas || 0) >= 2
                            ? "text-success"
                            : "text-foreground"
                        }`}
                      >
                        {(performance?.purchaseValue || 0) > 0
                          ? `${formatNumber(performance?.roas || 0, 2)}x`
                          : "—"}
                      </span>
                    </div>

                    {/* Col 11: CTR / Freq */}
                    <div className="col-span-1 text-center whitespace-nowrap font-mono text-xs font-semibold tabular-nums text-foreground" dir="ltr">
                      <span>{formatPercentage(performance?.ctr || 0)}</span>
                      <span className="mx-0.5 text-muted-foreground">/</span>
                      <span>{formatNumber(performance?.frequency || 0, 1)}x</span>
                    </div>

                    {/* Col 12: Action */}
                    <div className="col-span-1 text-end">
                      <button
                        type="button"
                        onClick={() => handleOpenQuickView(campaign)}
                        title={isEn ? "Quick View, Edit & Diagnostics" : "عرض ملخص وتشخيص وتعديل الحملة"}
                        className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-border bg-white px-2.5 text-xs font-bold text-foreground shadow-2xs hover:border-primary hover:text-primary dark:border-border dark:bg-muted dark:text-muted-foreground transition-all active:scale-[0.97]"
                      >
                        <span>{isEn ? "Details" : "تفاصيل"}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {/* Mobile & Tablet Card Layout (< lg) */}
                  <div className="flex flex-col gap-2.5 lg:hidden">
                    {/* Top line: Switch + Title + Badges */}
                    <div className="flex items-start gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(campaign)}
                        disabled={isToggling}
                        className={`relative mt-0.5 inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                          isActive ? "bg-success" : "bg-muted-foreground/30"
                        }`}
                      >
                        {isToggling ? (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="h-2.5 w-2.5 animate-spin text-white" />
                          </span>
                        ) : (
                          <span
                            className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition duration-200 ease-in-out ${
                              isActive ? (isEn ? "translate-x-4" : "-translate-x-4") : "translate-x-0"
                            }`}
                          />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenQuickView(campaign)}
                            className="text-start text-xs font-bold text-foreground hover:text-primary dark:text-white dark:hover:text-primary transition-colors"
                          >
                            {campaign.name}
                          </button>
                          {decision.label && decision.label !== "مستقر" && (
                            <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${decision.className}`}>
                              {isEn ? decision.labelEn : decision.label}
                            </span>
                          )}
                          {!isActive && (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-bold text-muted-foreground dark:bg-muted dark:text-muted-foreground">
                              {isEn ? "Paused" : "متوقف"}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground dark:text-muted-foreground">
                          <span>{getObjectiveLabel(campaign.objective)}</span>
                          {!campaign.facebookCampaignId && (
                            <>
                              <span>•</span>
                              <span className="text-amber-600 font-bold">{isEn ? "Local" : "محلي"}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Single-depth objective-aware metric row for mobile */}
                    {(() => {
                      const showSalesRow =
                        isSalesCampaignObjective(campaign.objective) ||
                        (performance?.purchases || 0) > 0;
                      return (
                        <div
                          className={`grid gap-1 rounded-lg border border-border/70 bg-muted/50 px-2 py-2 text-center ${
                            showSalesRow
                              ? "grid-cols-[minmax(0,1.35fr)_minmax(0,0.75fr)_minmax(0,0.85fr)_minmax(0,1.15fr)]"
                              : "grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.85fr)_minmax(0,0.85fr)]"
                          }`}
                          dir="ltr"
                        >
                          <div className="min-w-0">
                            <span className="block text-[10px] text-muted-foreground">{isEn ? "Spend" : "الإنفاق"}</span>
                            <span className="block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-foreground">
                              {formatCurrency(performance?.spend || 0, selectedCurrency)}
                            </span>
                          </div>
                          {showSalesRow ? (
                            <>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">{isEn ? "Sales" : "المبيعات"}</span>
                                <span className="block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-foreground">
                                  {formatNumber(performance?.purchases || 0)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">ROAS</span>
                                <span
                                  className={`block truncate whitespace-nowrap font-mono text-[11px] font-black tabular-nums ${
                                    (performance?.roas || 0) >= 2 ? "text-success" : "text-foreground"
                                  }`}
                                >
                                  {(performance?.roas || 0) > 0
                                    ? `${formatNumber(performance?.roas || 0, 2)}x`
                                    : "—"}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">CPA</span>
                                <span className="block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-foreground">
                                  {(performance?.purchases || 0) > 0
                                    ? formatCurrency(performance?.cpa || 0, selectedCurrency)
                                    : "—"}
                                </span>
                              </div>
                            </>
                          ) : (
                            <>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">{isEn ? "Impr." : "الظهور"}</span>
                                <span className="block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-foreground">
                                  {formatNumber(performance?.impressions || 0)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">{isEn ? "Clicks" : "النقرات"}</span>
                                <span className="block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums text-foreground">
                                  {formatNumber(performance?.clicks || 0)}
                                </span>
                              </div>
                              <div className="min-w-0">
                                <span className="block text-[10px] text-muted-foreground">CTR</span>
                                <span
                                  className={`block truncate whitespace-nowrap font-mono text-[11px] font-bold tabular-nums ${
                                    (performance?.ctr || 0) >= 1.5 ? "text-success" : "text-foreground"
                                  }`}
                                >
                                  {formatPercentage(performance?.ctr || 0)}
                                </span>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })()}

                    {/* Mobile Footer with Details Link */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border dark:border-border">
                      <div className="text-xs text-muted-foreground" dir="ltr">
                        <span>{isEn ? "Budget: " : "الميزانية: "}</span>
                        <span className="font-bold text-foreground dark:text-white">
                          {formatCurrency(currentBudget, selectedCurrency)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenQuickView(campaign)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-white px-2.5 text-xs font-bold text-foreground dark:border-border dark:bg-muted dark:text-muted-foreground active:scale-[0.97]"
                      >
                        <span>{isEn ? "Details" : "تفاصيل"}</span>
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {currentVisibleCampaignCount < currentFilteredCampaignCount && (
        <div className="border-t border-border p-3 text-center dark:border-border">
          <button
            type="button"
            onClick={() => setVisibleLimit((current) => current + PAGE_SIZE)}
            className="rounded-xl border border-border px-4 py-2 text-xs font-bold text-foreground hover:bg-muted dark:border-border dark:text-muted-foreground dark:hover:bg-muted transition-all"
          >
            {isEn ? "Show More Campaigns" : "عرض المزيد من الحملات"}
          </button>
        </div>
      )}

      {/* Campaign Quick View, Edit & Weakness Diagnostic Modal */}
      <CampaignQuickViewModal
        isOpen={Boolean(quickViewCampaign)}
        campaign={quickViewCampaign}
        performance={quickViewPerformance}
        selectedCurrency={selectedCurrency}
        selectedAdAccountId={selectedAdAccountId}
        onClose={handleCloseQuickView}
        onCampaignUpdated={handleModalCampaignUpdated}
      />
    </section>
  );
};

export default CampaignsListSection;
