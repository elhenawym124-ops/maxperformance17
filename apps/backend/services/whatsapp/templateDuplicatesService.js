/**
 * ðŸ”Ž ØªÙ‚Ø±ÙŠØ± ÙˆØªÙ†Ø¸ÙŠÙ ØµÙÙˆÙ Ø§Ù„Ù‚ÙˆØ§Ù„Ø¨ Ø§Ù„Ù…ÙƒØ±Ø±Ø© (Read-Only Ø§ÙØªØ±Ø§Ø¶ÙŠÙ‹Ø§).
 *
 * Ø§Ù„Ø®Ù„ÙÙŠØ©: `seedDefaultOrderTemplates` ÙƒØ§Ù† Ø¨ÙŠØ¹Ù…Ù„ ØµÙ Ø¬Ø¯ÙŠØ¯ ÙƒÙ„ Ù…Ø±Ø© Ø§Ù„ØµÙØ­Ø© ØªÙØªØ­
 * (Ø§ØªØµÙ„Ø­)ØŒ Ù„ÙƒÙ† Ø§Ù„ØµÙÙˆÙ Ø§Ù„Ù‚Ø¯ÙŠÙ…Ø© Ù„Ø³Ù‡ Ù…ÙˆØ¬ÙˆØ¯Ø© ÙˆØ¨ØªØ¸Ù‡Ø± ÙÙŠ Ø§Ù„ÙˆØ§Ø¬Ù‡Ø© ÙˆØ¨ØªÙ†Ø§ÙØ³ Ø¹Ù„Ù‰ Ø§Ù„Ø§Ø®ØªÙŠØ§Ø±.
 *
 * Ù‚Ø§Ø¹Ø¯Ø© Ø§Ù„Ø£Ù…Ø§Ù†: Ø¨Ù†Ø¹Ø·Ù‘Ù„ (Ù…Ø´ Ø¨Ù†Ø­Ø°Ù) Ø§Ù„ØµÙÙˆÙ Ø§Ù„Ø²ÙŠØ§Ø¯Ø© **Ø¬ÙˆÙ‡ Ù…Ø¬Ù…ÙˆØ¹Ø© Ù…ØªØ·Ø§Ø¨Ù‚Ø©** ÙÙ‚Ø· â€”
 * Ù†ÙØ³ metaTemplateName + Ù†ÙØ³ Ø§Ù„Ù…Ø­ØªÙˆÙ‰ Ø¨Ø¹Ø¯ Ø§Ù„ØªØ·Ø¨ÙŠØ¹ + Ù†ÙØ³ Ø®Ø±ÙŠØ·Ø© Ø§Ù„Ù…ØªØºÙŠØ±Ø§Øª.
 * Ø§Ù„ØµÙÙˆÙ Ø§Ù„Ù„ÙŠ Ø¨ØªØ®ØªÙ„Ù (Ù†Øµ/Ù…ØªØºÙŠØ±Ø§Øª Ù…Ø®ØªÙ„ÙØ©) Ø¨ØªØ¸Ù‡Ø± ÙÙŠ Ø§Ù„ØªÙ‚Ø±ÙŠØ± ÙˆÙ…Ø§Ø¨ØªØªØ¹Ø·Ù„Ø´ ØªÙ„Ù‚Ø§Ø¦ÙŠÙ‹Ø§ØŒ
 * Ù„Ø£Ù† ØªØ¹Ø·ÙŠÙ„Ù‡Ø§ Ù…Ù…ÙƒÙ† ÙŠØºÙŠÙ‘Ø± Ø§Ù„Ù‚Ø§Ù„Ø¨ Ø§Ù„Ù„ÙŠ Ø¨ÙŠØªØ­Ù‚Ù‚ Ù…Ù†Ù‡ Ø£Ùˆ ÙŠØ³Ø¨Ø¨ ØªØ¹Ø§Ø±Ø¶ Ù…ØªØºÙŠØ±Ø§Øª.
 *
 * Ø§Ù„Ø­Ø°Ù Ù…Ù…Ù†ÙˆØ¹: Ø³Ø¬Ù„ Ø§Ù„Ø±Ø³Ø§ÙŠÙ„ Ø§Ù„Ù‚Ø¯ÙŠÙ…Ø© (whatsappNotificationLogs.templateId) Ø¨ÙŠÙØ¶Ù„ Ù…Ø±Ø¬Ø¹Ù‡.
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
 * ØªØ±ØªÙŠØ¨ Ø§Ù„Ù…ØªØºÙŠØ±Ø§Øª Ø¨Ø¹Ø¯ Ø§Ù„ØªØ·Ø¨ÙŠØ¹ (Ø§Ù„Ù…ÙˆØ¶Ø¹ + Ø§Ù„Ø§Ø³Ù…) â€” Ø¹Ø´Ø§Ù† JSON Ù…Ø®ØªÙ„Ù ÙÙŠ Ø§Ù„ØªÙ†Ø³ÙŠÙ‚
 * (Ù…Ø³Ø§ÙØ§Øª/ØªØ±ØªÙŠØ¨ Ø§Ù„Ù…ÙØ§ØªÙŠØ­) Ù…Ø§ÙŠØªØ¹Ø§Ù…Ù„Ø´ ÙƒØ¥Ù†Ù‡ Ù…Ø®ØªÙ„Ù.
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
 * ØªÙˆÙ‚ÙŠØ¹ Ø§Ù„ØªØ·Ø§Ø¨Ù‚: Ù†ÙØ³ Ø§Ù„ØªÙˆÙ‚ÙŠØ¹ = Ù†ÙØ³ Ø§Ù„Ø³Ù„ÙˆÙƒ ØªÙ…Ø§Ù…Ù‹Ø§ Ù„Ùˆ Ø§ØªØ¨Ø¹Øª Ù„Ù„Ù…Ø±Ø³Ù„.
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
 * ÙŠØ¨Ù†ÙŠ ØªÙ‚Ø±ÙŠØ± Ø§Ù„ØªÙƒØ±Ø§Ø± Ù„Ù…Ø¬Ù…ÙˆØ¹Ø© ØµÙÙˆÙ (Ø¯Ø§Ù„Ø© Ù†Ù‚ÙŠØ© â€” Ù‚Ø§Ø¨Ù„Ø© Ù„Ù„Ø§Ø®ØªØ¨Ø§Ø±).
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
 * Ø§Ù„ØµÙÙˆÙ Ø§Ù„Ø¢Ù…Ù†Ø© Ù„Ù„ØªØ¹Ø·ÙŠÙ„: ÙƒÙ„ Ø§Ù„ØµÙÙˆÙ ÙÙŠ Ù…Ø¬Ù…ÙˆØ¹Ø© Ù…ØªØ·Ø§Ø¨Ù‚Ø© Ø¹Ø¯Ø§ Ø§Ù„ØµÙ Ø§Ù„Ø£Ø¹Ù„Ù‰ ØªØ±ØªÙŠØ¨Ù‹Ø§.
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
 * ØªØ¹Ø·ÙŠÙ„ Ø§Ù„ØµÙÙˆÙ Ø§Ù„Ù…ÙƒØ±Ø±Ø© Ø§Ù„Ù…ØªØ·Ø§Ø¨Ù‚Ø©. dryRun Ø§ÙØªØ±Ø§Ø¶ÙŠÙ‹Ø§.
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
    `ðŸ§¹ [TEMPLATE-DEDUPE] company=${companyId} deactivated=${result?.count || 0} rows=${ids.slice(0, 10).join(',')}${ids.length > 10 ? 'â€¦' : ''}`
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
