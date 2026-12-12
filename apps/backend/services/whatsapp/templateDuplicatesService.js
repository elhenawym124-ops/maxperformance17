/**
 * 🔎 تقرير وتنظيف صفوف القوالب المكررة (Read-Only افتراضيًا).
 *
 * الخلفية: `seedDefaultOrderTemplates` كان بيعمل صف جديد كل مرة الصفحة تفتح
 * (اتصلح)، لكن الصفوف القديمة لسه موجودة وبتظهر في الواجهة وبتنافس على الاختيار.
 *
 * قاعدة الأمان: بنعطّل (مش بنحذف) الصفوف الزيادة **جوه مجموعة متطابقة** فقط —
 * نفس metaTemplateName + نفس المحتوى بعد التطبيع + نفس خريطة المتغيرات.
 * الصفوف اللي بتختلف (نص/متغيرات مختلفة) بتظهر في التقرير ومابتتعطلش تلقائيًا،
 * لأن تعطيلها ممكن يغيّر القالب اللي بيتحقق منه أو يسبب تعارض متغيرات.
 *
 * الحذف ممنوع: سجل الرسايل القديمة (whatsappNotificationLogs.templateId) بيفضل مرجعه.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');

const ROW_SELECT = {
  id: true,
  name: true,
  eventType: true,
  channel: true,
  metaTemplateName: true,
  metaTemplateStatus: true,
  metaTemplateId: true,
  isActive: true,
  isDefault: true,
  content: true,
  variables: true,
  updatedAt: true,
  createdAt: true
};

function normalizeContent(content) {
  return String(content || '').replace(/\s+/g, ' ').trim();
}

/**
 * ترتيب المتغيرات بعد التطبيع (الموضع + الاسم) — عشان JSON مختلف في التنسيق
 * (مسافات/ترتيب المفاتيح) مايتعاملش كإنه مختلف.
 */
function normalizeVariables(rawVariables) {
  let parsed = rawVariables;
  if (typeof rawVariables === 'string') {
    try {
      parsed = JSON.parse(rawVariables);
    } catch (_) {
      return 'invalid';
    }
  }
  if (!Array.isArray(parsed)) return 'none';
  return parsed
    .map((v, index) => {
      const position = Number(v && v.position) || index + 1;
      const name = String((v && v.name) || '').trim();
      return `${position}:${name}`;
    })
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .join('|');
}

/**
 * توقيع التطابق: نفس التوقيع = نفس السلوك تمامًا لو اتبعت للمرسل.
 */
function buildRowSignature(row) {
  const meta = String(row.metaTemplateName || 'REGULAR');
  return `${meta}::${normalizeContent(row.content)}::${normalizeVariables(row.variables)}`;
}

function rankRows(rows) {
  return [...rows].sort((a, b) => {
    if (Boolean(b.isDefault) !== Boolean(a.isDefault)) return Boolean(b.isDefault) ? 1 : -1;
    const aTime = new Date(a.updatedAt || a.createdAt || 0).getTime();
    const bTime = new Date(b.updatedAt || b.createdAt || 0).getTime();
    if (bTime !== aTime) return bTime - aTime;
    return String(a.id).localeCompare(String(b.id));
  });
}

/**
 * يبني تقرير التكرار لمجموعة صفوف (دالة نقية — قابلة للاختبار).
 * @returns {{ events: object[], summary: object }}
 */
function buildDuplicatesReport(rows) {
  const byEvent = new Map();
  for (const row of rows) {
    if (!row || !row.eventType) continue;
    if (!byEvent.has(row.eventType)) byEvent.set(row.eventType, []);
    byEvent.get(row.eventType).push(row);
  }

  const events = [];
  let duplicateRowsTotal = 0;
  let eventsWithDuplicates = 0;
  let identicalGroupsTotal = 0;
  let divergentGroupsTotal = 0;

  for (const [eventType, eventRows] of [...byEvent.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (eventRows.length < 2) continue;

    const activeRows = eventRows.filter((r) => r.isActive !== false);
    if (activeRows.length < 2) continue;

    const groups = new Map();
    for (const row of activeRows) {
      const signature = buildRowSignature(row);
      if (!groups.has(signature)) groups.set(signature, []);
      groups.get(signature).push(row);
    }

    const identicalGroups = [];
    const divergentGroups = [];
    for (const [signature, groupRows] of groups.entries()) {
      const ranked = rankRows(groupRows);
      const entry = {
        keep: ranked[0].id,
        keepName: ranked[0].name,
        metaTemplateName: ranked[0].metaTemplateName || null,
        count: ranked.length,
        rows: ranked.map((r) => ({
          id: r.id,
          name: r.name,
          metaTemplateName: r.metaTemplateName || null,
          metaTemplateStatus: r.metaTemplateStatus || null,
          channel: r.channel || null,
          variableCount: normalizeVariables(r.variables).split('|').filter(Boolean).length,
          updatedAt: r.updatedAt,
          isDefault: Boolean(r.isDefault)
        }))
      };
      if (ranked.length > 1) {
        identicalGroups.push(entry);
        identicalGroupsTotal++;
        duplicateRowsTotal += ranked.length - 1;
      } else {
        divergentGroups.push(entry);
      }
    }

    const hasIdenticalDuplicates = identicalGroups.length > 0;
    const hasDivergentAlternates = divergentGroups.length > 1;
    if (hasDivergentAlternates) divergentGroupsTotal++;
    if (!hasIdenticalDuplicates && !hasDivergentAlternates) continue;
    if (hasIdenticalDuplicates) {
      eventsWithDuplicates++;
    }

    events.push({
      eventType,
      activeRows: activeRows.length,
      duplicateRows: identicalGroups.reduce((sum, g) => sum + g.count - 1, 0),
      identicalGroups,
      divergentRows: divergentGroups.flatMap((g) => g.rows)
    });
  }

  return {
    summary: {
      eventsWithDuplicates,
      identicalGroups: identicalGroupsTotal,
      duplicateRows: duplicateRowsTotal,
      eventsWithDivergentRows: divergentGroupsTotal
    },
    events
  };
}

/**
 * الصفوف الآمنة للتعطيل: كل الصفوف في مجموعة متطابقة عدا الصف الأعلى ترتيبًا.
 */
function collectIdenticalDuplicates(rows) {
  const report = buildDuplicatesReport(rows);
  const toDeactivate = [];
  for (const event of report.events) {
    for (const group of event.identicalGroups) {
      for (const row of group.rows) {
        if (row.id !== group.keep) {
          toDeactivate.push({ id: row.id, eventType: event.eventType, keep: group.keep });
        }
      }
    }
  }
  return { report, toDeactivate };
}

async function loadActiveTemplates(companyId, prisma = getSharedPrismaClient()) {
  return prisma.whatsAppNotificationTemplate.findMany({
    where: { companyId, isActive: true },
    select: ROW_SELECT
  });
}

async function buildCompanyDuplicatesReport(companyId, prisma = getSharedPrismaClient()) {
  const rows = await loadActiveTemplates(companyId, prisma);
  return buildDuplicatesReport(rows);
}

/**
 * تعطيل الصفوف المكررة المتطابقة. dryRun افتراضيًا.
 */
async function cleanupCompanyDuplicateTemplates(companyId, { apply = false, prisma = getSharedPrismaClient() } = {}) {
  const rows = await loadActiveTemplates(companyId, prisma);
  const { report, toDeactivate } = collectIdenticalDuplicates(rows);

  if (!toDeactivate.length) {
    return { dryRun: !apply, applied: 0, report, toDeactivate: [] };
  }

  if (!apply) {
    return { dryRun: true, applied: 0, report, toDeactivate };
  }

  const ids = toDeactivate.map((row) => row.id);
  const result = await prisma.whatsAppNotificationTemplate.updateMany({
    where: { companyId, id: { in: ids }, isActive: true },
    data: { isActive: false }
  });

  console.log(
    `🧹 [TEMPLATE-DEDUPE] company=${companyId} deactivated=${result?.count || 0} rows=${ids.slice(0, 10).join(',')}${ids.length > 10 ? '…' : ''}`
  );

  return { dryRun: false, applied: result?.count || 0, report, toDeactivate };
}

module.exports = {
  buildRowSignature,
  normalizeVariables,
  buildDuplicatesReport,
  collectIdenticalDuplicates,
  buildCompanyDuplicatesReport,
  cleanupCompanyDuplicateTemplates
};
