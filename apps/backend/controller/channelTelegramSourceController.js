// Controller for /api/v1/marketplace-hub/telegram-source
const sourceService = require('../services/channelTelegramSource');
const importService = require('../services/channelTelegramImport');

function requireCompanyId(req) {
  const companyId = req.user?.effectiveCompanyId || req.user?.companyId || null;
  if (!companyId) {
    const err = new Error('تعذر تحديد الشركة الحالية');
    err.code = 'INVALID_INPUT';
    err.statusCode = 401;
    throw err;
  }
  return companyId;
}

function handleError(res, error, context = '') {
  const statusCode = Number(error?.statusCode);
  if (error?.code && statusCode >= 400 && statusCode < 600) {
    if (statusCode >= 500) console.error(`[telegram-source] ${context} ${error.code}`);
    return res.status(statusCode).json({
      success: false,
      code: error.code,
      message: error.message || 'تعذر تنفيذ الطلب',
    });
  }
  console.error(`[telegram-source] ${context} INTERNAL_ERROR`);
  return res.status(500).json({
    success: false,
    code: 'INTERNAL_ERROR',
    message: 'حدث خطأ غير متوقع أثناء تنفيذ الطلب',
  });
}

exports.getSource = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await sourceService.getSourceOverview(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'get-source');
  }
};

exports.getChannels = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await sourceService.listSourceChannels(companyId, req.query?.accountId);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'get-channels');
  }
};

exports.saveSource = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await sourceService.saveSource(companyId, {
      accountId: req.body?.accountId,
      chatId: req.body?.chatId,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'save-source');
  }
};

exports.deleteSource = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await sourceService.removeSource(companyId);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'delete-source');
  }
};

exports.getPosts = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await sourceService.getSourcePosts(companyId, {
      limit: req.query?.limit,
      before: req.query?.before,
    });
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'get-posts');
  }
};

exports.importPosts = async (req, res) => {
  try {
    const companyId = requireCompanyId(req);
    const data = await importService.importPosts(companyId, req.body?.items);
    return res.json({ success: true, data });
  } catch (error) {
    return handleError(res, error, 'import-posts');
  }
};
