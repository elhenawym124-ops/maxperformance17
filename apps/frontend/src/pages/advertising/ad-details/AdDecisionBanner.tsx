import React from "react";
import { FacebookAdDetailResponse } from "../../../services/facebookAdsService";
import { getResultLabels, getVerdictClass } from "./helpers";

const COST_SOURCES: Record<string, { ar: string; en: string }> = {
  PRODUCT: { ar: "مسجلة في المنتج", en: "From the product" },
  VARIANT_AVERAGE: { ar: "متوسط أنواع المنتج", en: "Average of variants" },
  ORDER_ITEMS: { ar: "من الأوردرات", en: "From the orders" },
  ESTIMATED_60_PERCENT: { ar: "تقديرية: 60% من السعر", en: "Estimate: 60% of the price" },
};

interface AdDecisionBannerProps {
  decision: FacebookAdDetailResponse["decision"];
  isEn: boolean;
  formatCurrency: (value?: number) => string;
  formatNumber: (value?: number) => string;
  formatDecimal: (value?: number, suffix?: string) => string;
}

export const AdDecisionBanner: React.FC<AdDecisionBannerProps> = ({
  decision,
  isEn,
  formatCurrency,
  formatNumber,
  formatDecimal,
}) => {
  if (!decision) return null;

  const { deliveredProfit, estimatedProfit, deliveryRate } = decision.metrics ?? {};
  const isDelivered = typeof deliveredProfit === "number";
  const hasRate = typeof deliveryRate === "number";
  const adOrders = decision.attribution?.exactOrders ?? 0;
  const inTransit = decision.attribution?.exactInTransitOrders ?? 0;
  // In Arabic text a leading minus moves to the other side of its number without this mark.
  const formatProfit = (value?: number | null) => `${(value ?? 0) < 0 ? "\u200E" : ""}${formatCurrency(value ?? undefined)}`;
  const costSource = COST_SOURCES[decision.economics?.costSource ?? ""];
  const hasUnitCost = Boolean(costSource) && Number(decision.economics?.unitCost) > 0;
  const byResults = decision.judgedBy === "RESULTS";
  const showProfit = !byResults || typeof estimatedProfit === "number";
  const showOrders = !byResults || adOrders > 0;
  const costLabel = getResultLabels(decision.metrics?.resultType, isEn).cost;
  const gridClass = !byResults
    ? "xl:grid-cols-[1.35fr_repeat(5,minmax(0,1fr))]"
    : showProfit
      ? "xl:grid-cols-[1.35fr_repeat(4,minmax(0,1fr))]"
      : showOrders
        ? "xl:grid-cols-[1.35fr_repeat(3,minmax(0,1fr))]"
        : "xl:grid-cols-[1.35fr_repeat(2,minmax(0,1fr))]";
  const renderCostBox = (title: string, value?: number) => (
    <div className="rounded-md border border-border px-2.5 py-2">
      <p className="text-[10px] font-bold text-muted-foreground">{title}</p>
      <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
        {value ? formatCurrency(value) : "—"}
      </p>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{costLabel}</p>
    </div>
  );

  return (
    <div className="rounded-lg border border-border bg-card p-2.5 shadow-sm">
      <div className={`grid gap-2 ${gridClass}`}>
        <div className={`rounded-md border px-2.5 py-2 ${getVerdictClass(decision.tone)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-black">{decision.label}</span>
            <span className="text-[11px] font-black tabular-nums">
              {isEn ? "Confidence" : "ثقة"} {formatNumber(decision.confidence?.score)}%
            </span>
          </div>
          <p className="mt-1 line-clamp-1 text-[11px] font-semibold">
            {decision.reason}
          </p>
          <p className="mt-0.5 line-clamp-1 text-[11px] opacity-80">
            {decision.nextAction}
          </p>
        </div>
        {byResults && renderCostBox(isEn ? "Campaign average" : "متوسط الحملة", decision.metrics?.campaignCostPerResult)}
        {byResults && renderCostBox(isEn ? "Previous period" : "الفترة السابقة", decision.metrics?.previousCostPerResult)}
        {!byResults && (
          <>
            <div className="rounded-md border border-border px-2.5 py-2">
              <p className="text-[10px] font-bold text-muted-foreground">
                {isEn ? "Target CPA" : "هدف CPA"}
              </p>
              <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
                {formatCurrency(decision.economics?.targetCpa)}
              </p>
            </div>
            <div className="rounded-md border border-border px-2.5 py-2">
              <p className="text-[10px] font-bold text-muted-foreground">
                {isEn ? "Break-even ROAS" : "Break-even ROAS"}
              </p>
              <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
                {formatDecimal(decision.economics?.breakEvenRoas)}x
              </p>
            </div>
          </>
        )}
        {showProfit && (
          <div className="rounded-md border border-border px-2.5 py-2">
            <p className="text-[10px] font-bold text-muted-foreground">
              {isDelivered
                ? isEn ? "Profit from delivered orders" : "ربح الأوردرات المتسلّمة"
                : isEn ? "Estimated Profit" : "ربح تقديري"}
            </p>
            <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
              {formatProfit(isDelivered ? deliveredProfit : estimatedProfit)}
            </p>
            {isDelivered && inTransit > 0 ? (
              <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                {hasRate
                  ? isEn ? "Expected" : "المتوقع"
                  : isEn ? "If all arrive" : "لو كلها اتسلّمت"}{" "}
                {formatProfit(estimatedProfit)}
              </p>
            ) : !isDelivered && (
              <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                {hasRate
                  ? `${isEn ? "Delivery rate" : "نسبة التسليم"} ${formatNumber(deliveryRate * 100)}%`
                  : isEn ? "Returns not counted" : "من غير حساب المرتجع"}
              </p>
            )}
          </div>
        )}
        {showOrders && (
          <div className="rounded-md border border-border px-2.5 py-2">
            <p className="text-[10px] font-bold text-muted-foreground">
              {isEn ? "Ad's orders delivered" : "اتسلّم من أوردرات الإعلان"}
            </p>
            <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
              {adOrders > 0
                ? `${formatNumber(decision.attribution?.exactDeliveredOrders)} ${isEn ? "of" : "من"} ${formatNumber(adOrders)}`
                : "—"}
            </p>
            {inTransit > 0 && (
              <p className="mt-0.5 text-[10px] text-muted-foreground tabular-nums">
                {isEn ? "On the way" : "في الطريق"} {formatNumber(inTransit)}
              </p>
            )}
          </div>
        )}
        {!byResults && (
          <div className="rounded-md border border-border px-2.5 py-2">
            <p className="text-[10px] font-bold text-muted-foreground">
              {isEn ? "Product Cost" : "تكلفة المنتج"}
            </p>
            <p className="mt-0.5 text-sm font-black text-foreground tabular-nums">
              {hasUnitCost ? formatCurrency(decision.economics?.unitCost) : isEn ? "Not available" : "غير متاح"}
            </p>
            {hasUnitCost && costSource && (
              <p className="mt-0.5 text-[10px] text-muted-foreground">{isEn ? costSource.en : costSource.ar}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
