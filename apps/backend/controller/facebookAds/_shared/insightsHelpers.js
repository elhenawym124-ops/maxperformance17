/**
 * Performance, Insights, Funnels, Geo and Recommendations Helpers
 */
const {
  PURCHASE_ACTION_TYPES,
  CONVERSION_ACTION_TYPES,
} = require("./constants");
const { toNullableNumber, toFiniteNumber, safeParseJson } = require("./utils");
const { isSalesGoal, getResultNames } = require("../../../services/facebookAdGoal");

const MESSAGE_ACTION_TYPES = [
  "onsite_conversion.messaging_conversation_started_7d",
  "messaging_conversation_started_7d",
  "onsite_conversion.total_messaging_connection",
  "onsite_conversion.messaging_first_reply",
];

const ENGAGEMENT_ACTION_TYPES = [
  "post_engagement",
  "page_engagement",
];

const VIDEO_VIEW_ACTION_TYPES = [
  "video_view",
  "video_thruplay_watched_actions",
];

const LEAD_ACTION_TYPES = [
  "lead",
  "onsite_conversion.lead_grouped",
  "offsite_conversion.fb_pixel_lead",
  "leadgen_grouped",
];

function extractInsightActionsArray(insight) {
  if (Array.isArray(insight?.actions)) {
    return insight.actions;
  }
  if (insight?.breakdown) {
    const parsed =
      typeof insight.breakdown === "string"
        ? safeParseJson(insight.breakdown, null)
        : insight.breakdown;
    if (Array.isArray(parsed?.actions)) {
      return parsed.actions;
    }
  }
  return [];
}

function resolvePrimaryResult(metrics, objective = null) {
  const normalizedObjective = String(objective || "").toUpperCase();
  const spend = Number(metrics.spend || 0);
  const purchases = Number(metrics.purchases || 0);
  const messages = Number(metrics.messages || 0);
  const leads = Number(metrics.leads || 0);
  const postEngagements = Number(metrics.postEngagements || 0);
  const videoViews = Number(metrics.videoViews || 0);
  const landingPageViews = Number(metrics.landingPageViews || 0);
  const linkClicks = Number(metrics.linkClicks || 0);
  const clicks = Number(metrics.clicks || 0);
  const reach = Number(metrics.reach || 0);
  const impressions = Number(metrics.impressions || 0);

  let type = "CLICK";
  let value = clicks;

  if (/SALES|CONVERSIONS|CATALOG/.test(normalizedObjective)) {
    type = "PURCHASE";
    value = purchases;
  } else if (/LEAD/.test(normalizedObjective)) {
    if (leads > 0) {
      type = "LEAD";
      value = leads;
    } else if (messages > 0) {
      type = "MESSAGE";
      value = messages;
    } else {
      type = "LEAD";
      value = leads;
    }
  } else if (/MESSAGE/.test(normalizedObjective)) {
    type = "MESSAGE";
    value = messages;
  } else if (/ENGAGEMENT/.test(normalizedObjective)) {
    if (messages > 0) {
      type = "MESSAGE";
      value = messages;
    } else if (postEngagements > 0) {
      type = "ENGAGEMENT";
      value = postEngagements;
    } else if (videoViews > 0) {
      type = "VIDEO_VIEW";
      value = videoViews;
    } else {
      type = "CLICK";
      value = clicks;
    }
  } else if (/VIDEO/.test(normalizedObjective)) {
    if (videoViews > 0) {
      type = "VIDEO_VIEW";
      value = videoViews;
    } else if (postEngagements > 0) {
      type = "ENGAGEMENT";
      value = postEngagements;
    } else {
      type = "REACH";
      value = reach || impressions;
    }
  } else if (/TRAFFIC|LINK_CLICK/.test(normalizedObjective)) {
    if (landingPageViews > 0) {
      type = "LANDING_PAGE_VIEW";
      value = landingPageViews;
    } else {
      type = "LINK_CLICK";
      value = linkClicks || clicks;
    }
  } else if (/AWARENESS|REACH/.test(normalizedObjective)) {
    if (videoViews > 0 && (reach === 0 || videoViews >= impressions * 0.12)) {
      type = "VIDEO_VIEW";
      value = videoViews;
    } else {
      type = "REACH";
      value = reach || impressions;
    }
  } else {
    // Account-level summary (no single objective)
    if (purchases >= 5) {
      type = "PURCHASE";
      value = purchases;
    } else if (messages > 0) {
      type = "MESSAGE";
      value = messages;
    } else if (leads > 0) {
      type = "LEAD";
      value = leads;
    } else if (postEngagements > 0) {
      type = "ENGAGEMENT";
      value = postEngagements;
    } else if (videoViews > 0) {
      type = "VIDEO_VIEW";
      value = videoViews;
    } else if (purchases > 0) {
      type = "PURCHASE";
      value = purchases;
    } else if (linkClicks > 0) {
      type = "LINK_CLICK";
      value = linkClicks;
    } else {
      type = "CLICK";
      value = clicks;
    }
  }

  const costPerResult =
    type === "REACH"
      ? value > 0
        ? (spend / value) * 1000
        : 0
      : value > 0
        ? spend / value
        : 0;

  return {
    primaryResult: Math.trunc(value),
    primaryResultType: type,
    costPerResult,
  };
}

function getInsightActionValue(rows, actionTypes) {
  if (!Array.isArray(rows)) {
    return 0;
  }

  const normalizedActionTypes = actionTypes.map((type) => type.toLowerCase());
  const match = rows.find((row) =>
    normalizedActionTypes.includes(String(row?.action_type || "").toLowerCase()),
  );

  return toFiniteNumber(match?.value);
}

function aggregateMetaInsights(insights = [], objective = null) {
  const totals = createEmptyPerformanceTotals();
  insights.forEach((insight) => addMetaInsightToTotals(totals, insight));
  return withDerivedPerformance(totals, objective);
}

function getPurchaseRoas(insight, spend, purchaseValue) {
  const roasFromMeta = getInsightActionValue(
    insight.purchase_roas,
    PURCHASE_ACTION_TYPES,
  );

  if (roasFromMeta > 0) {
    return roasFromMeta;
  }

  return spend > 0 ? purchaseValue / spend : 0;
}

function buildInsightPersistenceData(insight) {
  const spend = toFiniteNumber(insight.spend);
  const purchases = getInsightActionValue(insight.actions, PURCHASE_ACTION_TYPES);
  const purchaseValue = getInsightActionValue(
    insight.action_values,
    PURCHASE_ACTION_TYPES,
  );
  const conversions = getInsightActionValue(
    insight.actions,
    CONVERSION_ACTION_TYPES,
  );
  const linkClicks =
    toFiniteNumber(insight.inline_link_clicks) ||
    getInsightActionValue(insight.actions, ["link_click", "omni_link_click"]);
  const landingPageViews = getInsightActionValue(insight.actions, [
    "landing_page_view",
    "omni_landing_page_view",
  ]);
  const cpa =
    getInsightActionValue(insight.cost_per_action_type, PURCHASE_ACTION_TYPES) ||
    (purchases > 0 ? spend / purchases : 0);

  return {
    impressions: Math.trunc(toFiniteNumber(insight.impressions)),
    clicks: Math.trunc(toFiniteNumber(insight.clicks)),
    ctr: toFiniteNumber(insight.ctr),
    cpc: toFiniteNumber(insight.cpc),
    spend,
    conversions: Math.trunc(conversions),
    cpa,
    reach: Math.trunc(toFiniteNumber(insight.reach)),
    frequency: toFiniteNumber(insight.frequency),
    linkClicks: Math.trunc(linkClicks),
    costPerLinkClick: toFiniteNumber(insight.cost_per_inline_link_click),
    landingPageViews: Math.trunc(landingPageViews),
    purchases: Math.trunc(purchases),
    purchaseValue,
    roas: getPurchaseRoas(insight, spend, purchaseValue),
    breakdown: JSON.stringify({
      actions: insight.actions || [],
      actionValues: insight.action_values || [],
      costPerActionType: insight.cost_per_action_type || [],
      purchaseRoas: insight.purchase_roas || [],
      dateStart: insight.date_start || null,
      dateStop: insight.date_stop || null,
    }),
  };
}

function createEmptyPerformanceTotals() {
  return {
    impressions: 0,
    clicks: 0,
    spend: 0,
    reach: 0,
    conversions: 0,
    purchases: 0,
    purchaseValue: 0,
    linkClicks: 0,
    landingPageViews: 0,
    messages: 0,
    postEngagements: 0,
    videoViews: 0,
    leads: 0,
    frequencySum: 0,
    frequencySamples: 0,
  };
}

function addInsightToTotals(totals, insight) {
  totals.impressions += insight.impressions;
  totals.clicks += insight.clicks;
  totals.spend += insight.spend;
  totals.reach += insight.reach;
  totals.conversions += insight.conversions;
  totals.purchases += insight.purchases;
  totals.purchaseValue += insight.purchaseValue;
  totals.linkClicks += insight.linkClicks;
  totals.landingPageViews += insight.landingPageViews;

  const actions = extractInsightActionsArray(insight);
  if (actions.length > 0) {
    totals.messages += Math.trunc(getInsightActionValue(actions, MESSAGE_ACTION_TYPES));
    totals.postEngagements += Math.trunc(getInsightActionValue(actions, ENGAGEMENT_ACTION_TYPES));
    totals.videoViews += Math.trunc(getInsightActionValue(actions, VIDEO_VIEW_ACTION_TYPES));
    totals.leads += Math.trunc(getInsightActionValue(actions, LEAD_ACTION_TYPES));
  }

  if (insight.frequency > 0) {
    totals.frequencySum += insight.frequency;
    totals.frequencySamples += 1;
  }
}

function addMetaInsightToTotals(totals, insight) {
  addInsightToTotals(totals, buildInsightPersistenceData(insight));
}

function withDerivedPerformance(totals, objective = null) {
  const base = {
    impressions: totals.impressions,
    clicks: totals.clicks,
    spend: Number(totals.spend.toFixed(2)),
    reach: totals.reach,
    conversions: totals.conversions,
    purchases: totals.purchases,
    purchaseValue: Number(totals.purchaseValue.toFixed(2)),
    linkClicks: totals.linkClicks,
    landingPageViews: totals.landingPageViews,
    messages: totals.messages || 0,
    postEngagements: totals.postEngagements || 0,
    videoViews: totals.videoViews || 0,
    leads: totals.leads || 0,
    ctr: totals.impressions > 0 ? (totals.clicks / totals.impressions) * 100 : 0,
    cpc: totals.clicks > 0 ? totals.spend / totals.clicks : 0,
    cpm: totals.impressions > 0 ? (totals.spend / totals.impressions) * 1000 : 0,
    cpa: totals.purchases > 0 ? totals.spend / totals.purchases : 0,
    roas: totals.spend > 0 ? totals.purchaseValue / totals.spend : 0,
    thumbStopRate:
      totals.impressions > 0 && (totals.videoViews || 0) > 0
        ? Number((((totals.videoViews || 0) / totals.impressions) * 100).toFixed(2))
        : 0,
    frequency:
      totals.frequencySamples > 0
        ? totals.frequencySum / totals.frequencySamples
        : 0,
  };
  const primary = resolvePrimaryResult(base, objective);
  return {
    ...base,
    ...primary,
  };
}

function buildPeriodDeltas(current, previous) {
  if (!previous || (!previous.spend && !previous.impressions && !previous.clicks)) {
    return null;
  }
  const calc = (cur, prev) => {
    const c = Number(cur || 0);
    const p = Number(prev || 0);
    if (p === 0) return c > 0 ? 100 : null;
    return Number((((c - p) / Math.abs(p)) * 100).toFixed(1));
  };
  return {
    spend: calc(current.spend, previous.spend),
    primaryResult: calc(current.primaryResult, previous.primaryResult),
    costPerResult: calc(current.costPerResult, previous.costPerResult),
    reach: calc(current.reach, previous.reach),
    impressions: calc(current.impressions, previous.impressions),
    clicks: calc(current.clicks, previous.clicks),
    ctr: calc(current.ctr, previous.ctr),
    cpc: calc(current.cpc, previous.cpc),
    cpm: calc(current.cpm, previous.cpm),
    purchases: calc(current.purchases, previous.purchases),
    roas: calc(current.roas, previous.roas),
  };
}

function buildAccountHealthScore(summary, campaigns = []) {
  let score = 100;
  const tips = [];
  const activeCampaigns = Array.isArray(campaigns)
    ? campaigns.filter((c) => String(c.effectiveStatus || c.status || "").toUpperCase() === "ACTIVE")
    : [];

  if (!summary || (summary.impressions || 0) === 0) {
    return {
      score: 60,
      grade: "FAIR",
      label: "بانتظار بيانات كافية",
      labelEn: "Awaiting Data",
      tips: [
        {
          id: "no-delivery",
          text: "فعّل حملة واحدة على الأقل أو زامن بيانات Meta لبدء حساب مؤشر الصحة.",
          textEn: "Activate at least one campaign or sync Meta data to score account health.",
          impact: "HIGH",
        },
      ],
    };
  }

  // 1. Creative engagement / CTR health
  if ((summary.ctr || 0) < 1.0) {
    score -= 18;
    tips.push({
      id: "low-ctr",
      text: `متوسط CTR منخفض (${Number(summary.ctr || 0).toFixed(2)}%): جرّب زوايا كرييتيف جديدة ومقاسات 9:16.`,
      textEn: `Low average CTR (${Number(summary.ctr || 0).toFixed(2)}%): test distinct creative angles in 9:16.`,
      impact: "HIGH",
    });
  } else if ((summary.ctr || 0) < 1.5) {
    score -= 8;
    tips.push({
      id: "moderate-ctr",
      text: "يمكن رفع CTR فوق 1.5% بتفعيل Advantage+ Creative وتجربة هوك أقوى في أول 3 ثوانٍ.",
      textEn: "Lift CTR above 1.5% by enabling Advantage+ Creative and stronger 3-second hooks.",
      impact: "MEDIUM",
    });
  }

  // 2. Audience fatigue (Frequency)
  if ((summary.frequency || 0) >= 3.2) {
    score -= 18;
    tips.push({
      id: "high-freq",
      text: `التكرار مرتفع (${Number(summary.frequency || 0).toFixed(2)}x): الجمهور يتشبع؛ أضف كرييتيف جديد أو وسّع Advantage+ Audience.`,
      textEn: `High frequency (${Number(summary.frequency || 0).toFixed(2)}x): refresh creatives or broaden Advantage+ Audience.`,
      impact: "HIGH",
    });
  } else if ((summary.frequency || 0) >= 2.5) {
    score -= 8;
    tips.push({
      id: "watch-freq",
      text: `التكرار يقترب من التشبع (${Number(summary.frequency || 0).toFixed(2)}x): حضّر 3 زوايا إعلانية جديدة.`,
      textEn: `Frequency approaching fatigue (${Number(summary.frequency || 0).toFixed(2)}x): prepare 3 fresh angles.`,
      impact: "MEDIUM",
    });
  }

  // 3. Creative Diversity (Andromeda 2026 rule)
  const totalActiveAds = activeCampaigns.reduce((sum, c) => sum + Number(c.adsCount || 0), 0);
  if (activeCampaigns.length > 0 && totalActiveAds < 4) {
    score -= 10;
    tips.push({
      id: "creative-diversity",
      text: `عدد الإعلانات النشطة قليل (${totalActiveAds}): محرك Andromeda يفضل 5+ زوايا متنوعة لتحسين التوزيع.`,
      textEn: `Low active creative count (${totalActiveAds}): Andromeda rewards 5+ distinct creative angles.`,
      impact: "MEDIUM",
    });
  }

  // 4. Zero-result spend leak check
  const zeroResultActiveSpend = activeCampaigns.filter(
    (c) => Number(c.performance?.spend || 0) >= 250 && Number(c.performance?.primaryResult || 0) === 0,
  );
  if (zeroResultActiveSpend.length > 0) {
    score -= 15;
    tips.push({
      id: "zero-result-spend",
      text: `${zeroResultActiveSpend.length} حملة نشطة تنفق بدون نتائج مسجلة: راجع هدف التحسين أو البيكسل.`,
      textEn: `${zeroResultActiveSpend.length} active campaign(s) spending with 0 results: audit optimization goal or Pixel.`,
      impact: "HIGH",
    });
  }

  score = Math.max(10, Math.min(100, Math.round(score)));
  const grade = score >= 85 ? "EXCELLENT" : score >= 70 ? "GOOD" : score >= 50 ? "FAIR" : "RISK";
  const labels = {
    EXCELLENT: { ar: "ممتاز", en: "Excellent" },
    GOOD: { ar: "جيد", en: "Good" },
    FAIR: { ar: "يحتاج تحسين", en: "Needs Attention" },
    RISK: { ar: "تحت الخطر", en: "At Risk" },
  };

  if (tips.length === 0) {
    tips.push({
      id: "healthy-scale",
      text: "الحساب في حالة صحية ممتازة: حافظ على إضافة 2-3 زوايا كرييتيف جديدة أسبوعياً للتوسع الآمن.",
      textEn: "Account is healthy: keep introducing 2-3 fresh creative angles weekly to scale safely.",
      impact: "LOW",
    });
  }

  return {
    score,
    grade,
    label: labels[grade].ar,
    labelEn: labels[grade].en,
    tips,
  };
}

function buildPerformanceRecommendations(summary, campaigns) {
  const recommendations = [];

  if (summary.impressions === 0) {
    recommendations.push({
      priority: "HIGH",
      title: "لا توجد بيانات أداء كافية",
      message:
        "زامن الإحصائيات بعد إطلاق الإعلان أو انتظر أول delivery من Meta قبل اتخاذ قرارات تحسين.",
    });
    return recommendations;
  }

  const isSalesObjective = (objective) =>
    /SALES|CONVERSIONS|CATALOG/i.test(String(objective || ""));
  const hasActiveSalesSpend = Array.isArray(campaigns)
    ? campaigns.some(
        (campaign) =>
          isSalesObjective(campaign.objective) &&
          Number(campaign.performance?.spend || 0) > 0,
      )
    : false;

  if (hasActiveSalesSpend && summary.spend > 0 && summary.purchases === 0) {
    recommendations.push({
      priority: "HIGH",
      title: "إنفاق بدون مشتريات",
      message:
        "راجع ربط Meta Pixel / CAPI وأحداث Purchase و InitiateCheckout، ثم اختبر صفحة الهبوط والعرض قبل رفع الميزانية.",
    });
  }

  if (summary.ctr > 0 && summary.ctr < 1) {
    recommendations.push({
      priority: "MEDIUM",
      title: "CTR منخفض",
      message:
        "جرّب Hook أقوى في أول سطر وصورة/فيديو أوضح، لأن الجمهور يرى الإعلان ولا يضغط كفاية.",
    });
  }

  if (summary.frequency > 3) {
    recommendations.push({
      priority: "MEDIUM",
      title: "احتمال إرهاق للجمهور",
      message:
        "التكرار أعلى من 3. جهز نسخة كريتيف جديدة أو وسّع الجمهور قبل ما تكلفة النتيجة تزيد.",
    });
  }

  if (hasActiveSalesSpend && summary.purchases > 0 && summary.purchaseValue > 0 && summary.roas < 1) {
    recommendations.push({
      priority: "HIGH",
      title: "ROAS أقل من 1",
      message:
        "الإعلان يبيع لكن العائد أقل من المصروف. راجع السعر، تكلفة الاكتساب، وصفحة الهبوط.",
    });
  }

  // Only flag missing pixel for purely local campaigns with zero purchases recorded
  const hasTrackedPurchases = (summary.purchases || 0) > 0;
  const campaignsMissingPixel = hasTrackedPurchases
    ? []
    : campaigns.filter(
        (campaign) =>
          /SALES|CONVERSIONS/i.test(campaign.objective || "") &&
          !campaign.pixelId &&
          !campaign.facebookCampaignId &&
          campaign.performanceSource !== "META" &&
          (campaign.performance?.spend || 0) > 0,
      );

  if (campaignsMissingPixel.length > 0) {
    recommendations.push({
      priority: "HIGH",
      title: "حملات مبيعات بدون Pixel محلي",
      message:
        "بعض حملات المبيعات غير مسجل عليها Pixel في النظام، وهذا يصعب قراءة التحويلات والتحسين.",
    });
  }

  if (recommendations.length === 0) {
    recommendations.push({
      priority: "LOW",
      title: "الأداء مستقر مبدئياً",
      message:
        "استمر في مراقبة CPC وROAS يومياً، وابدأ A/B test للعنوان أو أول صورة عند توفر بيانات أكثر.",
    });
  }

  return recommendations;
}

function normalizeGeoPerformanceBreakdown(value) {
  const normalized = String(value || "region").trim().toLowerCase();
  return ["country", "region"].includes(normalized) ? normalized : "region";
}

function getGeoPerformanceLabel(insight, breakdown) {
  if (breakdown === "country") {
    return insight.country || insight.country_code || "غير محدد";
  }

  return insight.region || insight.region_name || insight.country || "غير محدد";
}

function buildGeoPerformanceRecommendations(rows) {
  if (rows.length === 0) {
    return [
      {
        priority: "HIGH",
        title: "لا توجد بيانات جغرافية كافية",
        message:
          "انتظر أول delivery من Meta أو وسّع المدة قبل تقسيم الميزانية بين محافظات.",
      },
    ];
  }

  const topRow = rows[0];
  const recommendations = [
    {
      priority: "MEDIUM",
      title: `أعلى منطقة إنفاقاً: ${topRow.label}`,
      message:
        "راجع ROAS وCPA لهذه المنطقة قبل التوسع. لا تزود الميزانية بناءً على الإنفاق وحده.",
    },
  ];

  if (topRow.metrics.spend < 100) {
    recommendations.push({
      priority: "LOW",
      title: "العينة ما زالت صغيرة",
      message:
        "استنى إنفاق ونتائج أكثر قبل إيقاف محافظات أو نقل الميزانية بينها.",
    });
  }

  return recommendations;
}

function normalizePerformanceBreakdown(value) {
  const normalized = String(value || "age_gender").trim().toLowerCase();
  return [
    "age_gender",
    "placement",
    "platform",
    "device",
    "country",
    "region",
  ].includes(normalized)
    ? normalized
    : "age_gender";
}

function getTranslatedGender(value) {
  const labels = {
    male: "رجال",
    female: "نساء",
    unknown: "غير محدد",
  };
  const normalized = String(value || "unknown").toLowerCase();
  return labels[normalized] || value || "غير محدد";
}

function getTranslatedPublisherPlatform(value) {
  const labels = {
    facebook: "Facebook",
    instagram: "Instagram",
    messenger: "Messenger",
    audience_network: "Audience Network",
    threads: "Threads",
    whatsapp: "WhatsApp",
  };
  const normalized = String(value || "unknown").toLowerCase();
  return labels[normalized] || value || "غير محدد";
}

function getTranslatedPlatformPosition(value) {
  const labels = {
    feed: "Feed",
    stories: "Stories",
    story: "Stories",
    reels: "Reels",
    instagram_reels: "Instagram Reels",
    instagram_stories: "Instagram Stories",
    marketplace: "Marketplace",
    video_feeds: "Video feeds",
    search: "Search",
    right_hand_column: "Right column",
    instream_video: "In-stream video",
    profile_feed: "Profile feed",
    explore: "Explore",
    unknown: "غير محدد",
  };
  const normalized = String(value || "unknown").toLowerCase();
  return labels[normalized] || value || "غير محدد";
}

function getTranslatedDevicePlatform(value) {
  const labels = {
    mobile: "موبايل",
    desktop: "Desktop",
    unknown: "غير محدد",
  };
  const normalized = String(value || "unknown").toLowerCase();
  return labels[normalized] || value || "غير محدد";
}

function getPerformanceBreakdownLabel(insight, breakdown) {
  if (breakdown === "age_gender") {
    return `${insight.age || "غير محدد"} / ${getTranslatedGender(insight.gender)}`;
  }

  if (breakdown === "placement") {
    return `${getTranslatedPublisherPlatform(
      insight.publisher_platform,
    )} - ${getTranslatedPlatformPosition(insight.platform_position)}`;
  }

  if (breakdown === "platform") {
    return getTranslatedPublisherPlatform(insight.publisher_platform);
  }

  if (breakdown === "device") {
    return getTranslatedDevicePlatform(insight.device_platform);
  }

  if (breakdown === "country") {
    return insight.country || insight.country_code || "غير محدد";
  }

  return insight.region || insight.region_name || insight.country || "غير محدد";
}

function getPerformanceBreakdownKey(insight, breakdown) {
  if (breakdown === "age_gender") {
    return `age_gender:${insight.age || "unknown"}:${insight.gender || "unknown"}`;
  }

  if (breakdown === "placement") {
    return `placement:${insight.publisher_platform || "unknown"}:${
      insight.platform_position || "unknown"
    }`;
  }

  if (breakdown === "platform") {
    return `platform:${insight.publisher_platform || "unknown"}`;
  }

  if (breakdown === "device") {
    return `device:${insight.device_platform || "unknown"}`;
  }

  if (breakdown === "country") {
    return `country:${insight.country || insight.country_code || "unknown"}`;
  }

  return `region:${insight.region || insight.region_name || insight.country || "unknown"}`;
}

function buildPerformanceBreakdownRecommendations(rows, campaigns, breakdown) {
  const recommendations = [];

  if (rows.length === 0) {
    return [
      {
        priority: "HIGH",
        title: "لا توجد بيانات breakdown كافية",
        message:
          "وسّع الفترة الزمنية أو انتظر مزامنة Meta؛ بدون شرائح لا نقدر نحدد هل المشكلة جمهور، موضع، أو صفحة هبوط.",
      },
    ];
  }

  const expensiveLowReturn = rows.find(
    (row) => row.metrics.spend >= 100 && row.metrics.purchases === 0,
  );
  if (expensiveLowReturn) {
    recommendations.push({
      priority: "HIGH",
      title: `إنفاق بدون مشتريات: ${expensiveLowReturn.label}`,
      message:
        "هذه الشريحة تسحب ميزانية ولا ترجع مشتريات. راجع الكريتيف/العرض أو استبعدها في اختبار منفصل.",
    });
  }

  const bestRow = rows.find((row) => row.metrics.purchases > 0);
  if (bestRow) {
    recommendations.push({
      priority: "MEDIUM",
      title: `أفضل شريحة حالياً: ${bestRow.label}`,
      message:
        "قسّم القرار على CPA وROAS وليس الإنفاق فقط، ثم اختبر رفع الميزانية تدريجياً إذا العينة كافية.",
    });
  }

  const weakCampaign = campaigns.find(
    (campaign) =>
      campaign.metrics.spend >= 150 &&
      campaign.metrics.purchases === 0 &&
      campaign.rows.length > 0,
  );
  if (weakCampaign) {
    recommendations.push({
      priority: "HIGH",
      title: `حملة تحتاج فحص: ${weakCampaign.campaignName}`,
      message:
        "الحملة تصرف بدون Purchase. افصل التشخيص بين CTR، Landing Page Views، Pixel Purchase، والتكرار قبل إيقافها بالكامل.",
    });
  }

  if (breakdown === "placement") {
    recommendations.push({
      priority: "LOW",
      title: "راجع Advantage+ Placements قبل الاستبعاد",
      message:
        "لو موضع واحد ضعيف، اختبره وحده أو راجع الكريتيف الخاص به بدل إلغاء كل المواضع مرة واحدة.",
    });
  }

  return recommendations.length > 0
    ? recommendations
    : [
        {
          priority: "LOW",
          title: "التوزيع لا يظهر مشكلة حادة",
          message:
            "لا توجد شريحة واضحة تستنزف الميزانية حالياً. راقب الحجم الإحصائي واستكمل التشخيص على مستوى الإعلان.",
        },
      ];
}

function toIsoDateOnly(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseReportDateInput(value) {
  const normalized = String(value || "").trim();
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);

  if (dateOnlyMatch) {
    return new Date(
      Number(dateOnlyMatch[1]),
      Number(dateOnlyMatch[2]) - 1,
      Number(dateOnlyMatch[3]),
    );
  }

  if (!normalized) {
    return null;
  }

  const parsedDate = new Date(normalized);
  return Number.isNaN(parsedDate.getTime()) ? null : parsedDate;
}

function normalizeReportDateRange(startDate, endDate, days = 30) {
  const today = new Date();
  const rangeEnd = parseReportDateInput(endDate) || today;
  const parsedStartDate = parseReportDateInput(startDate);
  const rangeStart = parsedStartDate || new Date(rangeEnd);

  if (!startDate) {
    rangeStart.setDate(rangeStart.getDate() - days + 1);
  }

  rangeStart.setHours(0, 0, 0, 0);
  rangeEnd.setHours(23, 59, 59, 999);

  return {
    rangeStart,
    rangeEnd,
    startDate: toIsoDateOnly(rangeStart),
    endDate: toIsoDateOnly(rangeEnd),
  };
}

function getPreviousDateRange(rangeStart, rangeEnd) {
  const durationMs = Math.max(24 * 60 * 60 * 1000, rangeEnd - rangeStart);
  const previousEnd = new Date(rangeStart);
  previousEnd.setDate(previousEnd.getDate() - 1);
  previousEnd.setHours(23, 59, 59, 999);

  const previousStart = new Date(previousEnd.getTime() - durationMs);
  previousStart.setHours(0, 0, 0, 0);

  return {
    rangeStart: previousStart,
    rangeEnd: previousEnd,
    startDate: toIsoDateOnly(previousStart),
    endDate: toIsoDateOnly(previousEnd),
  };
}

function aggregatePersistedInsights(insights = [], objective = null) {
  const totals = createEmptyPerformanceTotals();
  insights.forEach((insight) => addInsightToTotals(totals, insight));
  return withDerivedPerformance(totals, objective);
}

async function getMetaInsightsOrNull(adsService, metaNodeId, dateRange) {
  if (!adsService || !metaNodeId) {
    return null;
  }

  const result = await adsService.getInsights(metaNodeId, {
    since: dateRange.startDate,
    until: dateRange.endDate,
  });

  return result.success ? result.data || [] : null;
}

function percentChange(current, baseline) {
  if (!baseline) {
    return current > 0 ? 100 : 0;
  }

  return ((current - baseline) / baseline) * 100;
}

function buildAdComparison(current, baseline) {
  return {
    spend: percentChange(current.spend, baseline.spend),
    purchases: percentChange(current.purchases, baseline.purchases),
    roas: percentChange(current.roas, baseline.roas),
    cpa: percentChange(current.cpa, baseline.cpa),
    primaryResult: percentChange(current.primaryResult, baseline.primaryResult),
    costPerResult: percentChange(current.costPerResult, baseline.costPerResult),
    reach: percentChange(current.reach, baseline.reach),
    ctr: percentChange(current.ctr, baseline.ctr),
    frequency: percentChange(current.frequency, baseline.frequency),
  };
}

const RESULT_STEP_LABELS = {
  MESSAGE: "المحادثات",
  LEAD: "العملاء المحتملون",
  ENGAGEMENT: "التفاعل",
  VIDEO_VIEW: "مشاهدات الفيديو",
  LANDING_PAGE_VIEW: "زيارات الصفحة",
};

function buildResultFunnel(summary, goal) {
  const clicks = summary.linkClicks || summary.clicks;
  const type = summary.primaryResultType;
  const names = getResultNames(type);
  const steps = [
    {
      key: "impressions",
      label: "الظهور",
      value: summary.impressions,
      rate: 100,
    },
    {
      key: "linkClicks",
      label: "ضغطات الرابط",
      value: clicks,
      rate: summary.impressions > 0 ? (clicks / summary.impressions) * 100 : 0,
    },
  ];
  if (RESULT_STEP_LABELS[type]) {
    steps.push({
      key: "results",
      label: RESULT_STEP_LABELS[type],
      value: summary.primaryResult,
      rate: clicks > 0 ? (summary.primaryResult / clicks) * 100 : 0,
    });
  }

  let diagnosis = {
    key: "stable",
    title: "لا توجد نقطة تسريب حادة",
    message:
      "الفانل لا يظهر كسر واضح حالياً. راقب الحجم الإحصائي وقارن الشرائح قبل القرار.",
    severity: "LOW",
  };

  if (summary.impressions === 0) {
    diagnosis = {
      key: "no_delivery",
      title: "لا يوجد Delivery كافٍ",
      message:
        "الإعلان لم يجمع ظهوراً كافياً في الفترة الحالية. افحص الحالة والميزانية والـ ad set.",
      severity: "HIGH",
    };
  } else if (
    summary.ctr > 0 &&
    summary.ctr < 1 &&
    type !== "REACH" &&
    type !== "VIDEO_VIEW"
  ) {
    diagnosis = {
      key: "creative",
      title: "المشكلة غالباً في الكريتيف أو أول Hook",
      message:
        "CTR أقل من 1%؛ الجمهور يرى الإعلان لكن لا يضغط بما يكفي. اختبر صورة/فيديو ونص افتتاحي جديد.",
      severity: "MEDIUM",
    };
  } else if (
    /TRAFFIC|LINK_CLICK/i.test(goal) &&
    clicks > 0 &&
    summary.landingPageViews / clicks < 0.65
  ) {
    diagnosis = {
      key: "landing_page_load",
      title: "تسريب بين الضغط وصفحة الهبوط",
      message:
        "نسبة Landing Page Views من الضغطات ضعيفة. راجع سرعة الصفحة، الرابط، والـ Pixel/PageView.",
      severity: "HIGH",
    };
  } else if (summary.spend >= 100 && summary.primaryResult === 0) {
    diagnosis = {
      key: "no_results",
      title: "إنفاق بدون نتائج",
      message: `الإعلان صرف من غير ${names.none}. راجع الكريتيف والجمهور وزرار الإعلان.`,
      severity: "HIGH",
    };
  } else if (summary.frequency > 3.5 && summary.ctr < 1.5) {
    diagnosis = {
      key: "fatigue",
      title: "احتمال إرهاق إعلاني",
      message:
        "التكرار مرتفع والضغط ضعيف نسبياً. جهز نسخة كريتيف جديدة أو وسع الجمهور.",
      severity: "MEDIUM",
    };
  }

  return { steps, diagnosis };
}

function buildAdFunnel(summary, goal) {
  if (goal && !isSalesGoal(goal)) {
    return buildResultFunnel(summary, goal);
  }
  const steps = [
    {
      key: "impressions",
      label: "الظهور",
      value: summary.impressions,
      rate: 100,
    },
    {
      key: "linkClicks",
      label: "ضغطات الرابط",
      value: summary.linkClicks || summary.clicks,
      rate:
        summary.impressions > 0
          ? ((summary.linkClicks || summary.clicks) / summary.impressions) * 100
          : 0,
    },
    {
      key: "landingPageViews",
      label: "مشاهدات صفحة الهبوط",
      value: summary.landingPageViews,
      rate:
        (summary.linkClicks || summary.clicks) > 0
          ? (summary.landingPageViews / (summary.linkClicks || summary.clicks)) *
            100
          : 0,
    },
    {
      key: "conversions",
      label: "أحداث التحويل",
      value: summary.conversions,
      rate:
        summary.landingPageViews > 0
          ? (summary.conversions / summary.landingPageViews) * 100
          : 0,
    },
    {
      key: "purchases",
      label: "المشتريات",
      value: summary.purchases,
      rate:
        summary.landingPageViews > 0
          ? (summary.purchases / summary.landingPageViews) * 100
          : 0,
    },
  ];

  let diagnosis = {
    key: "stable",
    title: "لا توجد نقطة تسريب حادة",
    message:
      "الفانل لا يظهر كسر واضح حالياً. راقب الحجم الإحصائي وقارن الشرائح قبل القرار.",
    severity: "LOW",
  };

  if (summary.impressions === 0) {
    diagnosis = {
      key: "no_delivery",
      title: "لا يوجد Delivery كافٍ",
      message:
        "الإعلان لم يجمع ظهوراً كافياً في الفترة الحالية. افحص الحالة والميزانية والـ ad set.",
      severity: "HIGH",
    };
  } else if (summary.ctr > 0 && summary.ctr < 1) {
    diagnosis = {
      key: "creative",
      title: "المشكلة غالباً في الكريتيف أو أول Hook",
      message:
        "CTR أقل من 1%؛ الجمهور يرى الإعلان لكن لا يضغط بما يكفي. اختبر صورة/فيديو ونص افتتاحي جديد.",
      severity: "MEDIUM",
    };
  } else if (
    (summary.linkClicks || summary.clicks) > 0 &&
    summary.landingPageViews / (summary.linkClicks || summary.clicks) < 0.65
  ) {
    diagnosis = {
      key: "landing_page_load",
      title: "تسريب بين الضغط وصفحة الهبوط",
      message:
        "نسبة Landing Page Views من الضغطات ضعيفة. راجع سرعة الصفحة، الرابط، والـ Pixel/PageView.",
      severity: "HIGH",
    };
  } else if (summary.spend >= 100 && summary.purchases === 0) {
    diagnosis = {
      key: "offer_or_tracking",
      title: "إنفاق بدون Purchase",
      message:
        "الإعلان يصرف بدون مشتريات. راجع العرض، صفحة المنتج، checkout، وصحة حدث Purchase/CAPI.",
      severity: "HIGH",
    };
  } else if (summary.frequency > 3.5 && summary.ctr < 1.5) {
    diagnosis = {
      key: "fatigue",
      title: "احتمال إرهاق إعلاني",
      message:
        "التكرار مرتفع والضغط ضعيف نسبياً. جهز نسخة كريتيف جديدة أو وسع الجمهور.",
      severity: "MEDIUM",
    };
  }

  return { steps, diagnosis };
}

function buildResultVerdict(summary, previousSummary, adSetSummary) {
  const names = getResultNames(summary.primaryResultType);
  const sameType = (other) =>
    other?.primaryResultType === summary.primaryResultType;

  if (summary.spend >= 100 && summary.primaryResult === 0) {
    return {
      status: "FIX",
      label: "يحتاج إصلاح",
      tone: "red",
      reason: `الإعلان صرف من غير ${names.none}.`,
    };
  }

  if (
    sameType(adSetSummary) &&
    adSetSummary.costPerResult > 0 &&
    summary.costPerResult > adSetSummary.costPerResult * 1.25
  ) {
    return {
      status: "FIX",
      label: "أضعف من متوسط المجموعة",
      tone: "amber",
      reason: `تكلفة ${names.one} أعلى من متوسط المجموعة بأكثر من 25%. راجع الشرائح والكريتيف.`,
    };
  }

  if (
    sameType(previousSummary) &&
    previousSummary.costPerResult > 0 &&
    summary.costPerResult > previousSummary.costPerResult * 1.25
  ) {
    return {
      status: "WATCH",
      label: "الأداء يتراجع",
      tone: "amber",
      reason: `تكلفة ${names.one} ارتفعت مقارنة بالفترة السابقة. راقب التكرار والمواضع.`,
    };
  }

  return {
    status: "MONITOR",
    label: "مستقر مبدئياً",
    tone: "blue",
    reason: `تكلفة ${names.one} لا تظهر مشكلة حادة. القرار القادم يعتمد على breakdowns والحجم الإحصائي.`,
  };
}

function buildAdVerdict(summary, previousSummary, adSetSummary, campaignSummary, goal) {
  if (goal && !isSalesGoal(goal) && summary.impressions !== 0) {
    return buildResultVerdict(summary, previousSummary, adSetSummary);
  }

  if (summary.impressions === 0) {
    return {
      status: "NO_DATA",
      label: "لا توجد بيانات كافية",
      tone: "slate",
      reason: "الإعلان يحتاج مزامنة أو فترة أطول قبل تقييم الأداء.",
    };
  }

  if (summary.spend >= 100 && summary.purchases === 0) {
    return {
      status: "FIX",
      label: "يحتاج إصلاح",
      tone: "red",
      reason: "يوجد إنفاق بدون مشتريات، فلا تزود الميزانية قبل فحص الفانل والتتبع.",
    };
  }

  if (summary.purchases >= 2 && summary.roas >= 3) {
    return {
      status: "SCALE",
      label: "قابل للتوسيع",
      tone: "green",
      reason: "ROAS جيد ومعه مشتريات كافية مبدئياً. التوسيع يكون تدريجياً مع مراقبة CPA.",
    };
  }

  if (adSetSummary.cpa > 0 && summary.cpa > adSetSummary.cpa * 1.25) {
    return {
      status: "FIX",
      label: "أضعف من متوسط المجموعة",
      tone: "amber",
      reason: "CPA أعلى من متوسط الـ Ad Set بأكثر من 25%. راجع الشرائح والكريتيف.",
    };
  }

  if (campaignSummary.roas > 0 && summary.roas < campaignSummary.roas * 0.75) {
    return {
      status: "WATCH",
      label: "راقب قبل القرار",
      tone: "amber",
      reason: "ROAS أقل من متوسط الحملة، لكنه لا يكفي وحده للإيقاف بدون قراءة الفانل.",
    };
  }

  if (previousSummary.spend > 0 && summary.cpa > previousSummary.cpa * 1.25) {
    return {
      status: "WATCH",
      label: "الأداء يتراجع",
      tone: "amber",
      reason: "CPA ارتفع مقارنة بالفترة السابقة. راقب التكرار والمواضع.",
    };
  }

  return {
    status: "MONITOR",
    label: "مستقر مبدئياً",
    tone: "blue",
    reason: "الأداء لا يظهر مشكلة حادة. القرار القادم يعتمد على breakdowns والحجم الإحصائي.",
  };
}

function buildAdDetailRecommendations({
  summary,
  previousSummary,
  adSetSummary,
  campaignSummary,
  funnel,
  ad,
  campaign,
  goal,
}) {
  const recommendations = [];
  const byResults = Boolean(goal) && !isSalesGoal(goal);

  if (summary.impressions === 0) {
    recommendations.push({
      priority: "HIGH",
      title: "ابدأ بالمزامنة أو توسيع الفترة",
      message:
        "لا توجد بيانات Delivery كافية. زامن الإعلان أو اختر فترة أطول قبل أي حكم.",
    });
  }

  if (!byResults && summary.spend >= 100 && summary.purchases === 0) {
    recommendations.push({
      priority: "HIGH",
      title: "لا تزود الميزانية الآن",
      message:
        "فيه إنفاق بدون Purchase. افحص Pixel/CAPI، صفحة المنتج، العرض، وسعر الشحن قبل التوسيع.",
    });
  }

  const needsClicks = !byResults || !["REACH", "VIDEO_VIEW"].includes(summary.primaryResultType);
  if (needsClicks && summary.ctr > 0 && summary.ctr < 1) {
    recommendations.push({
      priority: "MEDIUM",
      title: "اختبر Hook وكريتيف جديد",
      message:
        "CTR منخفض. حضّر نسخة أول سطر أقوى وصورة/فيديو يوضح المنتج مباشرة.",
    });
  }

  if (summary.frequency > 3.5) {
    recommendations.push({
      priority: "MEDIUM",
      title: "راجع إرهاق الجمهور",
      message: byResults
        ? "Frequency مرتفعة. جهز إعلان جديد أو وسّع الجمهور قبل ما الأداء يتراجع أكثر."
        : "Frequency مرتفعة. جهز إعلان جديد أو وسّع الجمهور قبل ما CPA يزيد أكثر.",
    });
  }

  if (!byResults && adSetSummary.cpa > 0 && summary.cpa > adSetSummary.cpa * 1.25) {
    recommendations.push({
      priority: "HIGH",
      title: "قارنه بباقي إعلانات المجموعة",
      message:
        "الإعلان أغلى من متوسط الـ Ad Set. لو الـ breakdowns لا تظهر شريحة رابحة، اختبر بديل أو أوقفه.",
    });
  }

  if (!byResults && campaignSummary.roas > 0 && summary.roas > campaignSummary.roas * 1.25) {
    recommendations.push({
      priority: "MEDIUM",
      title: "مرشح لتوسيع تدريجي",
      message:
        "ROAS أعلى من متوسط الحملة. زوّد 15-20% فقط مع مراقبة CPA يومياً.",
    });
  }

  if (!byResults && previousSummary.spend > 0 && summary.roas < previousSummary.roas * 0.75) {
    recommendations.push({
      priority: "MEDIUM",
      title: "راجع سبب التراجع",
      message:
        "ROAS تراجع مقارنة بالفترة السابقة. افتح تقسيم المواضع والعمر/الجنس لتحديد مصدر الهبوط.",
    });
  }

  if (!byResults && /SALES|CONVERSIONS/i.test(campaign?.objective || "") && !campaign?.pixelId) {
    recommendations.push({
      priority: "HIGH",
      title: "Pixel غير واضح على حملة مبيعات",
      message:
        "الحملة هدفها مبيعات لكن Pixel غير مسجل محلياً؛ ده يضعف قراءة Purchase وROAS.",
    });
  }

  if (funnel?.diagnosis?.key && funnel.diagnosis.key !== "stable") {
    recommendations.push({
      priority: funnel.diagnosis.severity || "MEDIUM",
      title: funnel.diagnosis.title,
      message: funnel.diagnosis.message,
    });
  }

  if (!ad?.facebookAdId) {
    recommendations.push({
      priority: "MEDIUM",
      title: "الإعلان غير مربوط بمعرف Meta",
      message:
        "بدون Facebook Ad ID لن تظهر المعاينة أو breakdowns الدقيقة من Meta.",
    });
  }

  return recommendations.length > 0
    ? recommendations
    : [
        {
          priority: "LOW",
          title: "لا توجد مشكلة حادة الآن",
          message:
            "راقب الأداء يومياً وافتح breakdowns قبل أي رفع كبير في الميزانية.",
        },
      ];
}

function buildAdBreakdownRecommendations(rows, breakdown, goal) {
  const byResults = Boolean(goal) && !isSalesGoal(goal);
  if (rows.length === 0) {
    return [
      {
        priority: "HIGH",
        title: "لا توجد بيانات تفصيلية لهذا التقسيم",
        message:
          "زامن الإعلان من Meta أو وسّع الفترة. بدون breakdown لا يمكن تحديد هل المشكلة جمهور أو موضع أو جهاز.",
      },
    ];
  }

  const recommendations = [];
  const wasteRow = rows.find((row) =>
    byResults
      ? row.metrics.spend >= 50 && row.metrics.primaryResult === 0
      : row.metrics.spend >= 50 && row.metrics.purchases === 0,
  );
  if (wasteRow && byResults) {
    recommendations.push({
      priority: "HIGH",
      title: `إنفاق بدون نتائج: ${wasteRow.label}`,
      message:
        "هذه الشريحة تسحب من الميزانية دون نتائج. اختبر استبعادها أو افصل لها كريتيف/عرض مختلف.",
    });
  } else if (wasteRow) {
    recommendations.push({
      priority: "HIGH",
      title: `إنفاق بدون مشتريات: ${wasteRow.label}`,
      message:
        "هذه الشريحة تسحب من الميزانية دون Purchase. اختبر استبعادها أو افصل لها كريتيف/عرض مختلف.",
    });
  }

  const bestRow = rows.find((row) =>
    byResults ? row.metrics.primaryResult > 0 : row.metrics.purchases > 0,
  );
  if (bestRow) {
    recommendations.push({
      priority: "MEDIUM",
      title: `أفضل شريحة حالياً: ${bestRow.label}`,
      message:
        "استخدم هذه الشريحة كنقطة مقارنة عند تقييم باقي الشرائح، ولا توسع قبل حجم عينة كاف.",
    });
  }

  if (breakdown === "placement") {
    recommendations.push({
      priority: "LOW",
      title: "لا تستبعد المواضع دفعة واحدة",
      message:
        "لو موضع ضعيف، اختبر نسخة كريتيف مناسبة له قبل تعطيله بالكامل.",
    });
  }

  return recommendations.length > 0
    ? recommendations
    : [
        {
          priority: "LOW",
          title: "التوزيع مستقر",
          message:
            "لا توجد شريحة واضحة تستنزف الميزانية في هذا التقسيم حالياً.",
        },
      ];
}

module.exports = {
  getInsightActionValue,
  aggregateMetaInsights,
  getPurchaseRoas,
  buildInsightPersistenceData,
  createEmptyPerformanceTotals,
  addInsightToTotals,
  addMetaInsightToTotals,
  withDerivedPerformance,
  buildPeriodDeltas,
  buildAccountHealthScore,
  buildPerformanceRecommendations,
  normalizeGeoPerformanceBreakdown,
  getGeoPerformanceLabel,
  buildGeoPerformanceRecommendations,
  normalizePerformanceBreakdown,
  getTranslatedGender,
  getTranslatedPublisherPlatform,
  getTranslatedPlatformPosition,
  getTranslatedDevicePlatform,
  getPerformanceBreakdownLabel,
  getPerformanceBreakdownKey,
  buildPerformanceBreakdownRecommendations,
  toIsoDateOnly,
  parseReportDateInput,
  normalizeReportDateRange,
  getPreviousDateRange,
  aggregatePersistedInsights,
  getMetaInsightsOrNull,
  percentChange,
  buildAdComparison,
  buildAdFunnel,
  buildAdVerdict,
  buildAdDetailRecommendations,
  buildAdBreakdownRecommendations,
};
