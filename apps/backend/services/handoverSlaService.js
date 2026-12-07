/**
 * @module handoverSlaService
 * @description Bumps a human escalation when nobody picked up the conversation
 * within the tenant's configured SLA (company.settings.handover.slaMinutes).
 *
 * The flag itself is written by AGENT_HUMAN_ESCALATION on
 * `conversation.metadata` (needsHumanReview + needsHumanAt). This sweep re-sends
 * the alert once per conversation and stamps `slaBumpedAt` so it never spams.
 */

const { getSharedPrismaClient } = require('./sharedDatabase');
const { normalizeHandoverSettings, parseCompanySettings } = require('./handoverSettingsService');

const OVERDUE_FLAG_QUERY = `
  SELECT id, "assignedUserId", metadata
  FROM conversations
  WHERE "companyId" = $1
    AND metadata IS NOT NULL
    AND (metadata::jsonb ->> 'needsHumanReview') = 'true'
    AND (metadata::jsonb ->> 'needsHumanAt') IS NOT NULL
    AND (metadata::jsonb ->> 'slaBumpedAt') IS NULL
  LIMIT $2
`;

function parseMetadata(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isSlaBreached(meta, nowMs, slaMinutes) {
  if (!meta || meta.needsHumanReview !== true) return false;
  if (meta.slaBumpedAt) return false;
  const flaggedAt = Date.parse(meta.needsHumanAt || '');
  if (!Number.isFinite(flaggedAt)) return false;
  const sla = Number(slaMinutes);
  if (!Number.isFinite(sla) || sla <= 0) return false;
  return nowMs - flaggedAt >= sla * 60 * 1000;
}

function stampBumped(meta, nowIso) {
  return JSON.stringify({ ...meta, slaBumpedAt: nowIso });
}

async function loadFlaggedConversations(companyId, prisma, limit) {
  if (typeof prisma.$queryRawUnsafe === 'function') {
    try {
      return await prisma.$queryRawUnsafe(OVERDUE_FLAG_QUERY, companyId, limit);
    } catch (error) {
      console.warn('[HANDOVER-SLA] jsonb flag query failed, skipping company:', error.message);
      return [];
    }
  }
  return [];
}

/**
 * @returns {Promise<{scanned:number, breached:number, notified:number, companies:number, results:Array}>}
 */
async function runHandoverSlaSweep({ prisma: prismaOverride = null, now = Date.now(), limit = 200, escalate = null } = {}) {
  const prisma = prismaOverride || getSharedPrismaClient();
  const escalation = escalate || require('./escalationService').escalate;
  const summary = { scanned: 0, breached: 0, notified: 0, companies: 0, results: [] };
  const nowIso = new Date(now).toISOString();

  let companies = [];
  try {
    companies = await prisma.company.findMany({
      where: { isActive: true },
      select: { id: true, settings: true },
    });
  } catch (error) {
    console.warn('[HANDOVER-SLA] company lookup failed:', error.message);
    return summary;
  }

  for (const company of companies || []) {
    const settings = normalizeHandoverSettings(parseCompanySettings(company.settings).handover);
    if (!settings.enabled) continue;
    summary.companies += 1;

    const rows = await loadFlaggedConversations(company.id, prisma, limit);
    summary.scanned += rows.length;

    for (const row of rows) {
      const meta = parseMetadata(row.metadata);
      if (!isSlaBreached(meta, now, settings.slaMinutes)) continue;
      summary.breached += 1;

      // Stamp first: a notification failure must not cause an infinite re-send loop.
      try {
        await prisma.conversation.update({
          where: { id: row.id },
          data: { metadata: stampBumped(meta, nowIso) },
        });
      } catch (error) {
        console.warn('[HANDOVER-SLA] stamp failed for', row.id, error.message);
        continue;
      }

      try {
        const result = await escalation({
          companyId: company.id,
          conversationId: row.id,
          reason: `تجاوزت المهلة (${settings.slaMinutes} دقيقة) ومحدش رد`,
          assignedUserId: row.assignedUserId || null,
          source: 'sla',
          isBump: true,
          prisma,
          now,
        });
        if (result?.notified) summary.notified += 1;
        summary.results.push({ conversationId: row.id, ok: Boolean(result?.ok), duplicate: Boolean(result?.duplicate) });
      } catch (error) {
        console.warn('[HANDOVER-SLA] notify failed for', row.id, error.message);
        summary.results.push({ conversationId: row.id, ok: false, error: error.message });
      }
    }
  }

  return summary;
}

module.exports = {
  OVERDUE_FLAG_QUERY,
  parseMetadata,
  isSlaBreached,
  stampBumped,
  runHandoverSlaSweep,
};
