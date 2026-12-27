const socialPublishService = require('../services/social/socialPublishService');
const socialTargetsService = require('../services/social/socialTargetsService');
const socialPlatformReadiness = require('../services/social/socialPlatformReadiness');
const socialContentAnalyticsService = require('../services/social/socialContentAnalyticsService');
const tiktokPublishService = require('../services/tiktok/tiktokPublishService');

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
  console.error('[SOCIAL-PUBLISH]', error?.message || error);
  return res.status(500).json({ success: false, error: fallback });
}

const getTargets = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialTargetsService.listTargets(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل وجهات النشر');
  }
};

const createPost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const { body, linkUrl, mediaUrls, scheduledAt, targets, status } = req.body || {};
    await tiktokPublishService.validateTargetsPrivacy({ companyId, targets });
    const post = await socialPublishService.createPost({
      companyId,
      userId: req.user?.id || null,
      body,
      linkUrl,
      mediaUrls,
      scheduledAt,
      targets,
      status,
    });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر إنشاء المنشور');
  }
};

const listPosts = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const { page, limit, status } = req.query;
    const result = await socialPublishService.listPosts({ companyId, page, limit, status });
    return res.json({ success: true, data: result.data, pagination: result.pagination });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل المنشورات');
  }
};

const getPost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const post = await socialPublishService.getPost({ companyId, id: req.params.id });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل المنشور');
  }
};

const updatePost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const { body, linkUrl, mediaUrls, scheduledAt } = req.body || {};
    const post = await socialPublishService.updatePost({
      companyId,
      id: req.params.id,
      body,
      linkUrl,
      mediaUrls,
      scheduledAt,
    });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر تحديث المنشور');
  }
};

const getCalendar = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const { from, to } = req.query;
    const data = await socialPublishService.listCalendar({ companyId, from, to });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل التقويم');
  }
};

const getAnalytics = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialPublishService.analytics({ companyId, days: req.query.days });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل التحليلات');
  }
};

const getReadiness = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialPlatformReadiness.getReadiness(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل جاهزية المنصات');
  }
};

const publishNow = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const post = await socialPublishService.publishNow({ companyId, id: req.params.id });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر بدء النشر');
  }
};

const cancelPost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const post = await socialPublishService.cancel({ companyId, id: req.params.id });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر إلغاء المنشور');
  }
};

const retryPost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const post = await socialPublishService.retry({ companyId, id: req.params.id });
    return res.json({ success: true, data: post });
  } catch (error) {
    return fail(res, error, 'تعذر إعادة المحاولة');
  }
};

const deletePost = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    await socialPublishService.remove({ companyId, id: req.params.id });
    return res.json({ success: true });
  } catch (error) {
    return fail(res, error, 'تعذر حذف المنشور');
  }
};

const getStats = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialPublishService.stats({ companyId });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل الإحصاءات');
  }
};

const getAnalyticsOverview = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialContentAnalyticsService.getOverview({
      companyId,
      days: req.query.days,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل ملخص تحليلات المحتوى');
  }
};

const getAnalyticsPosts = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialContentAnalyticsService.getTopContent({
      companyId,
      days: req.query.days,
      platform: req.query.platform,
      sortBy: req.query.sortBy,
      limit: req.query.limit,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل ترتيب أداء المنشورات');
  }
};

const getAnalyticsPostDetail = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialContentAnalyticsService.getPostPerformance({
      companyId,
      postId: req.query.postId || null,
      platform: req.query.platform || null,
      externalId: req.query.externalId || null,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل تفاصيل أداء المنشور');
  }
};

const getAnalyticsAutomations = async (req, res) => {
  const companyId = companyIdOf(req);
  if (!companyId) return res.status(401).json({ success: false, error: 'غير مصرح' });

  try {
    const data = await socialContentAnalyticsService.getAutomationAnalytics({
      companyId,
      days: req.query.days,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل تحليلات أتمتة التفاعل');
  }
};

module.exports = {
  getTargets,
  createPost,
  updatePost,
  listPosts,
  getPost,
  getCalendar,
  getAnalytics,
  getAnalyticsOverview,
  getAnalyticsPosts,
  getAnalyticsPostDetail,
  getAnalyticsAutomations,
  getReadiness,
  publishNow,
  cancelPost,
  retryPost,
  deletePost,
  getStats,
};
