'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { themeReleaseService } = require('../services/themeMarketplace/themeReleaseService');
const { themeReviewsService } = require('../services/themeMarketplace/themeReviewsService');
const { themeDeveloperService } = require('../services/themeMarketplace/themeDeveloperService');
const {
  getDeveloperSpec,
  SUPPORTED_IMAGE_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
} = require('../services/themeMarketplace/themeValidator');
const { storefrontThemeCatalogService } = require('../services/storefrontThemeCatalogService');
const { processStorefrontImage } = require('../services/storefrontImageService');

const setRefreshCookie = (res, refreshToken) => {
  if (typeof res.cookie === 'function' && refreshToken) {
    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }
};

const registerDeveloperAccount = async (req, res) => {
  try {
    const result = await themeDeveloperService.registerAccount(req.body || {});
    setRefreshCookie(res, result.refreshToken);
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    const statusMap = {
      DEVELOPER_FULLNAME_REQUIRED: 400,
      DEVELOPER_EMAIL_INVALID: 400,
      DEVELOPER_PASSWORD_TOO_SHORT: 400,
      DEVELOPER_NAME_REQUIRED: 400,
      DEVELOPER_EMAIL_TAKEN: 409,
      DEVELOPER_SLUG_TAKEN: 409,
    };
    const status = statusMap[error.code] || 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'DEVELOPER_REGISTER_FAILED',
      message: error.message || 'تعذر إنشاء حساب المطور',
    });
  }
};

const loginDeveloperAccount = async (req, res) => {
  try {
    const result = await themeDeveloperService.loginAccount(req.body || {});
    setRefreshCookie(res, result.refreshToken);
    return res.json({ success: true, data: result });
  } catch (error) {
    const statusMap = {
      DEVELOPER_CREDENTIALS_REQUIRED: 400,
      DEVELOPER_INVALID_CREDENTIALS: 401,
      DEVELOPER_ACCOUNT_INACTIVE: 403,
      DEVELOPER_COMPANY_REQUIRED: 403,
      DEVELOPER_COMPANY_INACTIVE: 403,
      DEVELOPER_TWO_FACTOR_REQUIRED: 403,
      DEVELOPER_TWO_FACTOR_INVALID: 403,
      DEVELOPER_TWO_FACTOR_LOCKED: 429,
    };
    const status = statusMap[error.code] || 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'DEVELOPER_LOGIN_FAILED',
      message: error.message || 'تعذر تسجيل الدخول',
    });
  }
};

const getPublicDeveloperSpec = (_req, res) => {
  return res.json({ success: true, data: getDeveloperSpec() });
};

const normalizeId = (req) => String(req.params?.releaseId || req.params?.id || '').trim();

const createRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.createDraft({
      ...(req.body || {}),
      createdBy: resolveReviewerId(req),
    });
    return res.status(201).json({ success: true, data: release });
  } catch (error) {
    if (error.code === 'THEME_VALIDATION_FAILED') {
      return res.status(422).json({
        success: false,
        message: 'فشل التحقق من القالب',
        gateReport: error.gateReport,
      });
    }
    const status = [
      'THEME_JSON_REQUIRED',
      'THEME_SLUG_VERSION_REQUIRED',
      'THEME_PRICING_INVALID',
    ].includes(error.code)
      ? 400
      : ['THEME_SLUG_RESERVED', 'THEME_RELEASE_OWNERSHIP'].includes(error.code)
        ? 403
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to create release' });
  }
};

const publishRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.publish(normalizeId(req), {
      reviewedBy: req.user?.id || req.user?.sub || null,
      pricingOverride: req.body?.pricingOverride || null,
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_PRICING_INVALID'
      ? 400
      : error.code === 'THEME_RELEASE_NOT_FOUND'
        ? 404
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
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
    const payload = await themeReleaseService.getRuntimePayload(normalizeId(req), {
      previewToken: typeof req.query?.previewToken === 'string' ? req.query.previewToken : '',
    });
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Theme release not found or not published' });
    }
    res.set(
      'Cache-Control',
      payload.status === 'PUBLISHED'
        ? 'public, max-age=31536000, immutable'
        : 'private, no-store',
    );
    return res.json({ success: true, data: payload });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme', error: error.message });
  }
};

const adminPreviewRelease = async (req, res) => {
  try {
    const payload = await themeReleaseService.getPreviewPayload(normalizeId(req), {
      userId: resolveReviewerId(req),
      isSuperAdmin: true,
    });
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Theme release not found' });
    }
    return res.json({ success: true, data: payload });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme preview', error: error.message });
  }
};

const developerPreviewRelease = async (req, res) => {
  try {
    const payload = await themeReleaseService.getPreviewPayload(normalizeId(req), {
      userId: resolveReviewerId(req),
    });
    if (!payload) {
      return res.status(404).json({ success: false, message: 'Theme release not found or not owned' });
    }
    return res.json({ success: true, data: payload });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to load theme preview', error: error.message });
  }
};

const createPreviewTokenResponse = async (req, res, { isSuperAdmin = false } = {}) => {
  try {
    const result = await themeReleaseService.issuePreviewToken(normalizeId(req), {
      userId: resolveReviewerId(req),
      isSuperAdmin,
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_PREVIEW_FORBIDDEN'
        ? 403
        : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to create preview token' });
  }
};

const createAdminPreviewToken = async (req, res) =>
  createPreviewTokenResponse(req, res, { isSuperAdmin: true });

const createDeveloperPreviewToken = async (req, res) =>
  createPreviewTokenResponse(req, res, { isSuperAdmin: false });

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
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_LOCKED'
        ? 409
        : 500;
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
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_LOCKED'
        ? 409
        : 500;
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
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_LOCKED'
        ? 409
        : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to request changes' });
  }
};

const listThemeDevelopers = async (req, res) => {
  try {
    const developers = await themeDeveloperService.list({
      status: typeof req.query?.status === 'string' ? req.query.status : '',
    });
    return res.json({ success: true, data: developers });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Failed to list developers', error: error.message });
  }
};

const updateThemeDeveloperStatus = async (req, res, status) => {
  try {
    const profile = await themeDeveloperService.updateStatus(
      String(req.params?.userId || '').trim(),
      status,
    );
    return res.json({ success: true, data: profile });
  } catch (error) {
    const code = error.code === 'DEVELOPER_STATUS_INVALID'
      ? 400
      : error.code === 'DEVELOPER_NOT_FOUND'
        ? 404
        : 500;
    return res.status(code).json({ success: false, message: error.message || 'Failed to update developer' });
  }
};

const approveThemeDeveloper = async (req, res) =>
  updateThemeDeveloperStatus(req, res, 'ACTIVE');

const rejectThemeDeveloper = async (req, res) =>
  updateThemeDeveloperStatus(req, res, 'SUSPENDED');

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
    const profile = await themeDeveloperService.saveProfile(
      resolveReviewerId(req),
      req.body || {},
      {
        autoActivate: ['OWNER', 'SUPER_ADMIN'].includes(
          String(req.user?.role || '').toUpperCase(),
        ),
      },
    );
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
    const developerId = resolveReviewerId(req);
    const profile = await themeDeveloperService.getProfile(developerId);
    if (!profile) {
      return res.status(403).json({
        success: false,
        message: 'Create your developer profile before uploading a theme',
      });
    }
    if (profile.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'Your developer account is pending Super Admin approval',
      });
    }
    const release = await themeReleaseService.createDraft({
      ...(req.body || {}),
      developerId,
    });
    return res.status(201).json({ success: true, data: release });
  } catch (error) {
    if (error.code === 'THEME_VALIDATION_FAILED') {
      return res.status(422).json({ success: false, message: 'فشل التحقق من القالب', gateReport: error.gateReport });
    }
    const status = [
      'THEME_JSON_REQUIRED',
      'THEME_SLUG_VERSION_REQUIRED',
      'THEME_PRICING_INVALID',
    ].includes(error.code)
      ? 400
      : ['THEME_SLUG_RESERVED', 'THEME_RELEASE_OWNERSHIP'].includes(error.code)
        ? 403
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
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
    const profile = await themeDeveloperService.getProfile(userId);
    if (!profile || profile.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'Your developer account must be approved before submitting themes',
      });
    }
    const release = await themeReleaseService.submitForReview(releaseId);
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_LOCKED'
        ? 409
        : 500;
    return res.status(status).json({ success: false, message: error.message || 'Failed to submit release' });
  }
};

const uploadDeveloperAsset = async (req, res) => {
  try {
    const developerId = resolveReviewerId(req);
    const profile = await themeDeveloperService.getProfile(developerId);
    if (!profile) {
      return res.status(403).json({
        success: false,
        message: 'أنشئ ملف المطور قبل رفع ملفات القالب',
      });
    }
    if (profile.status !== 'ACTIVE') {
      return res.status(403).json({
        success: false,
        message: 'حساب المطور قيد المراجعة — يلزم التفعيل أولاً قبل رفع الصور والأصول',
      });
    }

    const file = (req.files && req.files[0]) || req.file;
    if (!file || !Buffer.isBuffer(file.buffer)) {
      return res.status(400).json({
        success: false,
        message: 'اختر صورة صالحة للرفع',
      });
    }
    if (!SUPPORTED_IMAGE_MIME_TYPES.includes(String(file.mimetype || '').toLowerCase())) {
      return res.status(400).json({
        success: false,
        message: 'الصيغ المدعومة فقط هي PNG و JPG و WebP',
      });
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
      return res.status(400).json({
        success: false,
        message: 'حجم الصورة يتجاوز الحد الأقصى (10 ميجابايت)',
      });
    }

    const safePrefix = String(developerId || 'dev').replace(/[^a-z0-9_-]/gi, '').slice(-8) || 'dev';
    const uniqueName = `theme-${safePrefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    const result = await processStorefrontImage(file.buffer, {
      outputDir: path.resolve(__dirname, '../uploads/theme-marketplace'),
      baseUrl: '/uploads/theme-marketplace',
      filename: uniqueName,
    });

    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || 'تعذر معالجة ورفع الصورة',
    });
  }
};

const getDeveloperAnalytics = async (req, res) => {
  try {
    const analytics = await themeDeveloperService.getDeveloperAnalytics(resolveReviewerId(req));
    return res.json({ success: true, data: analytics });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل تحليلات المطور',
      error: error.message,
    });
  }
};

const getDeveloperPayouts = async (req, res) => {
  try {
    const analytics = await themeDeveloperService.getDeveloperAnalytics(resolveReviewerId(req));
    return res.json({
      success: true,
      data: {
        summary: analytics.summary,
        ledger: analytics.recentLedger,
        payoutSettings: analytics.payoutSettings,
        payoutRequests: analytics.payoutRequests || [],
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل بيانات الأرباح والتسويات',
      error: error.message,
    });
  }
};

const saveDeveloperPayoutSettings = async (req, res) => {
  try {
    const saved = await themeDeveloperService.savePayoutSettings(
      resolveReviewerId(req),
      req.body || {},
    );
    return res.json({ success: true, data: saved });
  } catch (error) {
    const status = [
      'DEVELOPER_REQUIRED',
      'PAYOUT_METHOD_INVALID',
      'PAYOUT_HOLDER_REQUIRED',
      'PAYOUT_ACCOUNT_REQUIRED',
    ].includes(error.code)
      ? 400
      : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'تعذر حفظ بيانات استلام الأرباح',
    });
  }
};

const deleteDeveloperDraft = async (req, res) => {
  try {
    const result = await themeReleaseService.deleteDraft(normalizeId(req), {
      developerId: resolveReviewerId(req),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_OWNERSHIP'
        ? 403
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'تعذر حذف المسودة',
    });
  }
};

const withdrawDeveloperRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.withdrawFromReview(normalizeId(req), {
      developerId: resolveReviewerId(req),
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_OWNERSHIP'
        ? 403
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'تعذر سحب القالب من المراجعة',
    });
  }
};

const yankDeveloperRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.yankRelease(normalizeId(req), {
      developerId: resolveReviewerId(req),
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_OWNERSHIP'
        ? 403
        : error.code === 'THEME_RELEASE_LOCKED'
          ? 409
          : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'تعذر إيقاف نشر القالب',
    });
  }
};

const adminYankRelease = async (req, res) => {
  try {
    const release = await themeReleaseService.yankRelease(normalizeId(req), {
      isSuperAdmin: true,
    });
    return res.json({ success: true, data: release });
  } catch (error) {
    const status = error.code === 'THEME_RELEASE_NOT_FOUND'
      ? 404
      : error.code === 'THEME_RELEASE_LOCKED'
        ? 409
        : 500;
    return res.status(status).json({
      success: false,
      message: error.message || 'Failed to unpublish theme release',
    });
  }
};

const createDeveloperPayoutRequest = async (req, res) => {
  try {
    const requestRecord = await themeDeveloperService.requestPayout(
      resolveReviewerId(req),
      req.body || {},
    );
    return res.status(201).json({ success: true, data: requestRecord });
  } catch (error) {
    const status = [
      'DEVELOPER_REQUIRED',
      'PAYOUT_SETTINGS_REQUIRED',
      'PAYOUT_BELOW_MINIMUM',
      'PAYOUT_INSUFFICIENT_BALANCE',
    ].includes(error.code)
      ? 400
      : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'PAYOUT_REQUEST_FAILED',
      message: error.message || 'تعذر إرسال طلب سحب الأرباح',
    });
  }
};

const adminListPayoutRequests = async (req, res) => {
  try {
    const items = await themeDeveloperService.listAllPayoutRequestsForAdmin({
      status: typeof req.query?.status === 'string' ? req.query.status : '',
    });
    return res.json({ success: true, data: items });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load developer payout requests',
      error: error.message,
    });
  }
};

const adminUpdatePayoutRequest = async (req, res) => {
  try {
    const updated = await themeDeveloperService.updatePayoutRequestStatusForAdmin({
      developerUserId: req.params?.userId,
      requestId: req.params?.requestId,
      status: req.body?.status,
      transferReference: req.body?.transferReference || '',
      adminNotes: req.body?.adminNotes || '',
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    const status = error.code === 'PAYOUT_UPDATE_INVALID'
      ? 400
      : ['DEVELOPER_NOT_FOUND', 'PAYOUT_REQUEST_NOT_FOUND'].includes(error.code)
        ? 404
        : error.code === 'PAYOUT_REQUEST_LOCKED'
          ? 409
          : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'PAYOUT_UPDATE_FAILED',
      message: error.message || 'تعذر تحديث حالة طلب السحب',
    });
  }
};

const listDeveloperReviews = async (req, res) => {
  try {
    const reviews = await themeReviewsService.listDeveloperReviews(resolveReviewerId(req));
    return res.json({ success: true, data: reviews });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل تقييمات التجار',
      error: error.message,
    });
  }
};

const replyToThemeReview = async (req, res) => {
  try {
    const developerId = resolveReviewerId(req);
    const profile = await themeDeveloperService.getProfile(developerId);
    const developerName =
      profile?.displayName ||
      [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ').trim() ||
      'مطوّر القالب';
    const updated = await themeReviewsService.replyToReview({
      slug: req.params?.slug,
      reviewId: req.params?.reviewId,
      developerId,
      developerName,
      replyBody: req.body?.reply || req.body?.body || '',
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    const status = ['REVIEW_ID_REQUIRED', 'REVIEW_REPLY_EMPTY'].includes(error.code)
      ? 400
      : error.code === 'REVIEW_REPLY_FORBIDDEN'
        ? 403
        : ['THEME_NOT_FOUND', 'REVIEW_NOT_FOUND'].includes(error.code)
          ? 404
          : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'REVIEW_REPLY_FAILED',
      message: error.message || 'تعذر إرسال الرد على التقييم',
    });
  }
};

const getPublicDeveloperProfile = async (req, res) => {
  try {
    const portfolio = await themeDeveloperService.getPublicDeveloperPortfolio(req.params?.slug);
    if (!portfolio) {
      return res.status(404).json({
        success: false,
        message: 'ملف المطور غير موجود أو غير نشط',
      });
    }
    return res.json({ success: true, data: portfolio });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل ملف المطور',
      error: error.message,
    });
  }
};

const createPublicThemeSupportTicket = async (req, res) => {
  try {
    const ticket = await themeDeveloperService.createSupportTicket({
      slug: req.params?.slug,
      requesterName: req.body?.requesterName || req.body?.name,
      requesterEmail: req.body?.requesterEmail || req.body?.email,
      storeName: req.body?.storeName,
      subject: req.body?.subject,
      message: req.body?.message,
    });
    return res.status(201).json({ success: true, data: ticket });
  } catch (error) {
    const status = [
      'THEME_SLUG_REQUIRED',
      'SUPPORT_REQUESTER_INVALID',
      'SUPPORT_MESSAGE_TOO_SHORT',
      'THEME_SUPPORT_NO_DEVELOPER',
    ].includes(error.code)
      ? 400
      : error.code === 'DEVELOPER_NOT_FOUND'
        ? 404
        : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'SUPPORT_TICKET_FAILED',
      message: error.message || 'تعذر إرسال تذكرة الدعم للمطور',
    });
  }
};

const listDeveloperSupportTickets = async (req, res) => {
  try {
    const tickets = await themeDeveloperService.listSupportTickets(resolveReviewerId(req));
    return res.json({ success: true, data: tickets });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل تذاكر الدعم',
      error: error.message,
    });
  }
};

const replyDeveloperSupportTicket = async (req, res) => {
  try {
    const developerUserId = resolveReviewerId(req);
    const profile = await themeDeveloperService.getProfile(developerUserId);
    const developerName =
      profile?.displayName ||
      [req.user?.firstName, req.user?.lastName].filter(Boolean).join(' ').trim() ||
      'مطوّر القالب';
    const updated = await themeDeveloperService.replyToSupportTicket({
      developerUserId,
      ticketId: req.params?.ticketId,
      replyBody: req.body?.reply || req.body?.replyBody || req.body?.body || '',
      status: req.body?.status || 'REPLIED',
      developerName,
    });
    return res.json({ success: true, data: updated });
  } catch (error) {
    const status = ['SUPPORT_TICKET_INVALID', 'SUPPORT_REPLY_REQUIRED'].includes(error.code)
      ? 400
      : ['DEVELOPER_NOT_FOUND', 'SUPPORT_TICKET_NOT_FOUND'].includes(error.code)
        ? 404
        : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'SUPPORT_REPLY_FAILED',
      message: error.message || 'تعذر إرسال الرد على تذكرة الدعم',
    });
  }
};

const downloadCliScript = async (_req, res) => {
  try {
    const scriptPath = path.resolve(__dirname, '../scripts/maxp-theme-cli.js');
    const source = await fs.promises.readFile(scriptPath, 'utf8');
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="maxp-theme-cli.js"');
    return res.send(source);
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to load CLI script',
      error: error.message,
    });
  }
};

const listCliTokens = async (req, res) => {
  try {
    const tokens = await themeDeveloperService.listCliTokens(resolveReviewerId(req));
    return res.json({ success: true, data: tokens });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'تعذر تحميل توكنات سطر الأوامر',
      error: error.message,
    });
  }
};

const createCliToken = async (req, res) => {
  try {
    const created = await themeDeveloperService.createCliToken(resolveReviewerId(req), req.body || {});
    return res.status(201).json({ success: true, data: created });
  } catch (error) {
    const status = [
      'DEVELOPER_REQUIRED',
      'CLI_TOKEN_EXPIRY_INVALID',
      'CLI_TOKEN_LIMIT_REACHED',
    ].includes(error.code)
      ? 400
      : error.code === 'DEVELOPER_ACCOUNT_INACTIVE'
        ? 403
        : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'CLI_TOKEN_CREATE_FAILED',
      message: error.message || 'تعذر إنشاء توكن المطور',
    });
  }
};

const revokeCliToken = async (req, res) => {
  try {
    const result = await themeDeveloperService.revokeCliToken(
      resolveReviewerId(req),
      req.params?.tokenId,
    );
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.code === 'CLI_TOKEN_INVALID'
      ? 400
      : ['DEVELOPER_NOT_FOUND', 'CLI_TOKEN_NOT_FOUND'].includes(error.code)
        ? 404
        : 500;
    return res.status(status).json({
      success: false,
      code: error.code || 'CLI_TOKEN_REVOKE_FAILED',
      message: error.message || 'تعذر إلغاء التوكن',
    });
  }
};

module.exports = {
  registerDeveloperAccount,
  loginDeveloperAccount,
  getPublicDeveloperSpec,
  getPublicDeveloperProfile,
  downloadCliScript,
  listCliTokens,
  createCliToken,
  revokeCliToken,
  createPublicThemeSupportTicket,
  listDeveloperSupportTickets,
  replyDeveloperSupportTicket,
  uploadDeveloperAsset,
  getDeveloperAnalytics,
  getDeveloperPayouts,
  saveDeveloperPayoutSettings,
  createDeveloperPayoutRequest,
  adminListPayoutRequests,
  adminUpdatePayoutRequest,
  listDeveloperReviews,
  replyToThemeReview,
  deleteDeveloperDraft,
  withdrawDeveloperRelease,
  yankDeveloperRelease,
  adminYankRelease,
  createRelease,
  publishRelease,
  listReleases,
  getRuntimeTheme,
  adminPreviewRelease,
  developerPreviewRelease,
  createAdminPreviewToken,
  createDeveloperPreviewToken,
  getPublicThemeReleases,
  getPublicThemeReviews,
  createThemeReview,
  getPublicCatalog,
  approveRelease,
  rejectRelease,
  requestChanges,
  listThemeDevelopers,
  approveThemeDeveloper,
  rejectThemeDeveloper,
  getDeveloperProfile,
  saveDeveloperProfile,
  listDeveloperReleases,
  createDeveloperRelease,
  submitForReview,
};
