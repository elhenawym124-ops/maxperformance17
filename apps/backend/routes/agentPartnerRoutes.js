/**
 * @module agentPartnerRoutes
 * @description JWT-authenticated endpoints for the partner portal (/partner).
 * Partners are merchant-company accounts flagged as agent partners in
 * agentPartnerService (SystemSettings registry). Non-partners can only
 * request to join.
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const agentPartnerService = require('../services/agentPartnerService');

router.use(verifyToken.authenticateToken);

const getCompanyId = (req) =>
  req.user?.companyId || req.companyId || req.headers?.['x-company-id'];

// ── Membership ───────────────────────────────────────────────────────────────

router.get('/me', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const partner = await agentPartnerService.getPartnerByCompany(companyId);
    if (!partner || partner.status !== 'ACTIVE') {
      return res.json({ success: true, partner: partner || null, isPartner: false });
    }
    const earnings = await agentPartnerService.getPartnerEarnings(companyId);
    return res.json({ success: true, partner, isPartner: true, earnings });
  } catch (error) {
    console.error('[AGENT-PARTNER] me error:', error.message);
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.post('/join', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(400).json({ success: false, error: 'companyId مطلوب' });
    const partner = await agentPartnerService.requestJoin({
      companyId,
      userId: req.user?.id || req.user?.userId || null,
      contactName: req.body?.contactName,
      contactEmail: req.body?.contactEmail || req.user?.email,
      companyName: req.body?.companyName,
      portfolio: req.body?.portfolio,
    });
    return res.json({ success: true, partner });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

// ── Submissions (partners only) ──────────────────────────────────────────────

router.use(async (req, res, next) => {
  try {
    const companyId = getCompanyId(req);
    const partner = await agentPartnerService.getPartnerByCompany(companyId);
    if (!partner || partner.status !== 'ACTIVE') {
      return res.status(403).json({ success: false, error: 'بوابة الشركاء متاحة للشركاء المعتمدين فقط', code: 'NOT_A_PARTNER' });
    }
    req.partner = partner;
    return next();
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
});

router.get('/submissions', async (req, res) => {
  try {
    const { status } = req.query;
    const list = await agentPartnerService.listSubmissions({
      companyId: getCompanyId(req),
      status: status || null,
    });
    return res.json({ success: true, submissions: list.map(agentPartnerService.publicSubmission) });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.get('/submissions/:id', async (req, res) => {
  try {
    const submission = await agentPartnerService.getSubmission(req.params.id);
    if (!submission || submission.companyId !== String(getCompanyId(req))) {
      return res.status(404).json({ success: false, error: 'التقديم غير موجود' });
    }
    return res.json({ success: true, submission });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.post('/submissions/validate', async (req, res) => {
  try {
    const validation = await agentPartnerService.validateContract(req.body?.contract || {});
    return res.json({ success: true, validation });
  } catch (error) {
    return res.status(error.statusCode || 503).json({ success: false, error: error.message });
  }
});

router.post('/submissions', async (req, res) => {
  try {
    const result = await agentPartnerService.createSubmission({
      companyId: getCompanyId(req),
      contract: req.body?.contract,
    });
    return res.json({
      success: true,
      ok: result.ok,
      validation: result.validation,
      submission: result.submission
        ? agentPartnerService.publicSubmission(result.submission)
        : null,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.put('/submissions/:id', async (req, res) => {
  try {
    const result = await agentPartnerService.updateSubmission({
      companyId: getCompanyId(req),
      id: req.params.id,
      contract: req.body?.contract,
    });
    return res.json({
      success: true,
      ok: result.ok,
      validation: result.validation,
      submission: result.submission
        ? agentPartnerService.publicSubmission(result.submission)
        : null,
    });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

router.post('/submissions/:id/submit', async (req, res) => {
  try {
    const result = await agentPartnerService.submitForReview({
      companyId: getCompanyId(req),
      id: req.params.id,
    });
    return res.json({ success: true, ok: result.ok, validation: result.validation, submission: result.submission });
  } catch (error) {
    return res.status(error.statusCode || 500).json({ success: false, error: error.message });
  }
});

module.exports = router;
