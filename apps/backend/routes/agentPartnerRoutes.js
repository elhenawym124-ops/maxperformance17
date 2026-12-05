/**
 * @module agentPartnerRoutes
 * @description JWT-authenticated endpoints for the partner portal (/partner).
 * Partners are merchant-company accounts flagged as agent partners in
 * agentPartnerService (SystemSettings registry). Non-partners can only
 * request to join; every other route is gated on an ACTIVE partner record.
 */

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const agentPartnerService = require('../services/agentPartnerService');

router.use(verifyToken.authenticateToken);

const getCompanyId = (req) =>
  req.user?.companyId || req.companyId || req.headers?.['x-company-id'] || '';

const fail = (res, error) =>
  res.status(error.statusCode || 500).json({ success: false, error: error.message });

// ── Membership ───────────────────────────────────────────────────────────────

router.get('/me', async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    const partner = await agentPartnerService.getPartnerByCompany(companyId);
    if (!agentPartnerService.isApprovedAgentPartner(partner)) {
      return res.json({ success: true, partner: partner || null, isPartner: false });
    }
    const earnings = await agentPartnerService.getPartnerEarnings(companyId);
    return res.json({ success: true, partner, isPartner: true, earnings });
  } catch (error) {
    console.error('[AGENT-PARTNER] me error:', error.message);
    return fail(res, error);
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
    return fail(res, error);
  }
});

// ── Submissions (approved partners only) ─────────────────────────────────────

router.use(async (req, res, next) => {
  try {
    const partner = await agentPartnerService.getPartnerByCompany(getCompanyId(req));
    if (!agentPartnerService.isApprovedAgentPartner(partner)) {
      return res.status(403).json({
        success: false,
        error: 'بوابة الشركاء متاحة للشركاء المعتمدين فقط',
        code: 'NOT_A_PARTNER',
      });
    }
    return next();
  } catch (error) {
    return fail(res, error);
  }
});

const ownedSubmission = async (req) => {
  const submission = await agentPartnerService.getSubmission(req.params.id);
  if (!submission || submission.companyId !== String(getCompanyId(req))) {
    const err = new Error('التقديم غير موجود');
    err.statusCode = 404;
    throw err;
  }
  return submission;
};

router.get('/submissions', async (req, res) => {
  try {
    const list = await agentPartnerService.listSubmissions({
      companyId: getCompanyId(req),
      status: req.query?.status || null,
    });
    return res.json({ success: true, submissions: list.map(agentPartnerService.publicSubmission) });
  } catch (error) {
    return fail(res, error);
  }
});

router.get('/submissions/:id', async (req, res) => {
  try {
    return res.json({ success: true, submission: await ownedSubmission(req) });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/submissions/validate', async (req, res) => {
  try {
    const validation = await agentPartnerService.validateContract(req.body?.contract || {});
    return res.json({ success: true, validation });
  } catch (error) {
    return fail(res, error);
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
      submission: result.submission ? agentPartnerService.publicSubmission(result.submission) : null,
    });
  } catch (error) {
    return fail(res, error);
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
      submission: result.submission ? agentPartnerService.publicSubmission(result.submission) : null,
    });
  } catch (error) {
    return fail(res, error);
  }
});

router.post('/submissions/:id/submit', async (req, res) => {
  try {
    const result = await agentPartnerService.submitForReview({
      companyId: getCompanyId(req),
      id: req.params.id,
    });
    return res.json({
      success: true,
      ok: result.ok,
      validation: result.validation || null,
      submission: result.submission || null,
    });
  } catch (error) {
    return fail(res, error);
  }
});

router.delete('/submissions/:id', async (req, res) => {
  try {
    await agentPartnerService.deleteSubmission({ companyId: getCompanyId(req), id: req.params.id });
    return res.json({ success: true });
  } catch (error) {
    return fail(res, error);
  }
});

module.exports = router;
