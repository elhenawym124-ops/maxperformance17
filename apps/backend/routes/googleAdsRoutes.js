const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const googleAdsService = require('../services/googleAdsService');

router.use(verifyToken.authenticateToken);

const ADMIN_WRITE_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'MANAGER']);

function scopedCompanyId(req) {
  const direct = req.user?.companyId || req.user?.company_id || null;
  if (direct) return String(direct);
  const role = String(req.user?.role || '').toUpperCase();
  if (req.user?.service || role === 'SUPER_ADMIN') {
    const fromHeader = String(req.headers['x-company-id'] || req.headers['X-Company-Id'] || '').trim();
    return fromHeader || null;
  }
  return null;
}

function requireAdminOrService(req, res, next) {
  const role = String(req.user?.role || '').toUpperCase();
  if (req.user?.service || ADMIN_WRITE_ROLES.has(role)) return next();
  return res.status(403).json({
    success: false,
    code: 'OWNER_OR_ADMIN_REQUIRED',
    error: 'تعديل حملات Google Ads متاح للمالك أو المدير العام أو خدمة الوكلاء فقط',
  });
}

router.get('/status', async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await googleAdsService.getStatus(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.get('/campaigns', async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const campaigns = await googleAdsService.listCampaigns(companyId, {
      customerId: req.query?.customerId || null,
      status: req.query?.status || 'ALL',
    });
    return res.json({ success: true, data: campaigns });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, code: error.code, error: error.message });
  }
});

router.get('/report', async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const report = await googleAdsService.getPerformanceReport(companyId, {
      customerId: req.query?.customerId || null,
      from: req.query?.from,
      to: req.query?.to,
    });
    return res.json({ success: true, data: report });
  } catch (error) {
    return res.status(error.statusCode || 502).json({ success: false, code: error.code, error: error.message });
  }
});

router.post('/campaigns/status', requireAdminOrService, async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await googleAdsService.updateCampaignStatus(companyId, {
      customerId: req.body?.customerId || null,
      campaignId: req.body?.campaignId,
      status: req.body?.status,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, code: error.code, error: error.message });
  }
});

router.post('/campaigns/budget', requireAdminOrService, async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId is required' });
    const data = await googleAdsService.updateCampaignBudget(companyId, {
      customerId: req.body?.customerId || null,
      budgetResourceName: req.body?.budgetResourceName,
      dailyBudget: req.body?.dailyBudget,
      currentDailyBudget: req.body?.currentDailyBudget,
      confirmedByAdmin: Boolean(req.body?.confirmedByAdmin),
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 400).json({ success: false, code: error.code, error: error.message });
  }
});

module.exports = router;
