import React, { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bot,
  CalendarDays,
  CreditCard,
  Megaphone,
  MoreVertical,
  Plus,
  RefreshCw,
  ShieldCheck,
  Zap,
} from "lucide-react";
import SelectFilter from "../../../components/advertising/dashboard/SelectFilter";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { normalizeFundingDisplay } from "../../../utils/facebookAdsHelpers";
import type {
  FacebookAdAccount,
  FacebookAdsPerformanceSummary,
} from "../../../services/facebookAdsService";
import type { DashboardFilters } from "../../../utils/facebookAdsDashboardTypes";
import type { FacebookAdsDatePreset } from "../../../utils/facebookAdsReportFilters";

interface FacebookAdsDashboardHeaderProps {
  adAccounts: FacebookAdAccount[];
  datePresets: Array<{ value: FacebookAdsDatePreset; label: string }>;
  filters: DashboardFilters;
  handleDatePresetChange: (value: FacebookAdsDatePreset) => void;
  handleManualRefresh: () => void;
  handleSelectAdAccount: (accountId: string) => void;
  handleSyncWithMeta: () => void;
  isEn: boolean;
  performanceSummary: FacebookAdsPerformanceSummary | null;
  refreshing: boolean;
  selectedAccountBalance: number | null;
  selectedAdAccountId: string;
  selectedCurrency: string;
  selectedFundingDisplay: string | null;
  setCopilotOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setShowHealthTips: React.Dispatch<React.SetStateAction<boolean>>;
  showHealthTips: boolean;
  syncing: boolean;
  updateFilters: (patch: Partial<DashboardFilters>) => void;
}

const FacebookAdsDashboardHeader: React.FC<FacebookAdsDashboardHeaderProps> = ({
  adAccounts,
  datePresets,
  filters,
  handleDatePresetChange,
  handleManualRefresh,
  handleSelectAdAccount,
  handleSyncWithMeta,
  isEn,
  performanceSummary,
  refreshing,
  selectedAccountBalance,
  selectedAdAccountId,
  selectedCurrency,
  selectedFundingDisplay,
  setCopilotOpen,
  setShowHealthTips,
  showHealthTips,
  syncing,
  updateFilters,
}) => {
  const navigate = useNavigate();
  const businessGroups = useMemo(() => {
    const groups = new Map<string, { label: string; accounts: FacebookAdAccount[] }>();
    adAccounts.forEach((account) => {
      const key = account.business?.id || "unassigned";
      const label =
        account.business?.name || (isEn ? "Personal / Unassigned" : "حسابات بدون Business ظاهر");
      if (!groups.has(key)) groups.set(key, { label, accounts: [] });
      groups.get(key)!.accounts.push(account);
    });
    return Array.from(groups.entries());
  }, [adAccounts, isEn]);
  const accountHealth = performanceSummary?.accountHealth;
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

  return (
    <section className="rounded-xl border border-border/70 bg-card p-2.5 sm:p-3.5 xl:flex xl:flex-wrap xl:items-center xl:justify-between xl:gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 xl:contents">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2 xl:order-1">
          <h1 className="inline-flex shrink-0 items-center gap-1.5 text-xl font-bold tracking-tight text-foreground sm:text-2xl">
            <span className="hidden h-6 w-6 items-center justify-center rounded-lg bg-primary/10 text-primary sm:inline-flex sm:h-7 sm:w-7">
              <Megaphone className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            </span>
            <span>{isEn ? "Meta Ads" : "إعلانات Meta"}</span>
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 xl:order-3">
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

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                title={isEn ? "More actions" : "خيارات إضافية"}
                aria-label={isEn ? "More actions" : "خيارات إضافية"}
                className="inline-flex h-11 w-11 sm:h-9 sm:w-9 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground hover:bg-muted transition-colors active:scale-[0.97] cursor-pointer"
              >
                <MoreVertical className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              {accountHealth && (
                <DropdownMenuItem
                  onClick={() => setShowHealthTips((prev) => !prev)}
                  className="min-h-11 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                  <span>{isEn ? "Account health" : "صحة الحساب"}</span>
                  <span className="ms-auto font-mono tabular-nums text-xs text-muted-foreground">
                    {accountHealth.score}/100
                  </span>
                </DropdownMenuItem>
              )}
              {normalizedBalanceText && (
                <DropdownMenuItem
                  onClick={() =>
                    navigate(
                      `/advertising/facebook-ads/budget-alerts${
                        selectedAdAccountId ? `?adAccountId=${selectedAdAccountId}` : ""
                      }`,
                    )
                  }
                  className="min-h-11 cursor-pointer"
                >
                  <CreditCard className="h-4 w-4 text-muted-foreground" />
                  <span>{isEn ? "Available balance" : "الرصيد المتوفر"}</span>
                  <span className="ms-auto font-mono tabular-nums text-xs text-muted-foreground">
                    {compactBalanceText}
                  </span>
                </DropdownMenuItem>
              )}
              {(accountHealth || normalizedBalanceText) && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onClick={() => setCopilotOpen(true)}
                className="min-h-11 cursor-pointer"
              >
                <Bot className="h-4 w-4 text-primary" />
                <span>{isEn ? "Media Buyer" : "الميديا باير"}</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void handleManualRefresh()}
                disabled={refreshing}
                className="min-h-11 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
                <span>{isEn ? "Refresh data" : "تحديث البيانات"}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 xl:order-2 xl:mt-0 xl:flex-1 xl:flex-nowrap xl:border-t-0 xl:pt-0">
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
        <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-border/50 pt-2.5 sm:grid-cols-[11rem_11rem] xl:order-4 xl:basis-full">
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

      {showHealthTips && accountHealth && accountHealth.tips.length > 0 && (
        <div id="facebook-ads-account-health-tips" className="mt-2.5 border-t border-border/70 pt-2.5 xl:order-5 xl:basis-full">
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
  );
};

export default FacebookAdsDashboardHeader;
