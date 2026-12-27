const {
  createEmptyPerformanceTotals,
  withDerivedPerformance,
  buildAdFunnel,
  buildAdVerdict,
  buildAdDetailRecommendations,
  buildAdBreakdownRecommendations,
  buildAdComparison,
  buildPerformanceBreakdownRecommendations,
} = require("../../controller/facebookAds/_shared/insightsHelpers");
const {
  getAdGoal,
  isSalesGoal,
  getResultNames,
} = require("../../services/facebookAdGoal");

const summaryOf = (goal, values = {}) =>
  withDerivedPerformance({ ...createEmptyPerformanceTotals(), ...values }, goal);

const messagesSummary = (values = {}) =>
  summaryOf("MESSAGES", {
    impressions: 10000,
    clicks: 300,
    linkClicks: 250,
    spend: 200,
    messages: 20,
    ...values,
  });

const textOf = (value) => JSON.stringify(value);

describe("facebookAdGoal", () => {
  test("an ad set optimised for conversations is a messages ad whatever the campaign says", () => {
    expect(getAdGoal({ objective: "OUTCOME_SALES" }, { optimizationGoal: "conversations" })).toBe("MESSAGES");
    expect(getAdGoal({ objective: "OUTCOME_SALES" }, { optimizationGoal: "OFFSITE_CONVERSIONS" })).toBe("OUTCOME_SALES");
    expect(getAdGoal({ objective: "OUTCOME_TRAFFIC" }, {})).toBe("OUTCOME_TRAFFIC");
    expect(getAdGoal(null, null)).toBe("OUTCOME_SALES");
  });

  test("tells sales goals apart", () => {
    expect(isSalesGoal("")).toBe(true);
    expect(isSalesGoal(undefined)).toBe(true);
    expect(isSalesGoal("OUTCOME_SALES")).toBe(true);
    expect(isSalesGoal("CONVERSIONS")).toBe(true);
    expect(isSalesGoal("CATALOG_SALES")).toBe(true);
    expect(isSalesGoal("MESSAGES")).toBe(false);
    expect(isSalesGoal("OUTCOME_AWARENESS")).toBe(false);
  });

  test("names the result", () => {
    expect(getResultNames("MESSAGE")).toEqual({ one: "المحادثة", none: "ولا محادثة" });
    expect(getResultNames("REACH")).toEqual({ one: "ألف وصول", none: "ولا وصول" });
    expect(getResultNames("OTHER")).toEqual({ one: "النقرة", none: "ولا نقرة" });
  });
});

describe("a messages ad", () => {
  test("has a funnel that ends with conversations", () => {
    const funnel = buildAdFunnel(messagesSummary(), "MESSAGES");
    expect(funnel.steps.map((step) => step.key)).toEqual(["impressions", "linkClicks", "results"]);
    expect(funnel.steps[2]).toEqual({ key: "results", label: "المحادثات", value: 20, rate: 8 });
    expect(funnel.diagnosis.key).toBe("stable");
  });

  test("is told it spent without conversations, not without purchases", () => {
    const summary = messagesSummary({ spend: 150, messages: 0 });
    const funnel = buildAdFunnel(summary, "MESSAGES");
    expect(funnel.diagnosis).toEqual({
      key: "no_results",
      title: "إنفاق بدون نتائج",
      message: "الإعلان صرف من غير ولا محادثة. راجع الكريتيف والجمهور وزرار الإعلان.",
      severity: "HIGH",
    });

    const verdict = buildAdVerdict(summary, summaryOf("MESSAGES"), summaryOf("MESSAGES"), summaryOf("MESSAGES"), "MESSAGES");
    expect(verdict).toEqual({
      status: "FIX",
      label: "يحتاج إصلاح",
      tone: "red",
      reason: "الإعلان صرف من غير ولا محادثة.",
    });
  });

  test("is judged by the cost of a conversation", () => {
    const empty = summaryOf("MESSAGES");
    const summary = messagesSummary();
    const cheaper = messagesSummary({ spend: 100 });
    const dearer = messagesSummary({ spend: 400 });

    expect(buildAdVerdict(summary, empty, dearer, empty, "MESSAGES")).toMatchObject({ status: "MONITOR", label: "مستقر مبدئياً", tone: "blue" });
    expect(buildAdVerdict(dearer, empty, cheaper, empty, "MESSAGES")).toMatchObject({ status: "FIX", label: "أضعف من متوسط المجموعة", tone: "amber" });
    expect(buildAdVerdict(dearer, cheaper, empty, empty, "MESSAGES")).toMatchObject({ status: "WATCH", label: "الأداء يتراجع", tone: "amber" });
    expect(buildAdVerdict(dearer, cheaper, empty, empty, "MESSAGES").reason).toContain("تكلفة المحادثة");
    expect(buildAdVerdict(summaryOf("MESSAGES"), empty, empty, empty, "MESSAGES").status).toBe("NO_DATA");
  });

  test("does not compare the cost with a summary of another result", () => {
    const other = summaryOf("OUTCOME_TRAFFIC", { impressions: 1000, clicks: 100, linkClicks: 100, spend: 1 });
    const verdict = buildAdVerdict(messagesSummary({ spend: 400 }), other, other, other, "MESSAGES");
    expect(verdict.status).toBe("MONITOR");
  });

  test("gets recommendations without purchases, CPA or ROAS", () => {
    const summary = messagesSummary({ spend: 150, messages: 0, frequencySum: 4, frequencySamples: 1 });
    const empty = summaryOf("MESSAGES");
    const funnel = buildAdFunnel(summary, "MESSAGES");
    const recommendations = buildAdDetailRecommendations({
      summary,
      previousSummary: messagesSummary(),
      adSetSummary: messagesSummary({ spend: 10 }),
      campaignSummary: empty,
      funnel,
      ad: { facebookAdId: "meta_ad_1" },
      campaign: { objective: "OUTCOME_SALES" },
      goal: "MESSAGES",
    });

    const titles = recommendations.map((item) => item.title);
    expect(titles).not.toContain("لا تزود الميزانية الآن");
    expect(titles).toContain("راجع إرهاق الجمهور");
    expect(titles).toContain("إنفاق بدون نتائج");
    expect(textOf(recommendations)).not.toMatch(/CPA|ROAS|Purchase/);
  });

  test("gets breakdown recommendations by result", () => {
    const rows = [
      { label: "إناث 25-34", metrics: messagesSummary({ spend: 80, messages: 0 }) },
      { label: "ذكور 25-34", metrics: messagesSummary({ spend: 80, messages: 5 }) },
    ];
    const recommendations = buildAdBreakdownRecommendations(rows, "age_gender", "MESSAGES");
    expect(recommendations[0].title).toBe("إنفاق بدون نتائج: إناث 25-34");
    expect(recommendations[1].title).toBe("أفضل شريحة حالياً: ذكور 25-34");
    expect(textOf(recommendations)).not.toMatch(/Purchase|مشتريات/);
  });

  test("is compared by results, cost and reach", () => {
    const comparison = buildAdComparison(messagesSummary(), messagesSummary({ messages: 10 }));
    expect(comparison.primaryResult).toBe(100);
    expect(comparison.costPerResult).toBe(-50);
    expect(comparison.reach).toBe(0);
  });
});

describe("an awareness ad", () => {
  const awareness = (values = {}) =>
    summaryOf("OUTCOME_AWARENESS", {
      impressions: 20000,
      reach: 15000,
      clicks: 100,
      linkClicks: 80,
      spend: 200,
      ...values,
    });

  test("has no results step and is not blamed for a low click rate", () => {
    const summary = awareness();
    expect(summary.primaryResultType).toBe("REACH");
    const funnel = buildAdFunnel(summary, "OUTCOME_AWARENESS");
    expect(funnel.steps.map((step) => step.key)).toEqual(["impressions", "linkClicks"]);
    expect(funnel.diagnosis.key).toBe("stable");
    const recommendations = buildAdDetailRecommendations({
      summary, previousSummary: summary, adSetSummary: summary, campaignSummary: summary, funnel,
      ad: { facebookAdId: "meta_ad_1" }, campaign: { objective: "OUTCOME_AWARENESS" }, goal: "OUTCOME_AWARENESS",
    });
    expect(recommendations.map((item) => item.title)).toEqual(["لا توجد مشكلة حادة الآن"]);
  });

  test("is judged by the cost of a thousand reached", () => {
    const empty = summaryOf("OUTCOME_AWARENESS");
    const verdict = buildAdVerdict(awareness({ spend: 400 }), empty, awareness(), empty, "OUTCOME_AWARENESS");
    expect(verdict).toMatchObject({ status: "FIX", label: "أضعف من متوسط المجموعة" });
    expect(verdict.reason).toContain("تكلفة ألف وصول");
    expect(textOf(verdict)).not.toMatch(/CPA|ROAS|مشتريات/);
  });
});

describe("a traffic ad", () => {
  const traffic = (values = {}) =>
    summaryOf("OUTCOME_TRAFFIC", {
      impressions: 10000,
      clicks: 300,
      linkClicks: 300,
      landingPageViews: 100,
      spend: 200,
      ...values,
    });

  test("keeps the landing page leak and shows the visits", () => {
    const summary = traffic();
    expect(summary.primaryResultType).toBe("LANDING_PAGE_VIEW");
    const funnel = buildAdFunnel(summary, "OUTCOME_TRAFFIC");
    expect(funnel.steps[2]).toMatchObject({ key: "results", label: "زيارات الصفحة", value: 100 });
    expect(funnel.diagnosis.key).toBe("landing_page_load");
  });

  test("does not blame the landing page of an ad that is not for traffic", () => {
    const summary = traffic();
    expect(buildAdFunnel(summary, "MESSAGES").diagnosis.key).not.toBe("landing_page_load");
  });

  test("has a link click ad with no results step", () => {
    const summary = traffic({ landingPageViews: 0 });
    expect(summary.primaryResultType).toBe("LINK_CLICK");
    expect(buildAdFunnel(summary, "OUTCOME_TRAFFIC").steps).toHaveLength(2);
  });
});

describe("a sales ad", () => {
  const sales = summaryOf("OUTCOME_SALES", {
    impressions: 10000,
    clicks: 300,
    linkClicks: 250,
    landingPageViews: 240,
    spend: 150,
    purchases: 0,
    frequencySum: 4,
    frequencySamples: 1,
  });
  const empty = summaryOf("OUTCOME_SALES");
  const rows = [{ label: "إناث", metrics: sales }];

  test("gives the same output with and without the goal", () => {
    expect(buildAdFunnel(sales, "OUTCOME_SALES")).toEqual(buildAdFunnel(sales));
    expect(buildAdVerdict(sales, empty, empty, empty, "OUTCOME_SALES")).toEqual(buildAdVerdict(sales, empty, empty, empty));
    const input = {
      summary: sales,
      previousSummary: empty,
      adSetSummary: empty,
      campaignSummary: empty,
      funnel: buildAdFunnel(sales),
      ad: { facebookAdId: "meta_ad_1" },
      campaign: { objective: "OUTCOME_SALES" },
    };
    expect(buildAdDetailRecommendations({ ...input, goal: "OUTCOME_SALES" })).toEqual(buildAdDetailRecommendations(input));
    expect(buildAdBreakdownRecommendations(rows, "placement", "OUTCOME_SALES")).toEqual(buildAdBreakdownRecommendations(rows, "placement"));
  });

  test("leaves the report of the whole account as it was", () => {
    const sold = { label: "ذكور", metrics: summaryOf("OUTCOME_SALES", { impressions: 100, spend: 120, purchases: 2 }) };
    const titles = buildPerformanceBreakdownRecommendations([...rows, sold], [], "age_gender").map((item) => item.title);
    expect(titles.some((title) => title.includes("ذكور"))).toBe(true);
  });

  test("still talks about purchases", () => {
    expect(buildAdFunnel(sales).diagnosis.key).toBe("offer_or_tracking");
    expect(buildAdVerdict(sales, empty, empty, empty).reason).toContain("مشتريات");
    expect(buildAdBreakdownRecommendations(rows, "placement")[0].title).toBe("إنفاق بدون مشتريات: إناث");
  });
});
