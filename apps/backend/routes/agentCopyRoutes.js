/**
 * @module agentCopyRoutes
 * @description Copying an agent from the open company to another one the user manages.
 */
const express = require('express');
const verifyToken = require('../utils/verifyToken');
const { previewCopy, copyAgent } = require('../services/agentCopyService');

const router = express.Router();
const MANAGER_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'ADMIN', 'MANAGER', 'SUPER_ADMIN']);

/** The agent's instructions leave one company and the other one may pay for it: a manager in both. */
const managersOnly = (req, res, next) => {
  if (MANAGER_ROLES.has(String(req.user?.role || '').toUpperCase())) return next();
  return res.status(403).json({ success: false, code: 'MANAGERS_ONLY', message: 'نسخ الوكلاء متاح للمالك أو المدير في الشركتين' });
};

/** requireCompanyAccess replaces the open company and the role with those of the company in the path. */
const keepSource = (req, res, next) => {
  req.copyFrom = req.user.companyId;
  next();
};

const access = [verifyToken.authenticateToken, managersOnly, keepSource, verifyToken.requireCompanyAccess, managersOnly];

const answer = (action, status) => async (req, res) => {
  try {
    const result = await action({
      agentId: req.params.id,
      sourceCompanyId: req.copyFrom,
      targetCompanyId: req.params.companyId,
      isSuperAdmin: req.user.role === 'SUPER_ADMIN',
      userId: req.user.id,
      name: req.body?.name,
      monthlyPrice: req.body?.monthlyPrice,
      edits: req.body?.edits,
    });
    return res.status(status).json({ success: true, data: result });
  } catch (error) {
    // The AI service words its own errors for developers, in English.
    const isReadable = /[\u0600-\u06FF]/.test(error.message);
    if (!isReadable) console.error('[AGENT-COPY] failed:', error.message);
    return res.status(error.statusCode || 502).json({
      success: false,
      ...(error.code ? { code: error.code } : {}),
      ...(error.details || {}),
      message: isReadable ? error.message : 'تعذر نسخ الوكيل، حاول مرة أخرى',
    });
  }
};

router.get('/agents/:id/copy/:companyId', ...access, answer(previewCopy, 200));
router.post('/agents/:id/copy/:companyId', ...access, answer(copyAgent, 201));

module.exports = router;
