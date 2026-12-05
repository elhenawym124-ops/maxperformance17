'use strict';

const { themeReleaseService } = require('../services/themeMarketplace/themeReleaseService');
const { themeReviewsService } = require('../services/themeMarketplace/themeReviewsService');
const { themeDeveloperService } = require('../services/themeMarketplace/themeDeveloperService');
const { storefrontThemeCatalogService } = require('../services/storefrontThemeCatalogService');

const normalizeId = (req) => String(req.params?.releaseId || req.params?.id || '').trim();

const createRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.createDraft(req.body || {});
    return res.status(201).json({ success: true, data: release });
  } catch (error) {
    if (error.code === 'THEME_VALIDATION_FAILED') {
      return res.status(422).json({
        success: false,
        message: 'فشل التحقق من القالب',
        gateReport: error.gateReport,
      });
    }
    const status = ['THEME_JSON_REQUIRED', 'THEME_SLUG_VERSION_REQUIRED'].includes(error.code) ? 400 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to create release' });
  }
};

const publishRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.publish(normalizeId(req), {
      reviewedBy: req.user?.id || req.user?.sub || null,
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND' ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to publish release' });
  }
};

const listReleases = async (req, res) => {
  try {
    const releases = await themeReleaseService.list({
      slug: req.query?.slug || undefined,
      status: req.query?.status || undefined,
      limit: req.query?.limit,
    });
    return res.json({ success: true, data: releases });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to list releases', error: error.message });
  }
};

const getRuntimeTheme = async (req, res) => {
  try {
    const payload = await themeReleaseService.getRuntimePayload(normalizeId(req));
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Theme release not found or not published' });
    }
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    return res.json({ success: true, data: payload });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme', error: error.message });
  }
};

const getPublicThemeReviews = async (req, res) => {
  try {
    const slug = String(req.params?.slug || '').trim();
    const reviews = await themeReviewsService.listPublishedReviews(slug);
    return res.json({ success: true, data: reviews });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme reviews', error: error.message });
  }
};

const createThemeReview = async (req, res) => {
  try {
    const result = await themeReviewsService.upsertReview({
      slug: String(req.params?.themeId || '').trim(),
      companyId: req.user?.effectiveCompanyId || req.user?.companyId || '',
      userId: req.user?.id || req.user?.sub || '',
      rating: req.body?.rating,
      title: req.body?.title,
      body: req.body?.body,
    });
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    const status = error.code === 'REVIEW_RATING_INVALID'
      ? 400
      : error.code === 'THEME_NOT_FOUND'
        ? 404
        : error.code === 'THEME_NOT_OWNED'
          ? 403
          : error.code === 'COMPANY_REQUIRED'
            ? 400
            : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to save theme review' });
  }
};

const getPublicThemeReleases = async (req, res) => {
  try {
    const slug = String(req.params?.slug || '').trim();
    const releases = await themeReleaseService.listPublishedVersions(slug);
    return res.json({ success: true, data: releases });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme releases', error: error.message });
  }
};

const getPublicCatalog = async (req, res) => {
  try {
    const items = await storefrontThemeCatalogService.getCompanyCatalog({
      companyId: '',
      currentThemeId: '',
      includeUnavailable: false,
    });
    return res.json({ success: true, data: items });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme catalog', error: error.message });
  }
};

const resolveReviewerId = (req) => req.user?.id || req.user?.sub || null;

const approveRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.approve(normalizeId(req), { reviewedBy: resolveReviewerId(req) });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND' ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to approve release' });
  }
};

const rejectRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.reject(normalizeId(req), {
      reviewedBy: resolveReviewerId(req),
      notes: req.body?.notes || '',
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND' ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to reject release' });
  }
};

const requestChanges = async (req, res) => {
  try {
    const release = await themeReleaseService.requestChanges(normalizeId(req), {
      reviewedBy: resolveReviewerId(req),
      notes: req.body?.notes || '',
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND' ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to request changes' });
  }
};

const getDeveloperProfile = async (req, res) => {
  try {
    const profile = await themeDeveloperService.getProfile(resolveReviewerId(req));
    return res.json({ success: true, data: profile });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load developer profile', error: error.message });
  }
};

const saveDeveloperProfile = async (req, res) => {
  try {
    const profile = await themeDeveloperService.saveProfile(resolveReviewerId(req), req.body || {});
    return res.json({ success: true, data: profile });
  } catch (error) {
    const status = ['DEVELOPER_REQUIRED', 'DEVELOPER_NAME_REQUIRED'].includes(error.code)
      ? 400
      : error.code === 'DEVELOPER_SLUG_TAKEN'
        ? 409
        : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to save developer profile' });
  }
};

// Developer endpoints (company/merchant auth; developerId = the authenticated user id).
const listDeveloperReleases = async (req, res) => {
  try {
    const developerId = resolveReviewerId(req);
    const releases = await themeReleaseService.list({ developerId });
    return res.json({ success: true, data: releases });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to list releases', error: error.message });
  }
};

const createDeveloperRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.createDraft({
      ...(req.body || {}),
      developerId: resolveReviewerId(req),
    });
    return res.status(201).json({ success: true, data: release });
  } catch (error) {
    if (error.code === 'THEME_VALIDATION_FAILED') {
      return res.status(422).json({ success: false, message: 'فشل التحقق من القالب', gateReport: error.gateReport });
    }
    const status = ['THEME_JSON_REQUIRED', 'THEME_SLUG_VERSION_REQUIRED'].includes(error.code) ? 400 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to create release' });
  }
};

const submitForReview = async (req, res) => {
  try {
    const releaseId = normalizeId(req);
    const existing = await themeReleaseService.getById(releaseId);
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Theme release not found' });
    }
    // Ownership guard: a developer may only submit their own release.
    const userId = resolveReviewerId(req);
    if (existing.developerId && existing.developerId !== userId) {
      return res.status(403).json({ success: false, message: 'You can only submit your own theme release' });
    }
    const release = await themeReleaseService.submitForReview(releaseId);
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND' ? 404 : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to submit release' });
  }
};

module.exports = {
  createRelease,
  publishRelease,
  listReleases,
  getRuntimeTheme,
  getPublicThemeReleases,
  getPublicThemeReviews,
  createThemeReview,
  getPublicCatalog,
  approveRelease,
  rejectRelease,
  requestChanges,
  getDeveloperProfile,
  saveDeveloperProfile,
  listDeveloperReleases,
  createDeveloperRelease,
  submitForReview,
};
