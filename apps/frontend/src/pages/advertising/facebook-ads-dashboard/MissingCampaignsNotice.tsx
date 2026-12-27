import React from "react";
import { Unlink } from "lucide-react";
import { Link } from "react-router-dom";
import type { FacebookCampaignProfitReport } from "../../../services/facebookAdsService";
import { formatNumber } from "../../../utils/facebookAdsHelpers";

interface MissingCampaignsNoticeProps {
  missing?: FacebookCampaignProfitReport["missing"];
  isEn: boolean;
}

const MissingCampaignsNotice: React.FC<MissingCampaignsNoticeProps> = ({ missing, isEn }) => {
  if (!missing?.orders) return null;

  return (
    <section
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border/70 bg-card px-3 py-2 text-xs leading-relaxed text-foreground"
    >
      <Unlink className="h-4 w-4 shrink-0 text-muted-foreground" />
      <p className="min-w-0 flex-1 basis-48">
        {isEn ? "Orders from campaigns outside the linked ad accounts: " : "أوردرات من حملات مش موجودة في الحسابات المربوطة: "}
        <span className="font-mono font-bold tabular-nums">{formatNumber(missing.orders)}</span>
        <span className="text-muted-foreground">
          {isEn ? " · Campaigns: " : " · عدد الحملات: "}
          <span className="font-mono tabular-nums">{formatNumber(missing.campaigns)}</span>
        </span>
      </p>
      <Link
        to="/advertising/facebook-ads/connection"
        className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-transform hover:bg-muted active:scale-[0.97]"
      >
        {isEn ? "Link an account" : "ربط حساب"}
      </Link>
    </section>
  );
};

export default MissingCampaignsNotice;
