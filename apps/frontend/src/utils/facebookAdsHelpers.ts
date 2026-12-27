/**
 * Facebook Ads Shared Helpers
 *
 * Shared formatting, status, and display utilities used across
 * FacebookAdsDashboard, AsyncReports, CampaignDetails, and other
 * advertising surfaces.
 */

import type {
  FacebookAdAccountBillingHealth,
  FacebookCampaign,
  FacebookAdsPerformanceSummary,
  FacebookAdsBudgetAlertRule,
} from "../services/facebookAdsService";

// ─── Status Sets ─────────────────────────────────────────

export const issueDeliveryStatuses = new Set([
  "WITH_ISSUES",
  "DISAPPROVED",
  "PENDING_REVIEW",
  "PREAPPROVED",
]);

export const pausedDeliveryStatuses = new Set([
  "PAUSED",
  "CAMPAIGN_PAUSED",
  "ADSET_PAUSED",
]);

export const archivedDeliveryStatuses = new Set(["ARCHIVED", "DELETED"]);

export const deliveryStatusOrder: Record<string, number> = {
  DELIVERING: 0,
  ACTIVE: 0,
  IN_PROCESS: 1,
  WITH_ISSUES: 2,
  ACTIVE_NOT_DELIVERING: 2,
  PAUSED: 3,
  CAMPAIGN_PAUSED: 4,
  ADSET_PAUSED: 5,
  ARCHIVED: 6,
  DELETED: 7,
};

// ─── Status Helpers ──────────────────────────────────────

export const getCampaignEffectiveStatus = (campaign: {
  effectiveStatus?: string;
  configuredStatus?: string;
  status: string;
}) => campaign.effectiveStatus || campaign.configuredStatus || campaign.status;

export const getCampaignConfiguredStatus = (campaign: {
  configuredStatus?: string;
  status: string;
}) => campaign.configuredStatus || campaign.status;

export const getCampaignDeliveryStatus = (campaign: FacebookCampaign) =>
  campaign.deliveryReadiness?.status || getCampaignEffectiveStatus(campaign);

export const isCampaignDelivering = (campaign: FacebookCampaign) =>
  campaign.deliveryReadiness?.isDeliverable ??
  getCampaignEffectiveStatus(campaign) === "ACTIVE";

export const getDeliveryLabel = (status: string) => {
  const labels: Record<string, string> = {
    DELIVERING: "يسلم فعلياً",
    ACTIVE_NOT_DELIVERING: "نشط لكن لا يسلم",
    ACTIVE: "نشط فعلياً",
    IN_PROCESS: "قيد المعالجة",
    WITH_ISSUES: "به مشاكل",
    PAUSED: "متوقف",
    CAMPAIGN_PAUSED: "متوقف من الحملة",
    ADSET_PAUSED: "متوقف من المجموعة",
    ARCHIVED: "مؤرشف",
    DELETED: "محذوف",
    DISAPPROVED: "مرفوض",
    PENDING_REVIEW: "قيد المراجعة",
  };

  return labels[status] || status;
};

export const getDeliveryBadge = (status: string) => {
  if (status === "DELIVERING" || status === "ACTIVE") {
    return "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200";
  }

  if (status === "ACTIVE_NOT_DELIVERING") {
    return "bg-orange-100 text-orange-800 dark:bg-orange-950/40 dark:text-orange-200";
  }

  if (issueDeliveryStatuses.has(status)) {
    return "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-200";
  }

  if (pausedDeliveryStatuses.has(status)) {
    return "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-200";
  }

  return "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200";
};

export const getCampaignDeliveryLabel = (campaign: FacebookCampaign) =>
  campaign.deliveryReadiness?.label ||
  getDeliveryLabel(getCampaignDeliveryStatus(campaign));

export const getCampaignDeliveryBadge = (campaign: FacebookCampaign) =>
  getDeliveryBadge(getCampaignDeliveryStatus(campaign));

export const getCampaignDeliverySortRank = (campaign: FacebookCampaign) => {
  const status = getCampaignDeliveryStatus(campaign);
  const baseRank = deliveryStatusOrder[status] ?? 99;

  if (isCampaignDelivering(campaign)) return 0;
  if (getCampaignEffectiveStatus(campaign) === "ACTIVE") return 2;
  return baseRank + 10;
};

export const getStatusLabel = (status: string) => {
  const labels: Record<string, string> = {
    ACTIVE: "نشط",
    PAUSED: "متوقف",
    ARCHIVED: "مؤرشف",
    DELETED: "محذوف",
  };
  return labels[status] || status;
};

// ─── Delivery Filter ─────────────────────────────────────

export type DeliveryFilter =
  | "ALL"
  | "DELIVERING"
  | "PAUSED_OR_OFF"
  | "WITH_ISSUES"
  | "ARCHIVED_DELETED";

export const matchesDeliveryFilter = (
  campaign: FacebookCampaign,
  filter: DeliveryFilter,
) => {
  const effectiveStatus = getCampaignEffectiveStatus(campaign);
  const deliveryStatus = getCampaignDeliveryStatus(campaign);

  if (filter === "ALL") return true;
  if (filter === "DELIVERING") return isCampaignDelivering(campaign);
  if (filter === "WITH_ISSUES")
    return (
      issueDeliveryStatuses.has(effectiveStatus) ||
      issueDeliveryStatuses.has(deliveryStatus)
    );
  if (filter === "PAUSED_OR_OFF")
    return (
      !isCampaignDelivering(campaign) &&
      !issueDeliveryStatuses.has(deliveryStatus) &&
      !archivedDeliveryStatuses.has(effectiveStatus) &&
      !archivedDeliveryStatuses.has(deliveryStatus)
    );
  return (
    archivedDeliveryStatuses.has(effectiveStatus) ||
    archivedDeliveryStatuses.has(deliveryStatus)
  );
};

// ─── Formatting ──────────────────────────────────────────

export const formatCurrency = (value?: number | null, currency = "EGP") => {
  if (value === undefined || value === null) {
    return "غير متاح";
  }

  const num = Number(value);
  if (isNaN(num)) return "0.00 ج.م";

  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);

  const symbol = currency === "EGP" ? "ج.م" : currency;
  return `${formatted} ${symbol}`;
};

export const formatNumber = (value?: number, maximumFractionDigits = 0) => {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
  }).format(num);
};

export const formatPercentage = (value?: number) =>
  `${formatNumber(value || 0, 2)}%`;

/** The account's money line: what a prepaid account has left, otherwise the bill due to Meta. */
export const getAccountMoneyLine = (
  billing?: FacebookAdAccountBillingHealth | null,
  currency = "EGP",
  isEn = false,
): { label: string; value: string } | null => {
  if (billing?.isPrepaid) {
    return {
      label: isEn ? "Balance left" : "الرصيد المتبقي",
      value:
        billing.prepaidLeft == null
          ? isEn ? "Unreadable" : "غير مقروء"
          : formatCurrency(billing.prepaidLeft, currency),
    };
  }
  if (billing?.balance == null) return null;
  return {
    label: isEn ? "Owed to Meta" : "المستحق لـ Meta",
    value: formatCurrency(billing.balance, currency),
  };
};

/** Why the last check of an alert had no amount to compare, or null when it had one. */
export const getAlertCheckProblem = (
  lastObservedLabel?: string | null,
  isEn = false,
): string | null => {
  // A check that worked saves the amount as text; one that did not saves a code.
  if (!lastObservedLabel || !/^[A-Z_]+$/.test(lastObservedLabel)) return null;
  switch (lastObservedLabel) {
    case "NOTHING_LEFT_TO_MEASURE":
      return isEn
        ? "Billed after spending, with no spend cap: nothing left to measure"
        : "الحساب يدفع بعد الصرف وبدون حد إنفاق: لا يوجد متبقٍ نقيسه";
    case "NO_SPEND_CAP":
      return isEn ? "The account has no spend cap" : "لا يوجد حد إنفاق على الحساب";
    default:
      return isEn ? "Could not read the amount from Meta" : "تعذرت قراءة المبلغ من Meta";
  }
};

/** The amount a sent alert was about, or null when none was saved. */
export const getAlertLogAmount = (log: {
  metric: string;
  observedValue?: number | null;
  currency?: string;
  metadata?: Record<string, unknown>;
}): string | null => {
  if (log.observedValue === undefined || log.observedValue === null) return null;
  // Account alerts used to save Meta's bill due as if it were the money left. Those that read the
  // money left keep the bill beside it.
  const isAccountAlert = log.metric === "ACCOUNT_BALANCE" || log.metric === "SPEND_CAP_REMAINING";
  const observation = (log.metadata?.observation || {}) as Record<string, unknown>;
  if (isAccountAlert && !("billDue" in observation)) return null;
  return formatCurrency(log.observedValue, log.currency);
};

export interface PrimaryResultMeta {
  value: number;
  type: NonNullable<
    FacebookAdsPerformanceSummary["totals"]["primaryResultType"]
  >;
  label: string;
  cost: number;
  costUnit: string;
  isPerThousand?: boolean;
}

export const getPrimaryResultMeta = (
  performance?: FacebookAdsPerformanceSummary["totals"] | null,
  objective?: string | null,
  isEn = false,
): PrimaryResultMeta => {
  const perf = performance || {
    impressions: 0,
    clicks: 0,
    spend: 0,
    reach: 0,
    conversions: 0,
    purchases: 0,
    purchaseValue: 0,
    linkClicks: 0,
    landingPageViews: 0,
    ctr: 0,
    cpc: 0,
    cpa: 0,
    roas: 0,
    frequency: 0,
  };

  let type = perf.primaryResultType;
  let value = perf.primaryResult ?? 0;

  if (!type) {
    const obj = String(objective || "").toUpperCase();
    if (/SALES|CONVERSIONS|CATALOG/.test(obj)) {
      type = "PURCHASE";
      value = perf.purchases || 0;
    } else if (/LEAD/.test(obj)) {
      type = (perf.leads || 0) > 0 ? "LEAD" : (perf.messages || 0) > 0 ? "MESSAGE" : "LEAD";
      value = type === "MESSAGE" ? perf.messages || 0 : perf.leads || 0;
    } else if (/ENGAGEMENT|MESSAGE/.test(obj)) {
      if ((perf.messages || 0) > 0) {
        type = "MESSAGE";
        value = perf.messages || 0;
      } else if ((perf.postEngagements || 0) > 0) {
        type = "ENGAGEMENT";
        value = perf.postEngagements || 0;
      } else {
        type = "CLICK";
        value = perf.clicks || 0;
      }
    } else if (/AWARENESS|REACH/.test(obj)) {
      if ((perf.videoViews || 0) > 0 && (perf.reach === 0 || (perf.videoViews || 0) >= perf.impressions * 0.12)) {
        type = "VIDEO_VIEW";
        value = perf.videoViews || 0;
      } else {
        type = "REACH";
        value = perf.reach || perf.impressions || 0;
      }
    } else if (/TRAFFIC/.test(obj)) {
      type = perf.landingPageViews > 0 ? "LANDING_PAGE_VIEW" : "LINK_CLICK";
      value = perf.landingPageViews > 0 ? perf.landingPageViews : perf.linkClicks || perf.clicks;
    } else {
      type = "CLICK";
      value = perf.clicks || 0;
    }
  }

  const isPerThousand = type === "REACH";
  const cost =
    perf.costPerResult !== undefined
      ? perf.costPerResult
      : isPerThousand
        ? value > 0
          ? (perf.spend / value) * 1000
          : 0
        : value > 0
          ? perf.spend / value
          : 0;

  const labelMap: Record<PrimaryResultMeta["type"], { ar: string; en: string; unitAr: string; unitEn: string }> = {
    PURCHASE: { ar: "مبيعة", en: "Sales", unitAr: "CPA", unitEn: "CPA" },
    MESSAGE: { ar: "محادثة", en: "Messages", unitAr: "/ محادثة", unitEn: "/ msg" },
    LEAD: { ar: "عميل محتمل", en: "Leads", unitAr: "/ ليد", unitEn: "/ lead" },
    ENGAGEMENT: { ar: "تفاعل", en: "Engagements", unitAr: "/ تفاعل", unitEn: "/ eng" },
    VIDEO_VIEW: { ar: "مشاهدة فيديو", en: "Video Views", unitAr: "/ مشاهدة", unitEn: "/ view" },
    LANDING_PAGE_VIEW: { ar: "زيارة صفحة", en: "Page Views", unitAr: "/ زيارة", unitEn: "/ view" },
    LINK_CLICK: { ar: "نقرة رابط", en: "Link Clicks", unitAr: "/ نقرة", unitEn: "/ click" },
    REACH: { ar: "وصول", en: "Reach", unitAr: "/ 1K وصول", unitEn: "/ 1K reach" },
    CLICK: { ar: "نقرة", en: "Clicks", unitAr: "CPC", unitEn: "CPC" },
  };

  const entry = labelMap[type] || labelMap.CLICK;

  return {
    value,
    type,
    label: isEn ? entry.en : entry.ar,
    cost,
    costUnit: isEn ? entry.unitEn : entry.unitAr,
    isPerThousand,
  };
};

export const getCampaignEffectiveBudget = (
  campaign: FacebookCampaign,
  overrideBudget?: number,
): { amount: number; scope: "CBO" | "ABO"; adSetsCount: number } => {
  if (overrideBudget !== undefined && overrideBudget > 0) {
    return { amount: overrideBudget, scope: "CBO", adSetsCount: 0 };
  }

  const directBudget = Number(campaign.budgetAmount || 0);
  if (directBudget > 0) {
    return { amount: directBudget, scope: "CBO", adSetsCount: 0 };
  }

  if (campaign.budgetScope === "ABO" || (campaign.effectiveBudgetAmount || 0) > 0) {
    return {
      amount: Number(campaign.effectiveBudgetAmount || 0),
      scope: campaign.budgetScope || "ABO",
      adSetsCount: Number(campaign.adSetsBudgetCount || 0),
    };
  }

  const adSets = campaign.adSets || [];
  const activeBudgets = adSets
    .filter((s) => (s.effectiveStatus || s.status) === "ACTIVE" && Number(s.budgetAmount || 0) > 0)
    .map((s) => Number(s.budgetAmount || 0));
  const allBudgets = adSets
    .filter((s) => Number(s.budgetAmount || 0) > 0)
    .map((s) => Number(s.budgetAmount || 0));
  const chosen = activeBudgets.length > 0 ? activeBudgets : allBudgets;
  const total = Number(chosen.reduce((sum, n) => sum + n, 0).toFixed(2));

  return {
    amount: total,
    scope: total > 0 || adSets.length > 0 ? "ABO" : "CBO",
    adSetsCount: chosen.length,
  };
};

export const formatDate = (date?: string, isEn = false) => {
  if (!date) return isEn ? "Unavailable" : "غير متاح";

  return new Intl.DateTimeFormat(isEn ? "en-GB" : "ar-EG-u-nu-latn", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(date));
};

// ─── Error Handling ──────────────────────────────────────

export const getApiErrorMessage = (error: unknown, fallback: string) => {
  if (error && typeof error === "object" && "response" in error) {
    const response = error.response as {
      data?: { error?: string };
    };

    if (typeof response.data?.error === "string") {
      return response.data.error;
    }
  }

  return fallback;
};

// ─── ROAS Color Coding ──────────────────────────────────

export const getRoasColor = (roas: number) => {
  if (!roas || roas <= 0) return "text-slate-500 dark:text-slate-400";
  if (roas >= 2) return "text-emerald-600 dark:text-emerald-400";
  if (roas >= 1) return "text-warning dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
};

export const getRoasBg = (roas: number) => {
  if (!roas || roas <= 0)
    return "bg-slate-50 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800";
  if (roas >= 2)
    return "bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/50";
  if (roas >= 1)
    return "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/50";
  return "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900/50";
};

// ─── SVG Sparkline ───────────────────────────────────────

export const buildSparklinePath = (
  values: number[],
  width: number,
  height: number,
  padding = 2,
): string => {
  if (values.length < 2) return "";

  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const drawWidth = width - padding * 2;
  const drawHeight = height - padding * 2;
  const stepX = drawWidth / (values.length - 1);

  const points = values.map((v, i) => {
    const x = padding + i * stepX;
    const y = padding + drawHeight - ((v - min) / range) * drawHeight;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return `M${points.join("L")}`;
};

// ─── Health & Decision Helpers ───────────────────────────

export interface HealthDecisionResult {
  label: string;
  labelEn: string;
  detail: string;
  detailEn: string;
  className: string;
  tone: "neutral" | "bad" | "good" | "warn";
}

export const isSalesCampaignObjective = (objective?: string | null): boolean =>
  /SALES|CONVERSIONS|CATALOG/i.test(String(objective || ""));

export const getHealthDecision = (
  performance?: FacebookAdsPerformanceSummary["campaigns"][number]["performance"],
  objective?: string | null,
  /** After delivery and spend. Leave out when it is not known. */
  expectedProfit?: number,
): HealthDecisionResult => {
  if (!performance || performance.impressions === 0) {
    return {
      label: "لا يوجد تسليم",
      labelEn: "No Delivery",
      detail: "لا توجد انطباعات مسجلة بعد، المشكلة غالباً في حالة الحملة أو فحص المجموعات الإعلانية.",
      detailEn: "No impressions recorded yet. Check campaign delivery or ad set status.",
      className: "bg-muted text-muted-foreground",
      tone: "neutral",
    };
  }

  const isSales = !objective || isSalesCampaignObjective(objective);

  if (isSales && performance.spend >= 150 && performance.purchases === 0) {
    return {
      label: "افحص النزيف",
      labelEn: "Inspect Bleed",
      detail: "إنفاق بدون شراء: افحص حدث الشراء في البيكسل، سرعة صفحة الهبوط وسلة الشراء.",
      detailEn: "Spend without purchases: check Purchase Pixel, landing page, and checkout.",
      className: "bg-destructive/15 text-destructive",
      tone: "bad",
    };
  }

  if (performance.frequency >= 3) {
    return {
      label: "إرهاق جمهور",
      labelEn: "Audience Fatigue",
      detail: "التكرار مرتفع (Frequency >= 3): الجمهور بدأ يتشبع، جرب زاوية كرييتيف جديدة أو وسع الاستهداف.",
      detailEn: "High frequency (>= 3): Audience saturation detected, test new creative angles or broaden targeting.",
      className: "bg-warning/15 text-warning",
      tone: "warn",
    };
  }

  if (performance.ctr > 0 && performance.ctr < 1) {
    return {
      label: "CTR منخفض",
      labelEn: "Low CTR",
      detail: "الـ CTR منخفض (أقل من 1%): الانطباعات متوفرة لكن جذب الانتباه ضعيف، ابدأ بتغيير أول 3 ثوانٍ في الكرياتيف.",
      detailEn: "Low CTR (< 1%): Impressions delivered but click-through is low. Test a stronger hook or creative.",
      className: "bg-warning/15 text-warning",
      tone: "warn",
    };
  }

  if (!isSales && performance.ctr >= 1.5 && performance.frequency < 3) {
    return {
      label: "أداء جيد",
      labelEn: "Healthy",
      detail: "معدل النقر والتكرار ضمن النطاق الصحي لهدف الحملة.",
      detailEn: "CTR and frequency are within healthy bounds for this campaign objective.",
      className: "bg-success/15 text-success",
      tone: "good",
    };
  }

  if (expectedProfit !== undefined && expectedProfit < 0) {
    return {
      label: "خسارة بعد التسليم",
      labelEn: "Loss After Delivery",
      detail: "الأوردرات اللي بتتسلّم مش مغطية الصرف: راجع المرتجع والسعر قبل زيادة الميزانية.",
      detailEn: "Delivered orders do not cover the spend: check returns and price before scaling.",
      className: "bg-destructive/15 text-destructive",
      tone: "bad",
    };
  }

  if (performance.roas >= 2 && performance.purchases > 0) {
    return {
      label: "مرشح للتوسيع",
      labelEn: "Scale Candidate",
      detail: "أداء ممتاز (ROAS >= 2x): ارفع الميزانية تدريجياً بنسبة 15-20% مع مراقبة استقرار الـ CPA.",
      detailEn: "Strong ROAS (>= 2x): Scale budget gradually by 15-20% while monitoring CPA stability.",
      className: "bg-success/15 text-success",
      tone: "good",
    };
  }

  return {
    label: "راقب",
    labelEn: "Monitoring",
    detail: "النتائج الحالية ضمن المعدل الطبيعي، استمر بالمراقبة لجمع بيانات كافية لاتخاذ القرار.",
    detailEn: "Performance is within normal range. Continue monitoring for statistically significant data.",
    className: "bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200",
    tone: "neutral",
  };
};

export const getDecisionClass = (tone?: string) => {
  if (tone === "green") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100";
  }
  if (tone === "red") {
    return "border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-100";
  }
  if (tone === "amber") {
    return "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100";
  }
  if (tone === "blue") {
    return "border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-100";
  }
  return "border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100";
};

export const getRulePayload = (
  rule: FacebookAdsBudgetAlertRule,
  isEnabled = rule.isEnabled,
) => ({
  adAccountId: rule.adAccountId || null,
  campaignId: rule.campaignId || null,
  scope: rule.scope,
  metric: rule.metric,
  thresholdAmount: rule.thresholdAmount,
  currency: rule.currency,
  recipientPhones: rule.recipientPhones,
  isEnabled,
  cooldownMinutes: rule.cooldownMinutes,
  settings: rule.settings,
});
