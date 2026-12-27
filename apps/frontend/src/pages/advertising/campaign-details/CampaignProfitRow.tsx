import React from "react";
import type {
  FacebookCampaign,
  FacebookCampaignInsightsResponse,
  FacebookCampaignProfitReport,
} from "../../../services/facebookAdsService";
import { getCampaignProfit } from "../../../utils/campaignProfit";
import { MetricsRow } from "./CampaignMetricsGrid";
import { formatCurrency, formatNumber, formatPercent } from "./types";

interface CampaignProfitRowProps {
  campaign: FacebookCampaign;
  insights: FacebookCampaignInsightsResponse | null;
  report: FacebookCampaignProfitReport | null;
  campaignCurrency: string;
  isEn: boolean;
}

export const CampaignProfitRow: React.FC<CampaignProfitRowProps> = ({
  campaign,
  insights,
  report,
  campaignCurrency,
  isEn,
}) => {
  if (!report) return null;
  const orders = report.campaigns[0];
  if (!orders) {
    return (
      <p className="border-t border-border px-4 py-3 text-xs font-bold text-muted-foreground">
        {isEn ? "No orders are tied to this campaign" : "مفيش أوردرات مربوطة بالحملة"}
      </p>
    );
  }

  const money = (value: number) => formatCurrency(value, campaignCurrency, isEn);
  const count = (value: number) => formatNumber(value, isEn);
  const profit = getCampaignProfit(
    orders,
    insights?.data,
    campaign.objective,
    report.currency === campaignCurrency,
  );
  const purchases = insights?.data.purchases || 0;
  const isUntracked = !profit && orders.placed * 2 < purchases;
  const outOf = (part: number, all: number) => `${count(part)} ${isEn ? "of" : "من"} ${count(all)}`;

  return (
    <MetricsRow
      items={[
        {
          label: `${isEn ? "Profit from delivered orders" : "ربح الأوردرات المتسلّمة"}${
            profit && orders.isCostEstimated ? (isEn ? " (estimated)" : " (تقديري)") : ""
          }`,
          value: profit ? money(profit.delivered) : "—",
          sub:
            profit && orders.inTransit > 0
              ? `${
                  report.deliveryRate !== null
                    ? isEn ? "Expected" : "المتوقع"
                    : isEn ? "If all arrive" : "لو كلها اتسلّمت"
                } ${money(profit.expected)}`
              : isUntracked &&
                `${isEn ? "Sales tied" : "المبيعات المربوطة"} ${outOf(orders.placed, purchases)}`,
        },
        {
          label: isEn ? "Delivered" : "اتسلّم",
          value: outOf(orders.delivered, orders.placed),
          sub: orders.inTransit > 0 && `${isEn ? "On the way" : "في الطريق"} ${count(orders.inTransit)}`,
        },
        {
          label: isEn ? "Cancelled or returned" : "اتلغى أو رجع",
          value: count(orders.cancelled + orders.returned),
          sub: orders.returned > 0 && `${isEn ? "Returned" : "رجع"} ${count(orders.returned)}`,
        },
        {
          label: isEn ? "Cost per delivered order" : "تكلفة الأوردر المتسلّم",
          value: profit?.costPerDelivered != null ? money(profit.costPerDelivered) : "—",
          sub:
            report.deliveryRate !== null &&
            `${isEn ? "Store delivery" : "تسليم المتجر"} ${formatPercent(report.deliveryRate * 100, isEn)}`,
        },
      ]}
    />
  );
};
