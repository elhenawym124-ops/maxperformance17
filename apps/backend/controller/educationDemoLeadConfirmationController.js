// Confirmation call cycle + supervisor lead distribution endpoints (phase 3A).
const sharedDatabase = require('../services/sharedDatabase');
const getSharedPrismaClient = () => sharedDatabase.getSharedPrismaClient();
const distributionService = require('../services/educationDemoLeadDistributionService');
const permissionService = require('../services/permissionService');
const { getCompanyId } = require('./educationRegistrationsController');

const SUPERVISOR_ROLES = new Set(['SUPER_ADMIN', 'OWNER', 'AI_SERVICE']);
const MANAGE_PERMISSION = 'education.demoday.manage';

async function resolveAccess(req, companyId) {
  const user = req.user || {};
  const role = String(user.role || '').toUpperCase();
  let isSupervisor = false;
  if (user.service === true || SUPERVISOR_ROLES.has(role)) {
    isSupervisor = true;
  } else {
    let permissions = user.userPermissions;
    if (!Array.isArray(permissions)) {
      const permissionCompanyId = user.effectiveCompanyId || user.companyId || companyId;
      permissions = (user.id && permissionCompanyId)
        ? await permissionService.getUserPermissions(user.id, permissionCompanyId)
        : [];
      if (req.user) req.user.userPermissions = permissions;
    }
    isSupervisor = permissionService.hasPermission(permissions, MANAGE_PERMISSION);
  }
  const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim()
    || user.name || user.email || null;
  const actor = {
    id: user.id || null,
    name,
    role: user.role || null,
    email: user.email || null,
    service: user.service === true,
    userPermissions: Array.isArray(req.user?.userPermissions) ? req.user.userPermissions : undefined,
    isSupervisor,
  };
  return { isSupervisor, actor };
}

function sendError(res, error, fallbackMessage) {
  const status = Number(error?.status) || 500;
  if (status >= 500) {
    console.error('Demo lead confirmation error:', error);
  }
  const body = {
    success: false,
    error: status >= 500 ? fallbackMessage : (error?.message || fallbackMessage),
  };
  if (error?.code) body.code = error.code;
  if (error?.nextAllowedAt) {
    body.nextAllowedAt = error.nextAllowedAt instanceof Date
      ? error.nextAllowedAt.toISOString()
      : error.nextAllowedAt;
  }
  return res.status(status).json(body);
}

function getBodyLead(req) {
  const body = req.body || {};
  return {
    kind: body.kind ?? req.params?.kind,
    id: body.id ?? body.recordId ?? body.requestId ?? req.params?.id,
  };
}

const getConfirmationQueue = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    const result = await distributionService.getConfirmationQueue({
      companyId,
      assignedTo: isSupervisor ? req.query?.assignedTo : 'me',
      bucket: req.query?.bucket,
      branchId: req.query?.branchId,
      locationType: req.query?.locationType,
      search: req.query?.search,
      page: req.query?.page,
      limit: req.query?.limit,
      actor,
      isSupervisor,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return sendError(res, error, 'فشل جلب طابور التأكيد');
  }
};

const getConfirmationWorkload = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor } = await resolveAccess(req, companyId);
    if (!isSupervisor) return res.status(403).json({ success: false, error: 'هذا الإجراء للمشرفين فقط' });
    const result = await distributionService.getWorkload(companyId, getSharedPrismaClient());
    return res.json({ success: true, data: result });
  } catch (error) {
    return sendError(res, error, 'فشل جلب أحمال الفريق');
  }
};

const getConfirmationStats = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor } = await resolveAccess(req, companyId);
    if (!isSupervisor) return res.status(403).json({ success: false, error: 'هذا الإجراء للمشرفين فقط' });
    const result = await distributionService.getConfirmationStats({
      companyId,
      startDate: req.query?.startDate,
      endDate: req.query?.endDate,
      strategy: req.query?.strategy,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return sendError(res, error, 'فشل جلب تقرير فريق التأكيد');
  }
};

const getLeadHistory = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    const result = await distributionService.getLeadHistory({
      companyId,
      kind: req.params?.kind,
      id: req.params?.id,
      actor,
      isSupervisor,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result });
  } catch (error) {
    return sendError(res, error, 'فشل جلب سجل الليد');
  }
};

const logLeadCall = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    const lead = getBodyLead(req);
    const body = req.body || {};
    const result = await distributionService.logLeadCall({
      companyId,
      kind: lead.kind,
      id: lead.id,
      result: body.result,
      channel: body.channel,
      notes: body.notes,
      nextCallbackAt: body.nextCallbackAt,
      durationSeconds: body.durationSeconds,
      telephonySessionId: body.telephonySessionId,
      actor,
      isSupervisor,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result, message: 'تم تسجيل محاولة الاتصال' });
  } catch (error) {
    return sendError(res, error, 'فشل تسجيل محاولة الاتصال');
  }
};

const confirmLead = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    const lead = getBodyLead(req);
    const result = await distributionService.confirmLead({
      companyId,
      kind: lead.kind,
      id: lead.id,
      notes: req.body?.notes,
      actor,
      isSupervisor,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result, message: 'تم تأكيد الليد' });
  } catch (error) {
    return sendError(res, error, 'فشل تأكيد الليد');
  }
};

const cancelLead = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    const lead = getBodyLead(req);
    const result = await distributionService.cancelLead({
      companyId,
      kind: lead.kind,
      id: lead.id,
      reason: req.body?.reason,
      actor,
      isSupervisor,
      prismaClient: getSharedPrismaClient(),
    });
    return res.json({ success: true, data: result, message: 'تم إلغاء الليد' });
  } catch (error) {
    return sendError(res, error, 'فشل إلغاء الليد');
  }
};

const bulkAssignLeads = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    if (!isSupervisor) return res.status(403).json({ success: false, error: 'هذا الإجراء للمشرفين فقط' });
    const items = req.body?.items;
    if (!Array.isArray(items)) {
      return res.status(400).json({ success: false, error: 'قائمة الليدز مطلوبة' });
    }
    const targetUserId = req.body?.targetUserId ?? null;
    const result = await distributionService.bulkAssignLeads(
      companyId,
      items,
      targetUserId,
      actor,
      getSharedPrismaClient()
    );
    if (result?.reason === 'invalid_assignee') {
      return res.status(400).json({ success: false, error: 'الموظف المختار غير صالح', code: 'INVALID_ASSIGNEE', data: result });
    }
    return res.json({ success: true, data: result, message: 'تم التعيين الجماعي بنجاح' });
  } catch (error) {
    if (error?.code === 'INVALID_ITEMS' || error?.code === 'BULK_ASSIGN_LIMIT') {
      return res.status(400).json({ success: false, error: 'بيانات التعيين الجماعي غير صالحة', code: error.code });
    }
    return sendError(res, error, 'فشل التعيين الجماعي للليدز');
  }
};

const rebalanceAgentLeads = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor, actor } = await resolveAccess(req, companyId);
    if (!isSupervisor) return res.status(403).json({ success: false, error: 'هذا الإجراء للمشرفين فقط' });
    const fromUserId = String(req.body?.fromUserId || '').trim();
    if (!fromUserId) {
      return res.status(400).json({ success: false, error: 'معرف الموظف مطلوب', code: 'INVALID_FROM_USER' });
    }
    const targetUserIds = req.body?.targetUserIds;
    if (targetUserIds !== undefined && targetUserIds !== null && !Array.isArray(targetUserIds) && typeof targetUserIds !== 'string') {
      return res.status(400).json({ success: false, error: 'قائمة الموظفين غير صالحة', code: 'INVALID_TARGET_USERS' });
    }
    const result = await distributionService.rebalanceAgentLeads(
      companyId,
      fromUserId,
      { targetUserIds, actor },
      getSharedPrismaClient()
    );
    return res.json({ success: true, data: result, message: 'تمت إعادة الموازنة بنجاح' });
  } catch (error) {
    return sendError(res, error, 'فشل إعادة موازنة الليدز');
  }
};

const simulateDistribution = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const { isSupervisor } = await resolveAccess(req, companyId);
    if (!isSupervisor) return res.status(403).json({ success: false, error: 'هذا الإجراء للمشرفين فقط' });
    const lead = req.body?.lead ?? {};
    if (!lead || typeof lead !== 'object' || Array.isArray(lead)) {
      return res.status(400).json({ success: false, error: 'بيانات المحاكاة غير صالحة', code: 'INVALID_SIMULATION_LEAD' });
    }
    const result = await distributionService.simulateDistribution(companyId, lead, getSharedPrismaClient());
    return res.json({ success: true, data: result });
  } catch (error) {
    return sendError(res, error, 'فشل محاكاة التوزيع');
  }
};

module.exports = {
  getConfirmationQueue,
  getConfirmationWorkload,
  getConfirmationStats,
  getLeadHistory,
  logLeadCall,
  confirmLead,
  cancelLead,
  bulkAssignLeads,
  rebalanceAgentLeads,
  simulateDistribution,
};
