/**
 * Unified Company Connectors Hub service (Google Sheets, Drive, Calendar, Email, Remote MCP).
 * Credentials & settings are strictly scoped per company in PostgreSQL — never stored on client machines.
 */
const crypto = require('crypto');
const { getSharedPrismaClient } = require('./sharedDatabase');
const { assertSafeOutboundUrl } = require('../utils/safeOutboundUrl');
const { prepareSmtpConfig } = require('./companyEmailService');

const SUPPORTED_PROVIDERS = new Set([
  'google_sheets',
  'google_drive',
  'google_calendar',
  'google_ads',
  'email_inbound',
  'email_smtp',
  'remote_mcp',
]);

let ensurePromise = null;

async function ensureTables() {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      const prisma = getSharedPrismaClient();
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS public.agent_company_connections (
          id TEXT PRIMARY KEY,
          "companyId" TEXT NOT NULL,
          provider TEXT NOT NULL,
          label TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'connected',
          config JSONB NOT NULL DEFAULT '{}'::jsonb,
          enabled BOOLEAN NOT NULL DEFAULT TRUE,
          "createdBy" TEXT,
          "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
          "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS agent_company_connections_company_idx
          ON public.agent_company_connections ("companyId", provider);
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}

/** Never leak secrets back to clients; keep safe display fields only. */
function redactConfig(config) {
  if (!config || typeof config !== 'object') return {};
  const safe = {};
  for (const [k, v] of Object.entries(config)) {
    if (/password|secret|token|api_?key|pass/i.test(k)) {
      safe[k] = v ? '••••••' : '';
    } else {
      safe[k] = v;
    }
  }
  return safe;
}

async function listConnections(companyId) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const rows = await prisma.$queryRawUnsafe(
    `SELECT id, "companyId", provider, label, status, config, enabled, "createdAt", "updatedAt"
     FROM public.agent_company_connections
     WHERE "companyId" = $1
     ORDER BY "createdAt" DESC`,
    String(companyId),
  );
  return rows.map((row) => ({
    ...row,
    config: redactConfig(row.config),
  }));
}

async function upsertConnection(companyId, input = {}) {
  await ensureTables();
  const provider = String(input.provider || '').trim().toLowerCase();
  if (!SUPPORTED_PROVIDERS.has(provider)) {
    const err = new Error('نوع الاتصال غير مدعوم');
    err.statusCode = 400;
    throw err;
  }
  const label = String(input.label || provider).trim().slice(0, 120);
  const config = input.config && typeof input.config === 'object' ? input.config : {};
  if (provider === 'google_sheets' && !String(config.sheetUrl || config.spreadsheetId || '').trim()) {
    const err = new Error('أدخل رابط Google Sheet أو معرف الشيت');
    err.statusCode = 400;
    throw err;
  }
  if (provider === 'google_drive' && !String(config.folderUrl || config.folderId || '').trim()) {
    const err = new Error('أدخل رابط أو معرف مجلد Google Drive المصرح به');
    err.statusCode = 400;
    throw err;
  }
  if (provider === 'remote_mcp') {
    const url = String(config.url || '').trim();
    await assertSafeOutboundUrl(url, { checkDns: false });
  }
  if (provider === 'email_smtp') {
    return replaceMailbox(companyId, { label, config: await prepareSmtpConfig(config), createdBy: input.createdBy });
  }

  const prisma = getSharedPrismaClient();
  const id = input.id ? String(input.id) : `conn_${crypto.randomBytes(6).toString('hex')}`;
  const enabled = input.enabled !== false;

  if (input.id) {
    await prisma.$executeRawUnsafe(
      `UPDATE public.agent_company_connections
       SET label = $3, config = $4::jsonb, enabled = $5, "updatedAt" = CURRENT_TIMESTAMP
       WHERE id = $1 AND "companyId" = $2`,
      id,
      String(companyId),
      label,
      JSON.stringify(config),
      enabled,
    );
  } else {
    await prisma.$executeRawUnsafe(
      `INSERT INTO public.agent_company_connections (id, "companyId", provider, label, status, config, enabled, "createdBy")
       VALUES ($1, $2, $3, $4, 'connected', $5::jsonb, $6, $7)`,
      id,
      String(companyId),
      provider,
      label,
      JSON.stringify(config),
      enabled,
      input.createdBy ? String(input.createdBy) : null,
    );
  }
  return { id, companyId: String(companyId), provider, label, status: 'connected', config: redactConfig(config), enabled };
}

/** A company sends from one mailbox: linking another takes the place of the last one. */
async function replaceMailbox(companyId, { label, config, createdBy = null }) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const id = `conn_${crypto.randomBytes(6).toString('hex')}`;
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(
      `DELETE FROM public.agent_company_connections WHERE "companyId" = $1 AND provider = 'email_smtp'`,
      String(companyId),
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO public.agent_company_connections (id, "companyId", provider, label, status, config, enabled, "createdBy")
       VALUES ($1, $2, 'email_smtp', $3, 'connected', $4::jsonb, TRUE, $5)`,
      id,
      String(companyId),
      label,
      JSON.stringify(config),
      createdBy ? String(createdBy) : null,
    );
  });
  return { id, companyId: String(companyId), provider: 'email_smtp', label, status: 'connected', config: redactConfig(config), enabled: true };
}

async function deleteConnection(companyId, id) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  const count = await prisma.$executeRawUnsafe(
    `DELETE FROM public.agent_company_connections WHERE id = $1 AND "companyId" = $2`,
    String(id),
    String(companyId),
  );
  return count > 0;
}

/** Returns unredacted company-scoped connection configs for server-side tool execution only. */
async function listConnectionsRaw(companyId, provider = null) {
  await ensureTables();
  const prisma = getSharedPrismaClient();
  if (provider) {
    return prisma.$queryRawUnsafe(
      `SELECT id, "companyId", provider, label, status, config, enabled
       FROM public.agent_company_connections
       WHERE "companyId" = $1 AND provider = $2 AND enabled = TRUE
       ORDER BY "updatedAt" DESC`,
      String(companyId),
      String(provider),
    );
  }
  return prisma.$queryRawUnsafe(
    `SELECT id, "companyId", provider, label, status, config, enabled
     FROM public.agent_company_connections
     WHERE "companyId" = $1 AND enabled = TRUE
     ORDER BY "updatedAt" DESC`,
    String(companyId),
  );
}

module.exports = {
  SUPPORTED_PROVIDERS,
  listConnections,
  listConnectionsRaw,
  upsertConnection,
  replaceMailbox,
  deleteConnection,
};
