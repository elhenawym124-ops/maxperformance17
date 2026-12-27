import React, { useMemo, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ArrowUpRight,
  Check,
  Clock3,
  Download,
  Edit2,
  Loader2,
  Megaphone,
  PauseCircle,
  Play,
  Search,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import { toast } from "sonner";
import SelectFilter from "./SelectFilter";
import CampaignQuickViewModal from "./CampaignQuickViewModal";
import CampaignProfitCell from "./CampaignProfitCell";
import { getCampaignProfit, getOrdersByCampaign } from "../../../utils/campaignProfit";
import {
  CAMPAIGN_OBJECTIVES,
  type FacebookCampaign,
  type FacebookAdsPerformanceSummary,
  type FacebookCampaignProfitReport,
  facebookAdsService,
} from "../../../services/facebookAdsService";
import {
  formatCurrency,
  formatNumber,
  formatPercentage,
  getCampaignDeliverySortRank,
  getCampaignEffectiveBudget,
  getCampaignEffectiveStatus,
  getHealthDecision,
  getPrimaryResultMeta,
  isCampaignDelivering,
  isSalesCampaignObjective,
  matchesDeliveryFilter,
  type DeliveryFilter,
} from "../../../utils/facebookAdsHelpers";
import type {
  CampaignSortKey,
  DashboardFilters,
} from "../../../utils/facebookAdsDashboardTypes";
import { isFacebookAdsExplicitDateRange } from "../../../utils/facebookAdsReportFilters";

interface CampaignsListSectionProps {
  campaigns: FacebookCampaign[];
  performanceSummary: FacebookAdsPerformanceSummary | null;
  campaignProfit?: FacebookCampaignProfitReport | null;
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
const GRID_COLUMNS = "grid-cols-[minmax(190px,2fr)_104px_88px_142px_98px_78px_72px]";
const GRID_COLUMNS_WITH_PROFIT =
  "grid-cols-[minmax(190px,2fr)_104px_88px_142px_128px_98px_78px_72px]";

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
  { value: "results", label: isEn ? "Most Results" : "الأعلى نتائج" },
  { value: "costPerResult", label: isEn ? "Lowest Cost / Result" : "الأقل تكلفة نتيجة" },
  { value: "roas", label: isEn ? "Highest ROAS" : "الأعلى ROAS" },
  { value: "profit", label: isEn ? "Highest Profit" : "الأعلى ربحاً" },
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
  campaignProfit,
  selectedCurrency,
  selectedAdAccountId,
  selectedDateLabel,
  filters,
  updateFilters,
  defaultFilters,
  onCampaignUpdated,
  onRefresh,
}) => {
  const { i18n } = useTranslation();
  const isEn = i18n.language?.startsWith("en") || localStorage.getItem("language") === "en";
  const hasExplicitDateRange = isFacebookAdsExplicitDateRange({
    preset: filters.datePreset,
    startDate: filters.startDate,
    endDate: filters.endDate,
  });
  const [showExtraFilters, setShowExtraFilters] = useState(false);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const statusChips = useMemo(() => getDeliveryFilterOptions(isEn), [isEn]);
  const activeFilterCount =
    (filters.statusFilter !== "ALL" ? 1 : 0) +
    (filters.objectiveFilter !== "ALL" ? 1 : 0) +
    (filters.sourceFilter !== "ALL" ? 1 : 0);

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

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Reset limit & selection when filters or account changes
  React.useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
    setSelectedIds(new Set());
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

  const ordersByCampaign = useMemo(() => getOrdersByCampaign(campaignProfit), [campaignProfit]);
  const hasProfit = ordersByCampaign.size > 0;
  const gridColumns = hasProfit ? GRID_COLUMNS_WITH_PROFIT : GRID_COLUMNS;

  const getProfit = useCallback(
    (campaign: FacebookCampaign) => {
      const orders =
        ordersByCampaign.get(campaign.id) ||
        ordersByCampaign.get(campaign.facebookCampaignId || "");
      return {
        orders,
        profit: getCampaignProfit(
          orders,
          getCampaignPerformance(campaign),
          campaign.objective,
          campaignProfit?.currency === selectedCurrency,
        ),
      };
    },
    [campaignProfit?.currency, getCampaignPerformance, ordersByCampaign, selectedCurrency],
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
  const hasMultipleObjectives = objectiveOptions.length > 1;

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
        if (filters.sortBy === "results") {
          const resA = getPrimaryResultMeta(perfA, a.objective, isEn).value;
          const resB = getPrimaryResultMeta(perfB, b.objective, isEn).value;
          return resB - resA;
        }
        if (filters.sortBy === "costPerResult") {
          const metaA = getPrimaryResultMeta(perfA, a.objective, isEn);
          const metaB = getPrimaryResultMeta(perfB, b.objective, isEn);
          const costA = metaA.value > 0 && metaA.cost > 0 ? metaA.cost : Number.POSITIVE_INFINITY;
          const costB = metaB.value > 0 && metaB.cost > 0 ? metaB.cost : Number.POSITIVE_INFINITY;
          return costA - costB;
        }
        if (filters.sortBy === "roas") {
          return (perfB?.roas || 0) - (perfA?.roas || 0);
        }
        if (filters.sortBy === "profit") {
          const profitOf = (campaign: FacebookCampaign) =>
            getProfit(campaign).profit?.expected ?? Number.NEGATIVE_INFINITY;
          return profitOf(b) === profitOf(a) ? 0 : profitOf(b) - profitOf(a);
        }
        if (filters.sortBy === "budget") {
          return (
            getCampaignEffectiveBudget(b, budgetOverrides[b.id]).amount -
            getCampaignEffectiveBudget(a, budgetOverrides[a.id]).amount
          );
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
  }, [campaigns, filters, getCampaignPerformance, getProfit, budgetOverrides, isEn]);

  const visibleCampaigns = filteredCampaigns.slice(0, visibleLimit);
  const currentVisibleCampaignCount = visibleCampaigns.length;
  const currentFilteredCampaignCount = filteredCampaigns.length;

  const allVisibleSelected =
    visibleCampaigns.length > 0 &&
    visibleCampaigns.every((c) => selectedIds.has(c.id));

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleCampaigns.map((c) => c.id)));
    }
  };

  const handleBulkStatusChange = async (action: "ACTIVE" | "PAUSED") => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || bulkProcessing) return;
    setBulkProcessing(true);
    let succeeded = 0;
    let failed = 0;
    for (const id of ids) {
      try {
        if (action === "PAUSED") {
          await facebookAdsService.pauseCampaign(id);
        } else {
          await facebookAdsService.resumeCampaign(id);
        }
        setStatusOverrides((prev) => ({ ...prev, [id]: action }));
        succeeded += 1;
      } catch {
        failed += 1;
      }
    }
    setBulkProcessing(false);
    setSelectedIds(new Set());
    if (succeeded > 0) {
      toast.success(
        action === "PAUSED"
          ? isEn
            ? `Paused ${succeeded} campaign(s)`
            : `تم إيقاف ${succeeded} حملة بنجاح`
          : isEn
            ? `Activated ${succeeded} campaign(s)`
            : `تم تشغيل ${succeeded} حملة بنجاح`,
      );
    }
    if (failed > 0) {
      toast.error(
        isEn
          ? `Failed to update ${failed} campaign(s)`
          : `تعذر تحديث ${failed} حملة على Meta`,
      );
    }
  };

  const handleExportCsv = () => {
    const headers = [
      "Campaign Name",
      "Meta ID",
      "Status",
      "Objective",
      "Budget Scope",
      "Budget",
      "Spend",
      "Result Type",
      "Results",
      "Cost Per Result",
      "Reach",
      "Impressions",
      "Clicks",
      "CTR %",
      "CPC",
      "Frequency",
      "Thumb-Stop %",
      ...(hasProfit ? ["Orders", "Delivered", "Profit After Delivery", "Expected Profit"] : []),
    ];
    const escapeCell = (val: unknown) => {
      const s = String(val ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = filteredCampaigns.map((c) => {
      const perf = getCampaignPerformance(c);
      const res = getPrimaryResultMeta(perf, c.objective, isEn);
      const budget = getCampaignEffectiveBudget(c, budgetOverrides[c.id]);
      const { orders, profit } = getProfit(c);
      return [
        c.name,
        c.facebookCampaignId || "",
        statusOverrides[c.id] || getCampaignEffectiveStatus(c),
        getObjectiveLabel(c.objective),
        budget.scope,
        budget.amount.toFixed(2),
        Number(perf?.spend || 0).toFixed(2),
        res.label,
        res.value,
        res.cost.toFixed(2),
        perf?.reach || 0,
        perf?.impressions || 0,
        perf?.clicks || 0,
        Number(perf?.ctr || 0).toFixed(2),
        Number(perf?.cpc || 0).toFixed(2),
        Number(perf?.frequency || 0).toFixed(2),
        Number(perf?.thumbStopRate || 0).toFixed(2),
        ...(hasProfit
          ? [
              orders?.placed ?? "",
              orders?.delivered ?? "",
              profit?.delivered.toFixed(2) ?? "",
              profit?.expected.toFixed(2) ?? "",
            ]
          : []),
      ].map(escapeCell).join(",");
    });
    const csvContent = "\uFEFF" + [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `meta-ads-${selectedAdAccountId || "campaigns"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(isEn ? `Exported ${filteredCampaigns.length} campaigns to CSV` : `تم تصدير ${filteredCampaigns.length} حملة إلى ملف CSV`);
  };

  return (
    <section className="rounded-xl border border-border/70 bg-card">
      {/* Integrated Unified Toolbar */}
      <div className="border-b border-border/70 p-2.5 sm:p-3.5">
        <div className="flex flex-col gap-2.5">
          {/* Search, filters, and export */}
          <div className="flex items-center gap-2">
            <div className="hidden xl:flex items-center gap-2 text-xs font-semibold text-muted-foreground">
              <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold font-mono tabular-nums text-foreground">
                {formatNumber(currentFilteredCampaignCount)} {isEn ? "campaigns" : "حملة"}
              </span>
              <span>•</span>
              <span
                dir={hasExplicitDateRange ? "ltr" : undefined}
                className={`text-xs font-medium ${
                  hasExplicitDateRange ? "font-mono tabular-nums" : ""
                }`}
              >
                {selectedDateLabel}
              </span>
            </div>

            <div className="relative h-11 sm:h-9 min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3 h-4 w-4 text-muted-foreground" />
              <input
                type="search"
                value={filters.searchTerm}
                onChange={(event) => updateFilters({ searchTerm: event.target.value })}
                placeholder={
                  isEn
                    ? "Search campaigns..."
                    : "ابحث باسم الحملة..."
                }
                className="h-11 sm:h-9 w-full rounded-lg border border-border/70 bg-background ps-9 pe-3 text-xs font-medium text-foreground outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden sm:block sm:w-44">
                <SelectFilter
                  compact
                  icon={Clock3}
                  label={isEn ? "Sort By" : "الترتيب"}
                  value={filters.sortBy}
                  onChange={(value) => updateFilters({ sortBy: value as CampaignSortKey })}
                  options={getSortOptions(isEn)}
                  triggerClassName="min-h-11 sm:min-h-0"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowExtraFilters((prev) => !prev)}
                aria-expanded={showExtraFilters}
                aria-controls="campaign-extra-filters"
                className={`inline-flex h-11 sm:h-9 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  showExtraFilters
                    ? "border-primary/40 bg-primary/10 text-primary"
                    : "border-border/70 bg-card text-foreground hover:bg-muted"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{showExtraFilters ? (isEn ? "Fewer" : "أقل") : (isEn ? "Filters" : "فلاتر")}</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-primary/15 px-1 text-[10px] font-bold font-mono tabular-nums text-primary">
                    {activeFilterCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredCampaigns.length === 0}
                title={isEn ? "Export filtered campaigns to CSV" : "تصدير الحملات الحالية إلى Excel / CSV"}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-auto shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-lg border border-border/70 bg-card px-0 sm:px-2.5 text-xs font-semibold text-foreground hover:bg-muted transition-colors disabled:opacity-45 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 text-primary" />
                <span className="hidden sm:inline">{isEn ? "CSV" : "تصدير CSV"}</span>
              </button>
            </div>
          </div>

          {/* Bulk Actions Contextual Bar */}
          {selectedIds.size > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
              <span className="font-bold text-primary">
                {isEn
                  ? `${selectedIds.size} campaign(s) selected`
                  : `تم تحديد ${selectedIds.size} حملة`}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => void handleBulkStatusChange("ACTIVE")}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-success px-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  <span>{isEn ? "Activate" : "تشغيل المحدد"}</span>
                </button>
                <button
                  type="button"
                  disabled={bulkProcessing}
                  onClick={() => void handleBulkStatusChange("PAUSED")}
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-warning px-2.5 text-xs font-bold text-warning-foreground hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  <PauseCircle className="h-3 w-3" />
                  <span>{isEn ? "Pause" : "إيقاف المحدد"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="inline-flex h-7 items-center rounded-md border border-border/70 bg-card px-2 text-xs font-semibold text-foreground hover:bg-muted cursor-pointer"
                >
                  {isEn ? "Clear" : "إلغاء"}
                </button>
              </div>
            </div>
          )}

          {showExtraFilters && (
            <div id="campaign-extra-filters" className="grid gap-2.5 sm:grid-cols-2 pt-2.5 border-t border-border dark:border-border">
              <div className="flex flex-wrap min-w-0 max-w-full items-center gap-1.5 py-0.5 sm:col-span-2">
                {statusChips.map((chip) => {
                  const isSelected = filters.statusFilter === chip.value;
                  return (
                    <button
                      key={chip.value}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => updateFilters({ statusFilter: chip.value })}
                      className={`inline-flex min-h-11 sm:min-h-0 shrink-0 whitespace-nowrap items-center rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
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

              <div className="sm:hidden">
                <SelectFilter
                  icon={Clock3}
                  label={isEn ? "Sort By" : "الترتيب"}
                  value={filters.sortBy}
                  onChange={(value) => updateFilters({ sortBy: value as CampaignSortKey })}
                  options={getSortOptions(isEn)}
                  triggerClassName="min-h-11 sm:min-h-0"
                />
              </div>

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
                triggerClassName="min-h-11 sm:min-h-0"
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
                triggerClassName="min-h-11 sm:min-h-0"
              />
            </div>
          )}
        </div>
      </div>

      {/* Campaigns Listing */}
      {campaigns.length === 0 ? (
        <div className="flex flex-col items-center gap-3 p-4 sm:p-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/15 dark:text-primary shadow-xs">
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
        <div className="flex flex-col items-center gap-3 p-4 sm:p-12 text-center">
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
        <div className="xl:overflow-x-auto">
          <div className={hasProfit ? "xl:min-w-[915px]" : "xl:min-w-[780px]"}>
          {/* Desktop Table Header - Objective-Aware Complete Telemetry */}
          <div className={`hidden xl:grid ${gridColumns} items-center gap-1.5 border-b border-border/70 bg-muted px-3 py-2 text-xs font-bold text-muted-foreground`}>
            <div className="sticky start-0 z-10 flex items-center gap-2 bg-muted pe-2">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                aria-label={isEn ? "Select all campaigns" : "تحديد كل الحملات"}
                className="h-3.5 w-3.5 rounded border-border accent-primary cursor-pointer"
              />
              <span>{isEn ? "Campaign & Status" : "الحملة والحالة"}</span>
            </div>
            <div className="text-center">
              <span>{isEn ? "Budget" : "الميزانية"}</span>
            </div>
            <div className="text-center">
              <span>{isEn ? "Spend" : "الإنفاق"}</span>
            </div>
            <div className="text-center">
              <span>{isEn ? "Results & Cost" : "النتائج والتكلفة"}</span>
            </div>
            {hasProfit && (
              <div className="text-center">
                <span>{isEn ? "Profit After Delivery" : "الربح بعد التسليم"}</span>
              </div>
            )}
            <div className="text-center">
              <span>{isEn ? "Reach / Impr." : "الوصول / الظهور"}</span>
            </div>
            <div className="text-center">
              <span>CTR / CPC</span>
            </div>
            <div className="text-end">
              <span>{isEn ? "Actions" : "الإجراء"}</span>
            </div>
          </div>

          {/* Campaigns Row List */}
          <div className="divide-y divide-border/70 pb-20">
            {visibleCampaigns.map((campaign) => {
              const performance = getCampaignPerformance(campaign);
              const { orders, profit } = getProfit(campaign);
              const decision = getHealthDecision(performance, campaign.objective, profit?.expected);
              const primaryResult = getPrimaryResultMeta(
                performance,
                campaign.objective,
                isEn,
              );
              const budgetInfo = getCampaignEffectiveBudget(
                campaign,
                budgetOverrides[campaign.id],
              );
              const blockerText =
                campaign.deliveryReadiness?.reasonText ||
                campaign.deliveryReadiness?.reasons?.[0]?.label;

              const effectiveStatus =
                statusOverrides[campaign.id] || getCampaignEffectiveStatus(campaign);
              const isActive = effectiveStatus === "ACTIVE";
              const currentBudget = budgetInfo.amount;
              const isAboBudget = budgetInfo.scope === "ABO";
              const isEditingBudget = editingBudgetId === campaign.id;
              const isToggling = togglingId === campaign.id;
              const isSalesRow = isSalesCampaignObjective(campaign.objective);
              const hasPurchaseValue = (performance?.purchaseValue || 0) > 0;
              const showDesktopMetadata =
                hasMultipleObjectives ||
                Boolean(decision.label && decision.label !== "مستقر") ||
                !campaign.facebookCampaignId ||
                Boolean(blockerText && !isCampaignDelivering(campaign) && isActive);

              return (
                <article
                  key={campaign.id}
                  className="p-3 xl:px-3 xl:py-2.5 transition-colors hover:bg-muted/40"
                >
                  {/* Desktop Grid Layout (xl+) */}
                  <div className={`hidden xl:grid ${gridColumns} items-center gap-1.5`}>
                    {/* Col 1: Select + Switch + Campaign Info (Sticky on horizontal scroll) */}
                    <div className="sticky start-0 z-10 flex items-start gap-2 min-w-0 bg-card pe-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(campaign.id)}
                        onChange={() => toggleSelectOne(campaign.id)}
                        aria-label={isEn ? `Select ${campaign.name}` : `تحديد ${campaign.name}`}
                        className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-border accent-primary cursor-pointer"
                      />
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        aria-label={isEn ? `Activate campaign ${campaign.name}` : `تشغيل الحملة ${campaign.name}`}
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
                          className="block max-w-full truncate text-start text-sm font-bold text-foreground hover:text-primary transition-colors cursor-pointer"
                          title={campaign.name}
                        >
                          {campaign.name}
                        </button>

                        {/* Metadata & status sub-row */}
                        {showDesktopMetadata && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                          {hasMultipleObjectives && (
                            <span className="font-semibold text-foreground/80">
                              {getObjectiveLabel(campaign.objective)}
                            </span>
                          )}
                          {decision.label && decision.label !== "مستقر" && (
                            <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold ${decision.className}`}>
                              {isEn ? decision.labelEn : decision.label}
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
                        )}
                      </div>
                    </div>

                    {/* Col 2: Budget (CBO inline editable / ABO summed from Ad Sets) */}
                    <div className="flex items-center justify-center min-w-0">
                      {isEditingBudget && !isAboBudget ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            value={editBudgetValue}
                            onChange={(e) => setEditBudgetValue(e.target.value)}
                            className="h-6 w-20 rounded-md border border-primary bg-card px-1 text-xs font-semibold tabular-nums text-foreground outline-none"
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
                            className="rounded p-0.5 text-success hover:bg-success/10"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelEditBudget}
                            className="rounded p-0.5 text-muted-foreground hover:bg-muted"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : isAboBudget ? (
                        <button
                          type="button"
                          onClick={() => handleOpenQuickView(campaign)}
                          title={
                            isEn
                            ? "Ad Set Budget (ABO): click to manage ad set budgets"
                            : "ميزانية المجموعات (ABO): اضغط لإدارة ميزانية كل مجموعة"
                          }
                          className="inline-flex flex-col items-center gap-0.5 rounded-lg border border-border/70 bg-muted/60 px-2 py-1 hover:border-primary/40 hover:bg-muted transition-colors cursor-pointer"
                        >
                          <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                            {currentBudget > 0
                              ? formatCurrency(currentBudget, selectedCurrency)
                              : isEn
                                ? "Ad Sets"
                                : "بالمجموعات"}
                          </span>
                          <span className="text-[10px] font-semibold text-primary">
                            ABO{budgetInfo.adSetsCount > 0 ? ` · ${budgetInfo.adSetsCount}` : ""}
                          </span>
                        </button>
                      ) : (
                        <div className="group/b flex items-center gap-1 rounded-lg border border-border/70 bg-muted/60 px-2 py-1">
                          <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                            {formatCurrency(currentBudget, selectedCurrency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => startEditBudget(campaign.id, currentBudget)}
                            title={isEn ? "Edit Daily Budget" : "تعديل الميزانية"}
                            className="rounded p-0.5 text-muted-foreground opacity-0 group-hover/b:opacity-100 hover:text-primary transition-all cursor-pointer"
                          >
                            <Edit2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Col 3: Spend */}
                    <div className="text-center min-w-0">
                      <span className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                        {formatCurrency(performance?.spend || 0, selectedCurrency)}
                      </span>
                    </div>

                    {/* Col 4: Objective-Aware Results & Cost Per Result */}
                    <div className="flex flex-col items-center justify-center text-center min-w-0">
                      <div className="flex items-baseline justify-center gap-1">
                        <span className="font-mono text-xs font-bold tabular-nums text-foreground">
                          {primaryResult.value > 0
                            ? formatNumber(primaryResult.value)
                            : "-"}
                        </span>
                        <span className="text-[11px] font-medium text-muted-foreground">
                          {primaryResult.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center justify-center gap-1 text-[10px] text-muted-foreground">
                        {primaryResult.value > 0 && primaryResult.cost > 0 ? (
                          <span className="whitespace-nowrap font-mono tabular-nums">
                            {formatCurrency(primaryResult.cost, selectedCurrency)} {primaryResult.costUnit}
                          </span>
                        ) : (
                          <span>-</span>
                        )}
                        {(isSalesRow || hasPurchaseValue) && (
                          <span
                            title={
                              hasPurchaseValue
                                ? undefined
                                : isEn
                                  ? "Purchase value not reported by Pixel"
                                  : "قيمة المبيعات غير مسجلة في البيكسل"
                            }
                            className={`rounded px-1 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
                              hasPurchaseValue && (performance?.roas || 0) >= 2
                                ? "bg-success/15 text-success"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {hasPurchaseValue
                              ? `ROAS ${formatNumber(performance?.roas || 0, 2)}x`
                              : isSalesRow && (performance?.purchases || 0) > 0
                                ? isEn
                                  ? "No Pixel Value"
                                  : "بلا قيمة بيع"
                                : null}
                          </span>
                        )}
                      </div>
                    </div>

                    {hasProfit && (
                      <CampaignProfitCell
                        orders={orders}
                        profit={profit}
                        currency={selectedCurrency}
                        knowsDelivery={campaignProfit?.deliveryRate != null}
                        isEn={isEn}
                      />
                    )}

                    {/* Col 5: Reach & Impressions */}
                    <div className="flex flex-col items-center text-center min-w-0" dir="ltr">
                      <span
                        className="whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground"
                        title={isEn ? "Reach" : "الوصول"}
                      >
                        {formatNumber(performance?.reach || performance?.impressions || 0)}
                      </span>
                      <span
                        className="whitespace-nowrap font-mono text-[10px] tabular-nums text-muted-foreground"
                        title={isEn ? "Impressions & Frequency" : "مرات الظهور والتكرار"}
                      >
                        {formatNumber(performance?.impressions || 0)} · {formatNumber(performance?.frequency || 0, 1)}x
                      </span>
                    </div>

                    {/* Col 6: CTR / CPC + Thumb-Stop 3s Hook */}
                    <div className="flex flex-col items-center text-center min-w-0" dir="ltr">
                      <span
                        className={`whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                          (performance?.ctr || 0) >= 1.5
                            ? "text-success"
                            : (performance?.ctr || 0) > 0 && (performance?.ctr || 0) < 1
                              ? "text-warning"
                              : "text-foreground"
                        }`}
                      >
                        {formatPercentage(performance?.ctr || 0)}
                      </span>
                      <span className="whitespace-nowrap font-mono text-[10px] tabular-nums text-muted-foreground">
                        {(performance?.thumbStopRate || 0) > 0 && primaryResult.type === "VIDEO_VIEW"
                          ? `3s ${formatPercentage(performance?.thumbStopRate || 0)}`
                          : (performance?.clicks || 0) > 0
                            ? formatCurrency(performance?.cpc || 0, selectedCurrency)
                            : "-"}
                      </span>
                    </div>

                    {/* Col 7: Action */}
                    <div className="text-end">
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

                  {/* Mobile & Tablet Card Layout (< xl) */}
                  <div className="flex flex-col gap-2.5 xl:hidden">
                    {/* Top line: Switch + Title + Badges */}
                    <div className="flex items-start gap-2 min-w-0">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        aria-label={isEn ? `Activate campaign ${campaign.name}` : `تشغيل الحملة ${campaign.name}`}
                        title={isActive ? (isEn ? "Pause Campaign" : "إيقاف الحملة") : (isEn ? "Resume Campaign" : "تنشيط الحملة")}
                        onClick={() => handleToggleStatus(campaign)}
                        disabled={isToggling}
                        className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-start justify-center rounded-lg text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:opacity-60"
                      >
                        <span
                          className={`relative mt-0.5 inline-flex h-5 w-9 items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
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
                        </span>
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenQuickView(campaign)}
                            className="min-h-11 text-start text-sm font-bold text-foreground hover:text-primary dark:text-white dark:hover:text-primary transition-colors"
                          >
                            {campaign.name}
                          </button>
                          {decision.label && decision.label !== "مستقر" && (
                            <span className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${decision.className}`}>
                              {isEn ? decision.labelEn : decision.label}
                            </span>
                          )}
                        </div>

                        {(hasMultipleObjectives || !campaign.facebookCampaignId) && (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground dark:text-muted-foreground">
                            {hasMultipleObjectives && (
                              <span>{getObjectiveLabel(campaign.objective)}</span>
                            )}
                            {!campaign.facebookCampaignId && (
                              <>
                                {hasMultipleObjectives && <span>•</span>}
                                <span className="text-warning font-bold">{isEn ? "Local" : "محلي"}</span>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Single-depth objective-aware metric row for mobile */}
                    <div className="grid grid-cols-[minmax(0,1.35fr)_minmax(0,1.05fr)_minmax(0,1.1fr)_minmax(0,0.75fr)] gap-1 border-t border-border/70 pt-2 text-center">
                      <div className="min-w-0">
                        <span className="block text-[11px] text-muted-foreground">{isEn ? "Spend" : "الإنفاق"}</span>
                        <span className="block truncate whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                          {formatCurrency(performance?.spend || 0, selectedCurrency)}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {primaryResult.label}
                        </span>
                        <span className="block truncate whitespace-nowrap font-mono text-xs font-bold tabular-nums text-foreground">
                          {primaryResult.value > 0
                            ? formatNumber(primaryResult.value)
                            : "-"}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {hasPurchaseValue
                            ? "ROAS"
                            : isEn
                              ? "Cost"
                              : "التكلفة"}
                        </span>
                        <span
                          className={`block truncate whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                            hasPurchaseValue && (performance?.roas || 0) >= 2
                              ? "text-success"
                              : "text-foreground"
                          }`}
                        >
                          {hasPurchaseValue
                            ? `${formatNumber(performance?.roas || 0, 2)}x`
                            : primaryResult.value > 0 && primaryResult.cost > 0
                              ? formatCurrency(primaryResult.cost, selectedCurrency)
                              : "-"}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <span className="block text-[11px] text-muted-foreground">CTR</span>
                        <span
                          className={`block truncate whitespace-nowrap font-mono text-xs font-bold tabular-nums ${
                            (performance?.ctr || 0) >= 1.5 ? "text-success" : "text-foreground"
                          }`}
                        >
                          {formatPercentage(performance?.ctr || 0)}
                        </span>
                      </div>
                    </div>

                    {orders && (
                      <div className="flex items-center justify-between gap-2 border-t border-border/70 pt-2">
                        <span className="text-[11px] text-muted-foreground">
                          {isEn ? "Profit After Delivery" : "الربح بعد التسليم"}
                        </span>
                        <CampaignProfitCell
                          orders={orders}
                          profit={profit}
                          currency={selectedCurrency}
                          knowsDelivery={campaignProfit?.deliveryRate != null}
                          isEn={isEn}
                          className="items-end text-end"
                        />
                      </div>
                    )}

                    {/* Mobile Footer with Budget (CBO/ABO) + Reach + Details Link */}
                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/70">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground min-w-0">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-mono font-bold tabular-nums text-foreground">
                            {currentBudget > 0 || !isAboBudget
                              ? formatCurrency(currentBudget, selectedCurrency)
                              : isEn
                                ? "Ad Sets"
                                : "بالمجموعات"}
                          </span>
                          {isAboBudget && (
                            <span className="rounded bg-primary/10 px-1 py-0.5 text-[10px] font-bold text-primary">
                              ABO
                            </span>
                          )}
                        </span>
                        {(performance?.reach || 0) > 0 && (
                          <span className="text-[11px] font-mono tabular-nums">
                            {isEn ? "Reach" : "وصول"} {formatNumber(performance?.reach || 0)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleOpenQuickView(campaign)}
                        className="inline-flex h-11 sm:h-9 shrink-0 items-center gap-1 rounded-lg border border-border/70 bg-card px-2.5 text-xs font-bold text-foreground active:scale-[0.97]"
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
