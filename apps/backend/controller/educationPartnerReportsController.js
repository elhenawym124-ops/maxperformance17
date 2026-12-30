// Education partners: settings (hold days, default rates, contract alerts) and the per-partner report.
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { logEducationEvent } = require('../services/educationAuditService');
const { readPartnerSettings, cleanPartnerSettings } = require('../services/educationPartners/commissionRules');
const { buildPartnerReport } = require('../services/educationPartners/partnerReport');
const { latestProblem } = require('../services/educationPartners/partnerMessages');

const getCompanyId = (req) => req.user?.effectiveCompanyId || req.user?.companyId || null;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

const parseSettings = (raw) => {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
};

/** Start of a Cairo calendar day as a UTC instant. */
function cairoDayStart(ymd) {
  const guess = new Date(`${ymd}T00:00:00Z`);
  const cairo = new Date(guess.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const utc = new Date(guess.toLocaleString('en-US', { timeZone: 'UTC' }));
  return new Date(guess.getTime() - (cairo - utc));
}

const cairoToday = (now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
const nextDay = (ymd) => new Date(Date.parse(`${ymd}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** Range from ?from=&to= (YYYY-MM-DD, Cairo days, inclusive); defaults to this month. */
function readRange(query = {}, now = new Date()) {
  const today = cairoToday(now);
  const fromDay = YMD.test(query.from || '') ? query.from : `${today.slice(0, 8)}01`;
  let toDay = YMD.test(query.to || '') ? query.to : today;
  if (toDay < fromDay) toDay = fromDay;
  return { fromDay, toDay, from: cairoDayStart(fromDay), to: new Date(cairoDayStart(nextDay(toDay)).getTime() - 1) };
}

/** When messages were turned on is the server's own note. */
const publicSettings = ({ notifySince: _notifySince, ...rest }) => rest;

const getSettings = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    const settings = readPartnerSettings(company?.settings);
    const messageProblem = settings.notifyPartners ? await latestProblem(prisma, companyId) : null;
    res.json({ success: true, data: { ...publicSettings(settings), messageProblem } });
  } catch (error) {
    console.error('[EDU-PARTNERS] settings read failed:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في جلب إعدادات الشركاء' });
  }
};

const updateSettings = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const prisma = getSharedPrismaClient();
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    if (!company) return res.status(404).json({ success: false, error: 'الشركة غير موجودة' });

    const settings = parseSettings(company.settings);
    const before = readPartnerSettings(settings);
    const turnedOn = req.body?.notifyPartners === true && !before.notifyPartners;
    const next = cleanPartnerSettings({
      ...before,
      ...(req.body || {}),
      notifySince: turnedOn ? new Date() : before.notifySince,
    });
    settings.educationPartnerSettings = next;
    await prisma.company.update({ where: { id: companyId }, data: { settings: JSON.stringify(settings) } });

    logEducationEvent({
      companyId,
      req,
      action: 'UPDATE_PARTNER_SETTINGS',
      entityType: 'SETTINGS',
      entityId: companyId,
      description: 'تعديل إعدادات الشركاء',
      details: { before, after: next },
      userId: req.user?.id,
    });
    res.json({ success: true, data: publicSettings(next) });
  } catch (error) {
    console.error('[EDU-PARTNERS] settings update failed:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في حفظ إعدادات الشركاء' });
  }
};

const getReport = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const range = readRange(req.query);
    const report = await buildPartnerReport(getSharedPrismaClient(), companyId, range);
    res.json({ success: true, data: { ...report, from: range.fromDay, to: range.toDay } });
  } catch (error) {
    console.error('[EDU-PARTNERS] report failed:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تقرير الشركاء' });
  }
};

const KIND_LABEL = { MARKETER: 'مسوق', SCHOOL: 'مدرسة' };
const COLUMNS = [
  { header: 'الشريك', key: 'name', width: 28 },
  { header: 'النوع', key: 'kindLabel', width: 10 },
  { header: 'الكود', key: 'code', width: 12 },
  { header: 'كل الطلاب', key: 'students', width: 12 },
  { header: 'طلاب جدد', key: 'newStudents', width: 12 },
  { header: 'دفعات', key: 'payments', width: 10 },
  { header: 'المحصّل', key: 'collected', width: 14, money: true },
  { header: 'العمولة', key: 'commission', width: 14, money: true },
  { header: 'المصروف', key: 'paidOut', width: 14, money: true },
  { header: 'مستحق الآن', key: 'due', width: 14, money: true },
  { header: 'معلّق', key: 'pending', width: 14, money: true },
];

const exportReport = async (req, res) => {
  try {
    const companyId = getCompanyId(req);
    if (!companyId) return res.status(403).json({ success: false, error: 'غير مصرح' });
    const range = readRange(req.query);
    const report = await buildPartnerReport(getSharedPrismaClient(), companyId, range);

    const ExcelJS = require('exceljs');
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('تقرير الشركاء', { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    sheet.columns = COLUMNS.map(({ header, key, width }) => ({ header, key, width }));
    report.rows.forEach((row) => sheet.addRow({ ...row, kindLabel: KIND_LABEL[row.kind] || row.kind }));
    const total = sheet.addRow({ ...report.totals, name: 'الإجمالي' });
    total.font = { bold: true };
    sheet.getRow(1).font = { bold: true };
    COLUMNS.filter((c) => c.money).forEach((c) => {
      sheet.getColumn(c.key).numFmt = '#,##0.00';
    });

    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const filename = `partners_report_${range.fromDay}_${range.toDay}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
    res.send(buffer);
  } catch (error) {
    console.error('[EDU-PARTNERS] report export failed:', error);
    res.status(500).json({ success: false, error: 'حدث خطأ في تصدير تقرير الشركاء' });
  }
};

module.exports = { getSettings, updateSettings, getReport, exportReport, readRange, cairoDayStart };
