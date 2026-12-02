const marketingPlanService = require("../services/marketingPlanService");

function getCompanyId(req) {
  return req.user?.companyId;
}

function sendError(res, error, fallbackMessage = "حدث خطأ في خطط الحاسبات") {
  const status = error?.status || 400;
  if (status >= 500) console.error("❌ [MARKETING-PLAN]", error);
  res.status(status).json({
    success: false,
    error: error?.message || fallbackMessage,
  });
}

async function listPlans(req, res) {
  try {
    const plans = await marketingPlanService.listPlans(getCompanyId(req), {
      calculatorKey: req.query.calculatorKey,
      limit: req.query.limit,
    });
    res.json({ success: true, data: plans });
  } catch (error) {
    sendError(res, error);
  }
}

async function getPlan(req, res) {
  try {
    const plan = await marketingPlanService.getPlan(getCompanyId(req), req.params.id);
    res.json({ success: true, data: plan });
  } catch (error) {
    sendError(res, error);
  }
}

async function createPlan(req, res) {
  try {
    const plan = await marketingPlanService.createPlan(
      getCompanyId(req),
      req.user?.id,
      req.body,
    );
    res.status(201).json({
      success: true,
      data: plan,
      message: "تم حفظ الخطة",
    });
  } catch (error) {
    sendError(res, error);
  }
}

async function updatePlan(req, res) {
  try {
    const plan = await marketingPlanService.updatePlan(
      getCompanyId(req),
      req.params.id,
      req.body,
    );
    res.json({ success: true, data: plan, message: "تم تحديث الخطة" });
  } catch (error) {
    sendError(res, error);
  }
}

async function deletePlan(req, res) {
  try {
    const result = await marketingPlanService.deletePlan(getCompanyId(req), req.params.id);
    res.json({ success: true, data: result, message: "تم حذف الخطة" });
  } catch (error) {
    sendError(res, error);
  }
}

module.exports = {
  listPlans,
  getPlan,
  createPlan,
  updatePlan,
  deletePlan,
};
