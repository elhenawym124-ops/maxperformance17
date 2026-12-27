import React from "react";
import type { FacebookCampaignOrders } from "../../../services/facebookAdsService";
import { formatProfit, type CampaignProfit } from "../../../utils/campaignProfit";
import { formatNumber } from "../../../utils/facebookAdsHelpers";

interface CampaignProfitCellProps {
  orders?: FacebookCampaignOrders;
  profit: CampaignProfit | null;
  currency: string;
  knowsDelivery: boolean;
  isEn: boolean;
  className?: string;
}

const getTone = (profit: CampaignProfit | null) => {
  if (profit && profit.delivered > 0) return "text-success";
  // A loss now can be only orders that have not arrived yet.
  return profit && profit.expected < 0 ? "text-destructive" : "text-foreground";
};

const CampaignProfitCell: React.FC<CampaignProfitCellProps> = ({
  orders,
  profit,
  currency,
  knowsDelivery,
  isEn,
  className = "items-center text-center",
}) => (
  <div className={`flex min-w-0 flex-col ${className}`}>
    <span className={`whitespace-nowrap font-mono text-xs font-bold tabular-nums ${getTone(profit)}`}>
      {profit ? formatProfit(profit.delivered, currency, orders?.isCostEstimated) : "-"}
    </span>
    {orders && (
      <span className="text-[10px] tabular-nums text-muted-foreground">
        {profit && orders.inTransit > 0
          ? `${knowsDelivery ? (isEn ? "Expected" : "المتوقع") : isEn ? "If all arrive" : "لو كلها اتسلّمت"} ${
              profit.expected < 0 ? "\u200E" : ""
            }${formatNumber(profit.expected)}`
          : isEn
            ? `${formatNumber(orders.delivered)} of ${formatNumber(orders.placed)} delivered`
            : `اتسلّم ${formatNumber(orders.delivered)} من ${formatNumber(orders.placed)}`}
      </span>
    )}
  </div>
);

export default CampaignProfitCell;
