const agencyBlueprintService = require('../services/agencyBlueprintService');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const listBlueprints = async (req, res) => {
  try {
    const blueprints = await agencyBlueprintService.listBlueprints(req.user.companyId);
    res.json({ success: true, data: blueprints });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

const createBlueprint = async (req, res) => {
  try {
    const bp = await agencyBlueprintService.createBlueprint({
      agencyCompanyId: req.user.companyId,
      userId: req.user.id,
      userRole: req.user.role,
      ...req.body,
    });
    res.status(201).json({ success: true, message: 'تم حفظ قالب الوكالة بنجاح', data: bp });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

const updateBlueprint = async (req, res) => {
  try {
    const { blueprintId } = req.params;
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: req.user.companyId },
      select: { settings: true },
    });
    const settings = typeof company?.settings === 'string'
      ? JSON.parse(company.settings || '{}')
      : (company?.settings || {});
    const agencyData = settings.agencyData || {};
    const blueprints = Array.isArray(agencyData.blueprints) ? agencyData.blueprints : [];
    const idx = blueprints.findIndex((b) => b.id === blueprintId);
    if (idx === -1) {
      return res.status(404).json({ success: false, message: 'القالب غير موجود' });
    }
    const allowedFields = ['name', 'description', 'vertical', 'agentsSnapshot', 'schedulesSnapshot', 'whatsappReplyPolicy', 'adsDefaults'];
    const patch = {};
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) patch[key] = req.body[key];
    }
    blueprints[idx] = {
      ...blueprints[idx],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    settings.agencyData = { ...agencyData, blueprints };
    await prisma.company.update({
      where: { id: req.user.companyId },
      data: { settings: JSON.stringify(settings) },
    });
    res.json({ success: true, message: 'تم تحديث القالب', data: blueprints[idx] });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteBlueprint = async (req, res) => {
  try {
    const { blueprintId } = req.params;
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({
      where: { id: req.user.companyId },
      select: { settings: true },
    });
    const settings = typeof company?.settings === 'string'
      ? JSON.parse(company.settings || '{}')
      : (company?.settings || {});
    const agencyData = settings.agencyData || {};
    const blueprints = (agencyData.blueprints || []).filter((b) => b.id !== blueprintId);
    settings.agencyData = { ...agencyData, blueprints };
    await prisma.company.update({
      where: { id: req.user.companyId },
      data: { settings: JSON.stringify(settings) },
    });
    res.json({ success: true, message: 'تم حذف القالب' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const pushBlueprintUpdate = async (req, res) => {
  try {
    const result = await agencyBlueprintService.pushBlueprintUpdate({
      agencyCompanyId: req.user.companyId,
      blueprintId: req.params.blueprintId,
      userId: req.user.id,
      userRole: req.user.role,
      dryRun: Boolean(req.body?.dryRun),
    });
    res.json({ success: true, data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

const provisionClientWorkspace = async (req, res) => {
  try {
    const roleUpper = String(req.user?.role || '').toUpperCase();
    const headerAsker = String(req.headers?.['x-asking-user-id'] || '').trim() || null;
    const askingUserId = roleUpper === 'AI_SERVICE' ? headerAsker : (req.user?.id || null);
    const result = await agencyBlueprintService.provisionClientWorkspace({
      agencyCompanyId: req.user.companyId,
      clientId: req.params.clientId,
      userId: req.user.id,
      userRole: req.user.role,
      askingUserId,
      linkExistingCompanyId: req.body?.linkExistingCompanyId || null,
      linkExistingCompanyName: req.body?.linkExistingCompanyName || null,
      currency: req.body?.currency,
    });
    res.json({ success: true, message: 'تم تجهيز مساحة عمل العميل وربطها بنجاح', data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

const applyBlueprintToClient = async (req, res) => {
  try {
    const result = await agencyBlueprintService.applyBlueprintToClient({
      agencyCompanyId: req.user.companyId,
      clientId: req.params.clientId,
      blueprintId: req.body?.blueprintId,
      userId: req.user.id,
      userRole: req.user.role,
      syncMode: req.body?.syncMode || 'LINKED',
      storeUrl: req.body?.storeUrl || '',
      autoProvision: req.body?.autoProvision !== false,
    });
    res.json({ success: true, message: 'تم تطبيق قالب الوكالة على العميل بنجاح', data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

const runDay1OnboardingAudit = async (req, res) => {
  try {
    const result = await agencyBlueprintService.runDay1OnboardingAudit({
      agencyCompanyId: req.user.companyId,
      clientId: req.params.clientId,
      days: Number(req.body?.days) || 30,
    });
    res.json({ success: true, message: 'تم إكمال الفحص الأولي وتحديث ذاكرة أيجنت الإعلانات', data: result });
  } catch (error) {
    res.status(error.statusCode || 500).json({ success: false, message: error.message });
  }
};

module.exports = {
  listBlueprints,
  createBlueprint,
  updateBlueprint,
  deleteBlueprint,
  pushBlueprintUpdate,
  provisionClientWorkspace,
  applyBlueprintToClient,
  runDay1OnboardingAudit,
};
