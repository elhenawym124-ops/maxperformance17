import type {
  FacebookAdsPerformanceTotals,
  FacebookCampaignOrders,
  FacebookCampaignProfitReport,
} from "../services/facebookAdsService";
import { formatCurrency, isSalesCampaignObjective } from "./facebookAdsHelpers";

export interface CampaignProfit {
  /** What the delivered orders brought in, less the campaign's spend. */
  delivered: number;
  /** The same once the orders still on their way have ended. */
  expected: number;
  costPerDelivered: number | null;
}

/**
 * Null when the profit cannot be told: too few of the campaign's sales are tied to it here, which
 * would show a loss that is not there, or its spend is in another currency than the orders.
 */
export function getCampaignProfit(
  orders: FacebookCampaignOrders | undefined,
  performance: Pick<FacebookAdsPerformanceTotals, "spend" | "purchases"> | null | undefined,
  objective: string | undefined,
  isSameCurrency: boolean,
): CampaignProfit | null {
  if (!orders || !performance || !isSameCurrency) return null;
  const purchases = performance.purchases || 0;
  // A messages campaign reports no purchases, so there is nothing to compare its orders with.
  const isTracked = purchases > 0 ? orders.placed * 2 >= purchases : isSalesCampaignObjective(objective);
  if (!isTracked) return null;

  const spend = performance.spend || 0;
  return {
    delivered: orders.deliveredMargin - spend,
    expected: orders.expectedMargin - spend,
    costPerDelivered: orders.delivered > 0 ? spend / orders.delivered : null,
  };
}

/** By both ids: a campaign in the list can carry only Meta's. */
export const getOrdersByCampaign = (report: FacebookCampaignProfitReport | null | undefined) =>
  new Map(
    (report?.campaigns ?? []).flatMap((orders) =>
      [orders.campaignId, orders.facebookCampaignId]
        .filter((id): id is string => Boolean(id))
        .map((id): [string, FacebookCampaignOrders] => [id, orders]),
    ),
  );

/** ≈ marks a profit whose product costs were estimated. */
export const formatProfit = (value: number, currency: string, isEstimated = false) => {
  const text = `${isEstimated ? "≈ " : ""}${formatCurrency(value, currency)}`;
  // In Arabic text a leading minus or ≈ moves to the other side of its number without this mark.
  return value < 0 || isEstimated ? `\u200E${text}` : text;
};
