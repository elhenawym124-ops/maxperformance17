import React from "react";
import { useNavigate } from "react-router-dom";
import { LinkIcon } from "@heroicons/react/24/outline";
import { FacebookAdDetailResponse } from "../../../services/facebookAdsService";
import { getPrimaryResultMeta } from "../../../utils/facebookAdsHelpers";
import { InfoLine, QualityLine, getResultLabels } from "./helpers";

interface AdCreativeQualityPanelProps {
  details: FacebookAdDetailResponse;
  creativePayload: Record<string, unknown>;
  bestSibling: FacebookAdDetailResponse["siblingAds"][number] | undefined;
  isEn: boolean;
  formatCurrency: (value?: number) => string;
  formatNumber: (value?: number) => string;
  formatDecimal: (value?: number, suffix?: string) => string;
}

export const AdCreativeQualityPanel: React.FC<AdCreativeQualityPanelProps> = ({
  details,
  creativePayload,
  bestSibling,
  isEn,
  formatCurrency,
  formatNumber,
  formatDecimal,
}) => {
  const navigate = useNavigate();
  const qualityMetrics = details.quality.metrics || {};
  const byResults = details.decision?.judgedBy === "RESULTS";
  const costLabel = getResultLabels(details.summary.primaryResultType, isEn).cost;
  const getResultCount = (metrics: FacebookAdDetailResponse["summary"]) =>
    `${formatNumber(metrics.primaryResult)} ${getPrimaryResultMeta(metrics, null, isEn).label}`;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
      {/* Creative & Message */}
      <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
        <h2 className="text-base font-black text-foreground">
          {isEn ? "Creative & Message" : "الكريتيف والرسالة"}
        </h2>
        <div className="mt-3 space-y-3 text-sm">
          <div>
            <p className="text-xs font-bold text-muted-foreground">
              {isEn ? "Primary Text" : "النص الأساسي"}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-foreground">
              {details.ad.primaryText || (isEn ? "Not available" : "غير متاح")}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <InfoLine
              label={isEn ? "Headline" : "العنوان"}
              value={details.ad.headline}
              notAvailableText={isEn ? "Not available" : "غير متاح"}
            />
            <InfoLine
              label="CTA"
              value={details.ad.callToAction}
              notAvailableText={isEn ? "Not available" : "غير متاح"}
            />
            <InfoLine
              label={isEn ? "Creative Type" : "النوع"}
              value={details.ad.creativeType}
              notAvailableText={isEn ? "Not available" : "غير متاح"}
            />
            <InfoLine
              label="Creative ID"
              value={String(
                creativePayload["creativeId"] ||
                  (isEn ? "Not available" : "غير متاح"),
              )}
              notAvailableText={isEn ? "Not available" : "غير متاح"}
            />
          </div>
          {details.ad.linkUrl && (
            <a
              href={details.ad.linkUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-xs font-bold text-primary hover:bg-primary/10"
            >
              <LinkIcon className="h-4 w-4" />
              {isEn ? "Open Ad Link" : "فتح رابط الإعلان"}
            </a>
          )}
        </div>
      </div>

      {/* Ad Quality from Meta */}
      <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
        <h2 className="text-base font-black text-foreground">
          {isEn ? "Ad Quality from Meta" : "جودة الإعلان من Meta"}
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2">
          <QualityLine
            label="Quality Ranking"
            value={qualityMetrics.qualityRanking}
            notAvailableText={isEn ? "Not available" : "غير متاح"}
          />
          <QualityLine
            label="Engagement Ranking"
            value={qualityMetrics.engagementRateRanking}
            notAvailableText={isEn ? "Not available" : "غير متاح"}
          />
          <QualityLine
            label="Conversion Ranking"
            value={qualityMetrics.conversionRateRanking}
            notAvailableText={isEn ? "Not available" : "غير متاح"}
          />
        </div>
        {!details.quality.available && (
          <div className="mt-3 rounded-lg border border-dashed border-border bg-muted p-3 text-xs text-foreground">
            {details.quality.error ||
              (isEn
                ? "Quality ranking metrics not currently available from Meta for this ad."
                : "مؤشرات الجودة غير متاحة من Meta لهذا الإعلان حالياً.")}
          </div>
        )}
      </div>

      {/* In-Group Comparison */}
      <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
        <h2 className="text-base font-black text-foreground">
          {isEn ? "In-Group Comparison" : "مقارنة داخل المجموعة"}
        </h2>
        <div className="mt-3 space-y-2">
          {bestSibling && (
            <div className="rounded-lg border border-success bg-success/10 p-3 text-sm text-success">
              <p className="font-black">
                {byResults
                  ? `${isEn ? "Lowest" : "الأقل في"} ${isEn ? costLabel.toLowerCase() : costLabel}:`
                  : isEn ? "Best ROAS:" : "أفضل ROAS:"} {bestSibling.name}
              </p>
              <p className="mt-1 text-xs tabular-nums">
                {byResults ? (
                  <>
                    {getResultCount(bestSibling.metrics)} ·{" "}
                    {formatCurrency(bestSibling.metrics.costPerResult)}
                  </>
                ) : (
                  <>
                    ROAS {formatDecimal(bestSibling.metrics.roas)}x · CPA{" "}
                    {formatCurrency(bestSibling.metrics.cpa)}
                  </>
                )}
              </p>
            </div>
          )}
          {details.siblingAds.slice(0, 5).map((sibling) => (
            <button
              key={sibling.id}
              onClick={() =>
                navigate(`/advertising/facebook-ads/ads/${sibling.id}`)
              }
              className={`w-full rounded-lg border p-3 ${
                isEn ? "text-left" : "text-right"
              } text-sm hover:bg-muted transition-colors ${
                sibling.id === details.ad.id
                  ? "border-primary bg-primary/10"
                  : "border-border bg-card"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="truncate font-bold text-foreground">
                  {sibling.name}
                </span>
                <span className="text-xs font-bold text-muted-foreground tabular-nums">
                  {byResults
                    ? sibling.metrics.primaryResult
                      ? formatCurrency(sibling.metrics.costPerResult)
                      : "—"
                    : `${formatDecimal(sibling.metrics.roas)}x`}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {formatCurrency(sibling.metrics.spend)} ·{" "}
                {byResults
                  ? getResultCount(sibling.metrics)
                  : `${formatNumber(sibling.metrics.purchases)} ${isEn ? "purchases" : "شراء"}`}
              </p>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
