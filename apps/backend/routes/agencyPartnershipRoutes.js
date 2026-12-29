'use strict';

const express = require('express');
const router = express.Router();
const verifyToken = require('../utils/verifyToken');
const agencyPartnershipService = require('../services/agencyPartnershipService');

/**
 * Client-side (no marketing-agency-pro required) routes for managing
 * incoming & active Agency Partnerships, permissions, audit log, and revocation.
 */
router.use(verifyToken.authenticateToken);

// Inspect an invite token (does not require matching company yet)
router.get('/invite/:token', async (req, res) => {
  try {
    const data = await agencyPartnershipService.getInviteByToken({
      token: req.params.token,
      currentCompanyId: req.user?.companyId || null,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
});

const resolveActor = (req) => {
  const roleUpper = String(req.user?.role || '').toUpperCase();
  if (roleUpper === 'AI_SERVICE') {
    const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
    return { userId: headerAsker, userRole: headerAsker ? null : 'AI_SERVICE' };
  }
  return { userId: req.user?.id || null, userRole: req.user?.role || null };
};

// Approve an invite token on the caller's current company
router.post('/invite/:token/approve', async (req, res) => {
  try {
    const actor = resolveActor(req);
    const data = await agencyPartnershipService.approvePartnership({
      token: req.params.token,
      clientCompanyId: req.user?.companyId,
      approvingUserId: actor.userId,
      approvingUserRole: actor.userRole,
      approvedModules: req.body?.approvedModules || null,
    });
    return res.json({
      success: true,
      message: 'تمت الموافقة وتفعيل الشراكة بنجاح',
      data,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
});

// List incoming requests & active managing agency for the current company
router.get('/incoming', async (req, res) => {
  try {
    const data = await agencyPartnershipService.listClientIncomingPartnerships({
      clientCompanyId: req.user?.companyId,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }
});

// Approve a pending partnership request by partnershipId
router.post('/:partnershipId/approve', async (req, res) => {
  try {
    const actor = resolveActor(req);
    const data = await agencyPartnershipService.approvePartnership({
      partnershipId: req.params.partnershipId,
      agencyCompanyIdHint: req.body?.agencyCompanyId || null,
      clientCompanyId: req.user?.companyId,
      approvingUserId: actor.userId,
      approvingUserRole: actor.userRole,
      approvedModules: req.body?.approvedModules || null,
    });
    return res.json({
      success: true,
      message: 'تمت الموافقة وتفعيل الشراكة بنجاح',
      data,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      code: error.code,
      message: error.message,
    });
  }
});

// Update or reduce per-module permissions anytime (Client OWNER / COMPANY_ADMIN)
router.patch('/:partnershipId/permissions', async (req, res) => {
  try {
    const actor = resolveActor(req);
    const data = await agencyPartnershipService.updatePartnershipPermissions({
      partnershipId: req.params.partnershipId,
      clientCompanyId: req.user?.companyId,
      actorUserId: actor.userId,
      actorRole: actor.userRole,
      approvedModules: req.body?.approvedModules || {},
    });
    return res.json({
      success: true,
      message: 'تم تحديث صلاحيات الشراكة بنجاح',
      data,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }
});

// Revoke partnership anytime (Client OWNER / COMPANY_ADMIN or Agency OWNER / COMPANY_ADMIN)
router.post('/:partnershipId/revoke', async (req, res) => {
  try {
    const actor = resolveActor(req);
    const data = await agencyPartnershipService.revokePartnership({
      partnershipId: req.params.partnershipId,
      agencyCompanyIdHint: req.body?.agencyCompanyId || null,
      actorUserId: actor.userId,
      actorRole: actor.userRole,
      actorCompanyId: req.user?.companyId,
      reason: req.body?.reason || '',
    });
    return res.json({
      success: true,
      message: 'تم سحب الشراكة وإيقاف صلاحيات الوكالة بنجاح',
      data,
    });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }
});

// Audit log: who from the agency opened/edited what & when
router.get('/:partnershipId/audit', async (req, res) => {
  try {
    const data = await agencyPartnershipService.getPartnershipAuditLog({
      partnershipId: req.params.partnershipId,
      requesterCompanyId: req.user?.companyId,
      limit: req.query?.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(error.statusCode || 400).json({
      success: false,
      message: error.message,
    });
  }
});

module.exports = router;
