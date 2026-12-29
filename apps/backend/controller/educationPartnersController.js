const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');
const ledger = require('../services/educationPartners/partnerLedger');

const getCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;

const KINDS = ['MARKETER', 'SCHOOL'];
const SCHOOL_TYPES = ['GOVERNMENT', 'PRIVATE', 'INTERNATIONAL'];
const CONTRACT_STATUSES = ['DRAFT', 'ACTIVE', 'ENDED'];
const PAYOUT_METHODS = ['CASH', 'TRANSFER', 'INSTAPAY', 'WALLET', 'OTHER'];
const CHANNELS = ['LINK', 'COUPON', 'MANUAL', 'DEMO'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const pick = (value, allowed, fallback) => {
  const upper = String(value || '').toUpperCase();
  return allowed.includes(upper) ? upper : fallback;
};
const textOrNull = (value) => {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, 500) : null;
};
const dateOrNull = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};
const normalizeCode = (value) => String(value || '').toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
const randomCode = () => Array.from(crypto.randomBytes(6), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');

function handleError(res, error, fallback) {
  if (error instanceof ledger.PartnerLedgerError) {
    return res.status(error.status).json({ success: false, error: error.message });
  }
  console.error(`[EDU-PARTNERS] ${fallback}:`, error);
  return res.status(500).json({ success: false, error: fallback });
}

/** Validated partner fields from a request body; `partial` keeps absent fields out. */
function readPartnerBody(body = {}, { partial = false } = {}) {
  const data = {};
  const has = (key) => Object.prototype.hasOwnProperty.call(body, key);
  if (!partial || has('kind')) data.kind = pick(body.kind, KINDS, 'MARKETER');
  if (!partial || has('name')) data.name = textOrNull(body.name);
  for (const key of ['phone', 'email', 'contactName', 'area', 'notes', 'contractFileUrl']) {
    if (!partial || has(key)) data[key] = textOrNull(body[key]);
  }
  if (!partial || has('schoolType')) data.schoolType = body.schoolType ? pick(body.schoolType, SCHOOL_TYPES, null) : null;
  if (!partial || has('commissionType')) data.commissionType = pick(body.commissionType, ['PERCENTAGE', 'FIXED'], 'PERCENTAGE');
  const blankValue = body.commissionValue === undefined || body.commissionValue === null || body.commissionValue === '';
  if (has('commissionValue') && !blankValue) {
    const value = Number(body.commissionValue);
    data.commissionValue = Number.isFinite(value) && value >= 0 ? value : NaN;
  }
  if (!partial || has('contractStatus')) data.contractStatus = pick(body.contractStatus, CONTRACT_STATUSES, 'ACTIVE');
  if (!partial || has('contractStart')) data.contractStart = dateOrNull(body.contractStart);
  if (!partial || has('contractEnd')) data.contractEnd = dateOrNull(body.contractEnd);
  return data;
}

function validatePartnerData(data) {
  if ('name' in data && !data.name) return 'اسم الشريك مطلوب';
  if ('commissionValue' in data && Number.isNaN(data.commissionValue)) return 'قيمة العمولة غير صحيحة';
  if (data.commissionType === 'PERCENTAGE' && data.commissionValue > 100) return 'نسبة العمولة لا تتجاوز 100%';
  if (data.contractStart && data.contractEnd && data.contractEnd < data.contractStart) {
    return 'تاريخ نهاية العقد قبل بدايته';
  }
  return null;
}

async function syncQuietly(prisma, companyId) {
  try {
    await ledger.syncCompanyCommissions(prisma, companyId);
  } catch (error) {
    console.error('[EDU-PARTNERS] sync failed:', companyId, error.message);
  }
}

const listPartners = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    await syncQuietly(prisma, companyId);

    const where = { companyId };
    if (req.query.kind) where.kind = pick(req.query.kind, KINDS, 'MARKETER');
    const [partners, balances] = await Promise.all([
      prisma.educationPartner.findMany({ where, orderBy: { createdAt: 'desc' }, take: 500 }),
      ledger.partnerBalances(prisma, companyId),
    ]);
    const empty = { due: 0, pending: 0, earned: 0, paid: 0, students: 0 };
    res.json({ success: true, data: partners.map((p) => ({ ...p, balance: balances[p.id] || empty })) });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في جلب الشركاء');
  }
};

const getPartner = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const partner = await prisma.educationPartner.findFirst({ where: { id: req.params.id, companyId } });
    if (!partner) return res.status(404).json({ success: false, error: 'الشريك غير موجود' });
    await syncQuietly(prisma, companyId);

    const [links, commissions, payouts, balances] = await Promise.all([
      prisma.educationPartnerStudent.findMany({
        where: { companyId, partnerId: partner.id },
        orderBy: { attributedAt: 'desc' },
        take: 500,
      }),
      prisma.educationPartnerCommission.findMany({
        where: { companyId, partnerId: partner.id },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      prisma.educationPartnerPayout.findMany({
        where: { companyId, partnerId: partner.id },
        orderBy: { paidAt: 'desc' },
        take: 100,
      }),
      ledger.partnerBalances(prisma, companyId),
    ]);

    const studentRows = links.length
      ? await prisma.educationStudent.findMany({
          where: { companyId, id: { in: links.map((l) => l.studentId) } },
          select: { id: true, code: true, firstName: true, lastName: true, isActive: true },
        })
      : [];
    const studentById = new Map(studentRows.map((st) => [st.id, st]));
    const students = links
      .filter((l) => studentById.has(l.studentId))
      .map((l) => ({ ...studentById.get(l.studentId), partnerAttributedAt: l.attributedAt, partnerChannel: l.channel }));

    const paymentIds = [...new Set(commissions.map((c) => c.paymentId))];
    const payments = paymentIds.length
      ? await prisma.educationPayment.findMany({
          where: { companyId, id: { in: paymentIds } },
          select: { id: true, paymentNumber: true, studentName: true, paidAt: true, status: true },
        })
      : [];
    const paymentById = new Map(payments.map((p) => [p.id, p]));

    res.json({
      success: true,
      data: {
        partner,
        balance: balances[partner.id] || { due: 0, pending: 0, earned: 0, paid: 0, students: 0 },
        students,
        commissions: commissions.map((c) => ({ ...c, payment: paymentById.get(c.paymentId) || null })),
        payouts,
      },
    });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في جلب بيانات الشريك');
  }
};

const createPartner = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const data = readPartnerBody(req.body);
    if (data.commissionValue === undefined) {
      const settings = await ledger.loadPartnerSettings(prisma, companyId);
      data.commissionValue = data.kind === 'SCHOOL' ? settings.defaultSchoolRate : settings.defaultMarketerRate;
      data.commissionType = 'PERCENTAGE';
    }
    const invalid = validatePartnerData(data);
    if (invalid) return res.status(400).json({ success: false, error: invalid });

    let code = normalizeCode(req.body?.code);
    if (code) {
      const taken = await prisma.educationPartner.findFirst({ where: { companyId, code }, select: { id: true } });
      if (taken) return res.status(409).json({ success: false, error: 'هذا الكود مستخدم بالفعل' });
    } else {
      for (let i = 0; i < 5 && !code; i += 1) {
        const candidate = randomCode();
        const taken = await prisma.educationPartner.findFirst({ where: { companyId, code: candidate }, select: { id: true } });
        if (!taken) code = candidate;
      }
      if (!code) return res.status(500).json({ success: false, error: 'تعذر إنشاء كود للشريك' });
    }

    const partner = await prisma.educationPartner.create({
      data: { ...data, companyId, code, createdById: req.user?.id || null },
    });
    logEducationEvent({
      companyId,
      action: 'CREATE_PARTNER',
      entityType: 'EducationPartner',
      entityId: partner.id,
      description: `إضافة شريك: ${partner.name}`,
      userId: req.user?.id,
    });
    res.status(201).json({ success: true, data: partner });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في إضافة الشريك');
  }
};

const updatePartner = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const existing = await prisma.educationPartner.findFirst({ where: { id: req.params.id, companyId } });
    if (!existing) return res.status(404).json({ success: false, error: 'الشريك غير موجود' });

    const data = readPartnerBody(req.body, { partial: true });
    const invalid = validatePartnerData({ ...existing, ...data });
    if (invalid) return res.status(400).json({ success: false, error: invalid });
    if (Object.prototype.hasOwnProperty.call(req.body || {}, 'code')) {
      const code = normalizeCode(req.body.code);
      if (!code) return res.status(400).json({ success: false, error: 'الكود مطلوب' });
      if (code !== existing.code) {
        const taken = await prisma.educationPartner.findFirst({ where: { companyId, code }, select: { id: true } });
        if (taken) return res.status(409).json({ success: false, error: 'هذا الكود مستخدم بالفعل' });
        data.code = code;
      }
    }

    const partner = await prisma.educationPartner.update({ where: { id: existing.id }, data });
    logEducationEvent({
      companyId,
      action: 'UPDATE_PARTNER',
      entityType: 'EducationPartner',
      entityId: partner.id,
      description: `تعديل شريك: ${partner.name}`,
      userId: req.user?.id,
    });
    res.json({ success: true, data: partner });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في تعديل الشريك');
  }
};

const togglePartner = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const existing = await prisma.educationPartner.findFirst({ where: { id: req.params.id, companyId } });
    if (!existing) return res.status(404).json({ success: false, error: 'الشريك غير موجود' });
    const partner = await prisma.educationPartner.update({
      where: { id: existing.id },
      data: { isActive: !existing.isActive },
    });
    res.json({ success: true, data: partner });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في تحديث حالة الشريك');
  }
};

const createPayout = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    await ledger.syncCompanyCommissions(prisma, companyId);
    const result = await ledger.createPayout(prisma, {
      companyId,
      partnerId: req.params.id,
      method: pick(req.body?.method, PAYOUT_METHODS, 'CASH'),
      reference: textOrNull(req.body?.reference),
      notes: textOrNull(req.body?.notes),
      actorId: req.user?.id,
    });
    logEducationEvent({
      companyId,
      action: 'PARTNER_PAYOUT',
      entityType: 'EducationPartnerPayout',
      entityId: result.payout.id,
      description: `صرف عمولة شريك: ${result.payout.amount} ج.م`,
      userId: req.user?.id,
    });
    res.status(201).json({ success: true, data: result.payout });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في صرف العمولة');
  }
};

const setStudentPartner = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const result = await ledger.setStudentPartner(prisma, {
      companyId,
      studentId: req.params.studentId,
      partnerId: req.body?.partnerId || null,
      channel: pick(req.body?.channel, CHANNELS, 'MANUAL'),
      reason: req.body?.reason,
      actorId: req.user?.id,
    });
    if (result.changed) {
      logEducationEvent({
        companyId,
        action: 'SET_STUDENT_PARTNER',
        entityType: 'EducationStudent',
        entityId: req.params.studentId,
        description: result.student.partnerId ? 'ربط الطالب بشريك' : 'إلغاء ربط الطالب بشريك',
        userId: req.user?.id,
      });
    }
    res.json({ success: true, data: result.student });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في ربط الطالب بالشريك');
  }
};

const syncCommissions = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const result = await ledger.syncCompanyCommissions(getSharedPrismaClient(), companyId);
    res.json({ success: true, data: result });
  } catch (error) {
    handleError(res, error, 'حدث خطأ في تحديث العمولات');
  }
};

module.exports = {
  listPartners,
  getPartner,
  createPartner,
  updatePartner,
  togglePartner,
  createPayout,
  setStudentPartner,
  syncCommissions,
};
