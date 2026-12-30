// Education partners, ways in: username and password (partner side), and staff managing it and the private link.
const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');
const { PartnerLedgerError } = require('../services/educationPartners/partnerLedger');
const { signPartnerToken } = require('../utils/educationPartnerAuth');
const {
  LOCK_MINUTES,
  savePartnerLogin,
  checkPartnerLogin,
  changePartnerPassword,
} = require('../services/educationPartners/partnerLogin');

const fail = (res, status, message, extra = {}) => res.status(status).json({ success: false, message, error: message, ...extra });

const handleError = (res, error, fallback) => {
  if (error instanceof PartnerLedgerError) return fail(res, error.status, error.message);
  console.error(`[EDU-PARTNER-LOGIN] ${fallback}:`, error);
  return fail(res, 500, fallback);
};

const staffCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;

const audit = (event) => {
  Promise.resolve(logEducationEvent({ entityType: 'EducationPartner', ...event })).catch((error) =>
    console.error('[EDU-PARTNER-LOGIN] audit failed:', error.message)
  );
};

const login = async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return fail(res, 400, 'اكتب اسم المستخدم وكلمة المرور');
    }
    const asked = req.body.companyId ? String(req.body.companyId).trim() : null;
    if (req.company?.id && asked && asked !== req.company.id) return fail(res, 403, 'الحساب ده مش تابع للموقع ده');

    const prisma = getSharedPrismaClient();
    const result = await checkPartnerLogin(prisma, { username, password, companyId: req.company?.id || asked });
    if (result.status === 'locked') return fail(res, 429, `محاولات كتير غلط، جرّب بعد ${LOCK_MINUTES} دقايق`);
    if (result.status === 'inactive_company') return fail(res, 403, 'حساب المركز غير نشط حاليًا');
    if (result.status === 'select_company') {
      return res.json({
        success: false,
        requiresCompanySelection: true,
        message: 'حسابك موجود في أكتر من مركز، اختار المركز',
        companies: result.companies.map((c) => ({
          companyId: c.id, companyName: c.name || '', companySlug: c.slug || null, companyLogo: c.logo || null, label: c.name || '',
        })),
      });
    }
    if (result.status !== 'ok') return fail(res, 401, 'اسم المستخدم أو كلمة المرور غير صحيحة');

    const { login: account, company } = result;
    const partner = await prisma.educationPartner.findFirst({
      where: { id: account.partnerId, companyId: account.companyId },
      select: { id: true, name: true },
    });
    if (!partner) return fail(res, 401, 'اسم المستخدم أو كلمة المرور غير صحيحة');

    audit({
      companyId: account.companyId, req, action: 'PARTNER_LOGIN', entityId: partner.id, entityName: partner.name,
      description: `دخول الشريك ${partner.name} لصفحته`, userName: partner.name, userRole: 'PARTNER', actorType: 'PARTNER',
    });
    res.json({ success: true, data: { token: signPartnerToken(account), username: account.username, partner, company } });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في تسجيل الدخول');
  }
};

const changePassword = async (req, res) => {
  try {
    const updated = await changePartnerPassword(getSharedPrismaClient(), req.partnerLogin, req.body || {});
    audit({
      companyId: updated.companyId, req, action: 'PARTNER_PASSWORD_CHANGED', entityId: updated.partnerId,
      description: 'الشريك غيّر كلمة المرور', userRole: 'PARTNER', actorType: 'PARTNER',
    });
    res.json({ success: true, data: { token: signPartnerToken(updated) } });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في تغيير كلمة المرور');
  }
};

const saveLogin = async (req, res) => {
  try {
    const companyId = staffCompanyId(req);
    if (!companyId) return fail(res, 403, 'غير مصرح');
    const { username, password, isActive } = req.body || {};
    const { login: saved, created } = await savePartnerLogin(getSharedPrismaClient(), {
      companyId, partnerId: req.params.id, username, password, isActive, actorId: req.user?.id,
    });
    audit({
      companyId,
      action: created ? 'CREATE_PARTNER_LOGIN' : 'UPDATE_PARTNER_LOGIN',
      entityId: req.params.id,
      description: created ? 'إنشاء حساب دخول للشريك' : 'تعديل حساب دخول الشريك',
      details: { username: saved.username, isActive: saved.isActive, passwordChanged: password !== undefined },
      userId: req.user?.id,
    });
    res.status(created ? 201 : 200).json({ success: true, data: saved });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في حفظ حساب الدخول');
  }
};

/** The partner private link: the active one, or a new one when none is active or `rotate` is set. */
const getAccessLink = async (req, res) => {
  try {
    const companyId = staffCompanyId(req);
    if (!companyId) return fail(res, 403, 'غير مصرح');
    const prisma = getSharedPrismaClient();
    const partner = await prisma.educationPartner.findFirst({ where: { id: req.params.id, companyId }, select: { id: true } });
    if (!partner) return fail(res, 404, 'الشريك غير موجود');

    const rotate = req.body?.rotate === true;
    if (rotate) {
      await prisma.educationPartnerAccess.updateMany({
        where: { companyId, partnerId: partner.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    } else {
      const active = await prisma.educationPartnerAccess.findFirst({
        where: { companyId, partnerId: partner.id, revokedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      if (active) return res.json({ success: true, data: { token: active.token, createdAt: active.createdAt } });
    }
    const access = await prisma.educationPartnerAccess.create({
      data: {
        companyId,
        partnerId: partner.id,
        token: crypto.randomBytes(24).toString('base64url'),
        createdById: req.user?.id || null,
      },
    });
    audit({
      companyId,
      action: rotate ? 'ROTATE_PARTNER_LINK' : 'CREATE_PARTNER_LINK',
      entityId: partner.id,
      description: rotate ? 'تجديد رابط الشريك' : 'إنشاء رابط الشريك',
      userId: req.user?.id,
    });
    res.status(rotate ? 200 : 201).json({ success: true, data: { token: access.token, createdAt: access.createdAt } });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في رابط الشريك');
  }
};

module.exports = { login, changePassword, saveLogin, getAccessLink };
