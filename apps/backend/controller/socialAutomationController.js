const automationService = require('../services/social/socialAutomationService');

function companyIdOf(req) {
  return req.user?.companyId || null;
}

function fail(res, error, fallback) {
  if (error?.code === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: error.message });
  }
  if (error?.code === 'VALIDATION') {
    return res.status(400).json({ success: false, error: error.message });
  }
  console.error('[SOCIAL-AUTOMATION]', error?.message || error);
  return res.status(500).json({ success: false, error: fallback });
}

const listRules = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.listRules(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل قواعد التفاعل');
  }
};

const createRule = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.createRule(companyId, req.body || {});
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر إنشاء القاعدة');
  }
};

const updateRule = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.updateRule(companyId, req.params.id, req.body || {});
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحديث القاعدة');
  }
};

const deleteRule = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.deleteRule(companyId, req.params.id);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر حذف القاعدة');
  }
};

const listRuns = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.listRuns(companyId, req.query.limit);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل سجل التشغيل');
  }
};

const listOptOuts = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });
  try {
    const data = await automationService.listOptOuts(companyId, req.query.limit);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل قائمة الإيقاف');
  }
};

module.exports = {
  listRules,
  createRule,
  updateRule,
  deleteRule,
  listRuns,
  listOptOuts,
};
