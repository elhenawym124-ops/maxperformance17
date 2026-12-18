import React, { useMemo } from "react";
import {
  Eye,
  MousePointerClick,
  ShoppingBag,
  Target,
  TrendingUp,
  Wallet,
} from "lucide-react";
import MetricCard from "../../../components/advertising/dashboard/MetricCard";
import {
  formatCurrency,
  formatNumber,
  formatPercentage,
  getPrimaryResultMeta,
  isSalesCampaignObjective,
} from "../../../utils/facebookAdsHelpers";
import type {
  FacebookAdsPerformanceSummary,
  FacebookCampaign,
} from "../../../services/facebookAdsService";

interface FacebookAdsDashboardKpiStripProps {
  campaigns: FacebookCampaign[];
  hasExplicitDateRange: boolean;
  isEn: boolean;
  performanceSummary: FacebookAdsPerformanceSummary | null;
  selectedCurrency: string;
  selectedDateLabel: string;
}

const FacebookAdsDashboardKpiStrip: React.FC<FacebookAdsDashboardKpiStripProps> = ({
  campaigns,
  hasExplicitDateRange,
  isEn,
  performanceSummary,
  selectedCurrency,
  selectedDateLabel,
}) => {
  const totals = performanceSummary?.totals;
  const deltas = performanceSummary?.deltas;
  const hasSalesFocus = useMemo(() => {
    const hasSalesObjective = campaigns.some((c) => isSalesCampaignObjective(c.objective));
    const hasRevenue = Number(performanceSummary?.totals.purchaseValue || 0) > 0;
    const hasMultiplePurchases = Number(performanceSummary?.totals.purchases || 0) >= 2;
    return hasSalesObjective || hasRevenue || hasMultiplePurchases;
  }, [campaigns, performanceSummary?.totals.purchaseValue, performanceSummary?.totals.purchases]);
  const formatDelta = (val?: number | null, invertGood = false) => {
    if (val === undefined || val === null || !Number.isFinite(val)) return undefined;
    const sign = val > 0 ? "+" : "";
    return {
      text: `${sign}${val}%`,
      isPositive: invertGood ? val <= 0 : val >= 0,
    };
  };
  const totalCpm =
    totals && totals.impressions > 0
      ? totals.cpm ?? (totals.spend / totals.impressions) * 1000
      : 0;
  const primaryTotalResult = getPrimaryResultMeta(totals, null, isEn);

  return (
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
  );
};

export default FacebookAdsDashboardKpiStrip;
