// Controller for /api/v1/marketplace-hub/listings
const listingService = require('../services/marketplaceListingService');
const templateService = require('../services/marketplaceListingTemplateService');
const isolationService = require('../services/marketplaceListingIsolation');
const opsService = require('../services/marketplaceHubOpsService');

function getCompanyId(req) {
  return req.user?.effectiveCompanyId || req.user?.companyId || null;
}

function requireCompanyId(req) {
  const companyId = getCompanyId(req);
  if (!companyId) {
    const err = new Error('تعذر تحديد الشركة الحالية');
    err.code = 'INVALID_INPUT';
    err.statusCode = 401;
    throw err;
  }
  return companyId;
}

function handleError(res, error, context = '') {
  const rawStatus = Number(error?.statusCode);
  if (!error?.code) {
    if (rawStatus >= 400 && rawStatus < 500) {
      console.error(`[marketplace-listings] ${context} client-error ${rawStatus} ${error?.message || ''}`);
      return res.status(rawStatus).json({
        success: false,
        code: 'INVALID_INPUT',
        message: error?.message || 'بيانات غير صالحة',
      });
    }
    console.error(`[marketplace-listings] ${context} INTERNAL_ERROR ${error?.message || 'unknown error'}`);
    return res.status(500).json({
      success: false,
      code: 'INTERNAL_ERROR',
      message: 'حدث خطأ غير متوقع أثناء تنفيذ الطلب',
    });
  }
  const statusCode = rawStatus >= 400 && rawStatus < 600 ? rawStatus : 400;
  if (statusCode >= 500) {
    console.error(`[marketplace-listings] ${context} ${error.code} ${error.message || ''}`);
  }
  const payload = {
    success: false,
    code: error.code,
    message: error.message || 'تعذر تنفيذ الطلب',
  };
  if (Array.isArray(error.errors) && error.errors.length) payload.errors = error.errors;
  if (Array.isArray(error.skipped) && error.skipped.length) payload.skipped = error.skipped;
  return res.status(statusCode).json(payload);
}

exports.listProducts = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await listingService.listProducts(companyId, {
      platform: req.query?.platform,
      country: req.query?.country,
      search: req.query?.search,
      limit: req.query?.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'products');
  }
};

exports.listCategories = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await listingService.searchCategories(companyId, {
      platform: req.query?.platform,
      country: req.query?.country,
      query: req.query?.query,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'categories');
  }
};

exports.categoryFields = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await listingService.getCategoryFields(companyId, {
      platform: req.query?.platform,
      country: req.query?.country,
      category: req.query?.category,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'category-fields');
  }
};

exports.listListings = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const platform = req.query?.platform ? String(req.query.platform).toLowerCase() : undefined;
    const country = req.query?.country ? String(req.query.country).toUpperCase() : undefined;
    const status = req.query?.status ? String(req.query.status).toUpperCase() : undefined;
    const [listings, connections] = await Promise.all([
      listingService.listListings(companyId, { platform, country, status }),
      opsService.listChannelAccountSummaries(companyId, { platform, country }).catch(() => []),
    ]);
    return res.json({ success: true, data: { listings, connections } });
  } catch (error) {
    return handleError(res, error, 'list');
  }
};

exports.getListing = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.getListing(companyId, req.params?.id);
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'get');
  }
};

exports.saveDraft = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.saveDraft(companyId, req.body || {});
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'save-draft');
  }
};

exports.validateListing = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.validateListingById(companyId, req.params?.id);
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'validate');
  }
};

exports.publishListing = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.publishListing(companyId, req.params?.id, {
      draftUpdatedAt: req.body?.draftUpdatedAt,
      price: req.body?.price,
      holdStock: req.body?.holdStock === true,
    });
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'publish');
  }
};

exports.updateOffer = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.updateOffer(companyId, req.params?.id, {
      draftUpdatedAt: req.body?.draftUpdatedAt,
      price: req.body?.price,
      stock: req.body?.stock,
      allowUnreviewed: req.body?.allowUnreviewed === true,
    });
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'offer');
  }
};

exports.refreshListing = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await listingService.refreshListing(companyId, req.params?.id);
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'refresh');
  }
};

exports.importTemplate = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await templateService.importTemplate(companyId, {
      fileName: req.body?.fileName,
      contentBase64: req.body?.contentBase64,
      country: req.body?.country,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'import-template');
  }
};

exports.listTemplates = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await templateService.listTemplates(companyId, { country: req.query?.country });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'templates');
  }
};

exports.getTemplateFields = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await templateService.getTemplateFields(companyId, req.params?.id);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'template-fields');
  }
};

exports.exportTemplate = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await templateService.exportListings(companyId, req.params?.id, {
      listingIds: req.body?.listingIds,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'export-template');
  }
};

exports.deleteListing = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await listingService.deleteListing(companyId, req.params?.id);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'delete');
  }
};

exports.isolateImage = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await isolationService.isolateListingImage(companyId, req.params?.id, {
      imageNumber: req.body?.imageNumber,
    });
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'image-isolation');
  }
};

exports.decideImage = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const listing = await isolationService.decideIsolatedImage(companyId, req.params?.id, {
      use: req.body?.use,
      url: req.body?.url,
      urls: req.body?.urls,
    });
    return res.json({ success: true, data: listing });
  } catch (error) {
    return handleError(res, error, 'image-isolation-decision');
  }
};
