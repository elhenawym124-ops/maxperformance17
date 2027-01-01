const bcrypt = require('bcryptjs');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const twoFactorService = require('../services/twoFactorService');

const currentUserId = (req) => req.user?.id || req.user?.userId;

const errorResponse = (res, error) => {
  const statusByCode = {
    TWO_FACTOR_ALREADY_ENABLED: 400,
    TWO_FACTOR_NOT_SETUP: 400,
    TWO_FACTOR_INVALID: 400,
    TWO_FACTOR_LOCKED: 429,
    TWO_FACTOR_USER_REQUIRED: 404,
  };
  const status = statusByCode[error?.code] || 500;
  if (status === 500) console.error('[AUTH-2FA]', error?.code || error?.name);
  return res.status(status).json({
    success: false,
    code: status === 500 ? 'TWO_FACTOR_FAILED' : error.code,
    message: status === 500 ? 'تعذر تنفيذ عملية التحقق بخطوتين' : error.message,
  });
};

const status = async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'يجب تسجيل الدخول أولاً' });
    }
    const enabled = await twoFactorService.isEnabled(userId);
    return res.json({
      success: true,
      message: 'تم جلب حالة التحقق بخطوتين',
      data: { enabled },
    });
  } catch (error) {
    return errorResponse(res, error);
  }
};

const setup = async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'يجب تسجيل الدخول أولاً' });
    }
    const currentPassword = req.body?.currentPassword;
    if (!currentPassword) {
      return res.status(400).json({ success: false, message: 'كلمة المرور الحالية مطلوبة' });
    }
    const user = await getSharedPrismaClient().user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, password: true },
    });
    if (!user) {
      return res.status(404).json({ success: false, message: 'المستخدم غير موجود' });
    }
    const valid = user.password ? await bcrypt.compare(currentPassword, user.password) : false;
    if (!valid) {
      return res.status(400).json({ success: false, message: 'كلمة المرور الحالية غير صحيحة' });
    }
    const result = await twoFactorService.startSetup(user);
    return res.json({
      success: true,
      message: 'امسح رمز QR ثم أدخل الكود للتأكيد',
      data: result,
    });
  } catch (error) {
    return errorResponse(res, error);
  }
};

const confirm = async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'يجب تسجيل الدخول أولاً' });
    }
    const code = req.body?.code;
    if (!code) {
      return res.status(400).json({ success: false, message: 'كود التحقق مطلوب' });
    }
    const recoveryCodes = await twoFactorService.confirmSetup(userId, code);
    return res.json({
      success: true,
      message: 'تم تفعيل التحقق بخطوتين',
      data: { recoveryCodes },
    });
  } catch (error) {
    return errorResponse(res, error);
  }
};

const disable = async (req, res) => {
  try {
    const userId = currentUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, message: 'يجب تسجيل الدخول أولاً' });
    }
    const code = req.body?.code;
    if (!code) {
      return res.status(400).json({ success: false, message: 'كود التحقق مطلوب' });
    }
    await twoFactorService.disable(userId, code);
    return res.json({
      success: true,
      message: 'تم إيقاف التحقق بخطوتين',
      data: { enabled: false },
    });
  } catch (error) {
    return errorResponse(res, error);
  }
};

module.exports = { status, setup, confirm, disable };
