'use strict';

const tenantContext = require('../services/tenantContext');
const storefrontDesignService = require('../services/storefrontDesignService');

const runWithoutTenantContext = (operation) => tenantContext.run(null, operation);

const resolveCompanyId = (req) =>
  req.user?.effectiveCompanyId || req.user?.companyId || null;

const requireCompanyId = (req, res) => {
  const companyId = resolveCompanyId(req);
  if (!companyId) {
    res.status(400).json({
      success: false,
      code: 'COMPANY_REQUIRED',
      message: 'يجب تحديد الشركة الحالية أولًا.',
    });
    return null;
  }
  return companyId;
};

const sendError = (res, error, contextLabel) => {
  const isKnown = Number.isFinite(Number(error?.status));
  if (!isKnown) {
    console.error(`❌ [STORE-DESIGN] ${contextLabel}:`, error);
  }
  const status = isKnown ? Number(error.status) : 500;
  const code = isKnown && error?.code ? error.code : 'INTERNAL_ERROR';
  const payload = {
    success: false,
    code,
    message: isKnown ? error.message : 'تعذر إتمام العملية حاليًا. حاول مرة أخرى.',
  };
  if (Array.isArray(error?.errors)) payload.errors = error.errors;
  for (const key of ['themeId', 'updatedAt', 'price', 'currency']) {
    if (isKnown && error?.[key] !== undefined) payload[key] = error[key];
  }
  return res.status(status).json(payload);
};

const getDesign = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.getDesignState({
        companyId,
        view: req.query?.view || '',
        page: req.query?.page || '',
      })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'getDesign');
  }
};

const searchThemes = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.searchThemes({
        companyId,
        query: req.query?.query || '',
        free: req.query?.free === 'true' || req.query?.free === '1' || req.query?.free === true,
        limit: req.query?.limit,
      })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'searchThemes');
  }
};

const listSections = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.listSections({
        page: req.query?.page || '',
        type: req.query?.type || '',
      })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'listSections');
  }
};

const updateDraft = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.updateDraft({
        companyId,
        body: req.body && typeof req.body === 'object' ? req.body : {},
      })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'updateDraft');
  }
};

const deleteDraft = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.deleteDraft({ companyId })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'deleteDraft');
  }
};

const publishDraft = async (req, res) => {
  try {
    const companyId = requireCompanyId(req, res);
    if (!companyId) return;
    const data = await runWithoutTenantContext(() =>
      storefrontDesignService.publishDraft({
        companyId,
        userId: req.user?.id || req.user?.sub || null,
        draftUpdatedAt: req.body?.draftUpdatedAt || '',
      })
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error, 'publishDraft');
  }
};

module.exports = {
  getDesign,
  searchThemes,
  listSections,
  updateDraft,
  deleteDraft,
  publishDraft,
};
