const socialPlatformAppService = require('../services/social/socialPlatformAppService');

function fail(res, error, fallback) {
  if (error?.code === 'VALIDATION') {
    return res.status(400).json({ success: false, error: error.message });
  }
  if (error?.code === 'P2025' || error?.code === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: 'التطبيق غير موجود' });
  }
  console.error('[SOCIAL-PLATFORM-APP]', error?.message || error);
  return res.status(500).json({ success: false, error: fallback });
}

const listApps = async (req, res) => {
  try {
    const data = await socialPlatformAppService.listApps();
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل تطبيقات المنصات');
  }
};

const upsertApp = async (req, res) => {
  try {
    const data = await socialPlatformAppService.upsertApp(
      req.params.platform,
      req.body || {},
      req.user?.email || req.user?.id || null
    );
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر حفظ تطبيق المنصة');
  }
};

const deleteApp = async (req, res) => {
  try {
    const data = await socialPlatformAppService.deleteApp(req.params.id);
    return res.json({ success: true, data });
  } catch (error) {
    return fail(res, error, 'تعذر حذف تطبيق المنصة');
  }
};

const getSourceStatus = async (req, res) => {
  try {
    const platform = socialPlatformAppService.normalizePlatform(req.params.platform);
    const row = await socialPlatformAppService.getDefault(platform);
    return res.json({
      success: true,
      data: {
        platform,
        configured: Boolean(row?.clientId && row?.clientSecret),
        source: row ? 'db' : 'env',
        app: row ? socialPlatformAppService.publicView(row) : null,
      },
    });
  } catch (error) {
    return fail(res, error, 'تعذر تحميل حالة التطبيق');
  }
};

module.exports = {
  listApps,
  upsertApp,
  deleteApp,
  getSourceStatus,
};
