import React from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowUpRight, RefreshCw } from "lucide-react";
import CampaignsListSection from "../../../components/advertising/dashboard/CampaignsListSection";
import DecisionSummarySection from "../../../components/advertising/dashboard/DecisionSummarySection";
import type {
  FacebookAdAccount,
  FacebookAdsDecisionSummary,
  FacebookAdsPerformanceSummary,
  FacebookCampaign,
  FacebookCampaignProfitReport,
} from "../../../services/facebookAdsService";
import type { DashboardFilters } from "../../../utils/facebookAdsDashboardTypes";
import type { LoadCampaigns } from "./useFacebookAdsDashboardData";

interface FacebookAdsDashboardContentProps {
  accountsError: string | null;
  adAccounts: FacebookAdAccount[];
  campaigns: FacebookCampaign[];
  campaignsError: string | null;
  decisionSummary: FacebookAdsDecisionSummary | null;
  campaignProfit: FacebookCampaignProfitReport | null;
  defaultFilters: DashboardFilters;
  filters: DashboardFilters;
  isEn: boolean;
  loadCampaigns: LoadCampaigns;
  loading: boolean;
  performanceSummary: FacebookAdsPerformanceSummary | null;
  refreshAdAccounts: () => void;
  selectedAdAccountId: string;
  selectedCurrency: string;
  selectedDateLabel: string;
  updateCampaign: (campaign: FacebookCampaign) => void;
  updateFilters: (patch: Partial<DashboardFilters>) => void;
}

const FacebookAdsDashboardContent: React.FC<FacebookAdsDashboardContentProps> = ({
  accountsError,
  adAccounts,
  campaigns,
  campaignsError,
  decisionSummary,
  campaignProfit,
  defaultFilters,
  filters,
  isEn,
  loadCampaigns,
  loading,
  performanceSummary,
  refreshAdAccounts,
  selectedAdAccountId,
  selectedCurrency,
  selectedDateLabel,
  updateCampaign,
  updateFilters,
}) => {
  return (
    <>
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
          <DecisionSummarySection
            decisionSummary={decisionSummary}
            performanceSummary={performanceSummary}
            selectedCurrency={selectedCurrency}
            selectedAdAccountId={selectedAdAccountId}
            part="decisions"
          />

          <CampaignsListSection
            campaigns={campaigns}
            performanceSummary={performanceSummary}
            campaignProfit={campaignProfit}
            selectedCurrency={selectedCurrency}
            selectedAdAccountId={selectedAdAccountId}
            selectedDateLabel={selectedDateLabel}
            filters={filters}
            updateFilters={updateFilters}
            defaultFilters={defaultFilters}
            onCampaignUpdated={updateCampaign}
            onRefresh={() => {
              if (selectedAdAccountId) {
                loadCampaigns(selectedAdAccountId, true);
              }
            }}
          />

          <DecisionSummarySection
            decisionSummary={decisionSummary}
            performanceSummary={performanceSummary}
            selectedCurrency={selectedCurrency}
            selectedAdAccountId={selectedAdAccountId}
            part="alerts"
          />
        </>
      )}
    </>
  );
};

export default FacebookAdsDashboardContent;
