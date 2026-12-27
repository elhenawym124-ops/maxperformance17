/** What the ad was made to bring. The ad set's own goal wins: a sales campaign can aim at chats. */
function getAdGoal(campaign, adSet) {
  if (String(adSet?.optimizationGoal || "").toUpperCase() === "CONVERSATIONS") {
    return "MESSAGES";
  }
  return campaign?.objective || "OUTCOME_SALES";
}

function isSalesGoal(goal) {
  return !goal || /SALES|CONVERSIONS|CATALOG/i.test(goal);
}

const RESULT_NAMES = {
  MESSAGE: { one: "المحادثة", none: "ولا محادثة" },
  LEAD: { one: "العميل المحتمل", none: "ولا عميل محتمل" },
  ENGAGEMENT: { one: "التفاعل", none: "ولا تفاعل" },
  VIDEO_VIEW: { one: "المشاهدة", none: "ولا مشاهدة" },
  LANDING_PAGE_VIEW: { one: "زيارة الصفحة", none: "ولا زيارة" },
  LINK_CLICK: { one: "نقرة الرابط", none: "ولا نقرة" },
  REACH: { one: "ألف وصول", none: "ولا وصول" },
  CLICK: { one: "النقرة", none: "ولا نقرة" },
};

function getResultNames(type) {
  return RESULT_NAMES[type] || RESULT_NAMES.CLICK;
}

module.exports = { getAdGoal, isSalesGoal, getResultNames };
