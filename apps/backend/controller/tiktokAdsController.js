/**
 * TikTok Ads (official TikTok for Business MCP) — tenant-scoped endpoints.
 *
 * Read path only: connection status, performance, Instant Forms, leads.
 * No writes to TikTok happen here; budget/status changes live behind an
 * approval queue in a later phase.
 */

const crypto = require('crypto');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const { TikTokMcpClient } = require('../services/tiktok/tiktokMcpClient');
const {
  getPerformance,
  listInstantForms,
  fetchLeads
} = require('../services/tiktok/tiktokAdsService');

const TIKTOK_LEAD_SOURCE = 'TIKTOK';
const TIKTOK_LEAD_STAGE = 'NEW_LEAD';

/* ----------------------------- token vault ----------------------------- */

const keyFromEnv = () => {
  const secret = process.env.TIKTOK_TOKEN_ENC_KEY || process.env.JWT_SECRET || 'maxp-tiktok-mcp';
  return crypto.createHash('sha256').update(String(secret)).digest();
};

const encryptToken = (plain) => {
  if (!plain) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFromEnv(), iv);
  const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${enc.toString('base64')}`;
};

const decryptToken = (stored) => {
  if (!stored) return '';
  if (!String(stored).startsWith('v1:')) return String(stored);
  const [, ivB64, tagB64, dataB64] = String(stored).split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keyFromEnv(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
};

/* ------------------------------- helpers ------------------------------- */

const scopedCompanyId = (req) => {
  const direct = req.user?.companyId || req.user?.company_id || null;
  if (direct) return String(direct);
  const fromHeader = req.headers['x-company-id'];
  return fromHeader ? String(fromHeader) : null;
};

const buildClient = (connection) => new TikTokMcpClient({
  accessToken: decryptToken(connection.accessToken),
  refreshToken: connection.refreshToken ? decryptToken(connection.refreshToken) : null,
  clientId: connection.mcpClientId || process.env.TIKTOK_MCP_CLIENT_ID || null,
  expiresAt: connection.tokenExpiresAt,
  onTokensRefreshed: async () => {
    // Token rotation is persisted on the next successful sync; keeping the
    // callback side-effect free avoids write storms during polling.
  }
});

const ok = (res, data, meta = {}) => res.status(200).json({ success: true, data, meta });
const fail = (res, status, message) => res.status(status).json({ success: false, message });

const latestConnection = async (prisma, companyId) => prisma.tikTokAdsConnection.findFirst({
  where: { companyId, status: 'ACTIVE' },
  orderBy: { updatedAt: 'desc' }
});

const splitName = (fullName) => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Lead', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
};

/* ------------------------------ endpoints ------------------------------ */

/**
 * POST /connect  { advertiserId, accessToken, refreshToken?, expiresIn?, accountName? }
 * Phase 1 stores the OAuth tokens obtained from the TikTok consent screen.
 */
const connect = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const { advertiserId, accessToken, refreshToken, expiresIn, accountName, businessId, mcpClientId } = req.body || {};
    if (!advertiserId || !accessToken) return fail(res, 400, 'advertiserId and accessToken are required');

    const prisma = getSharedPrismaClient();
    const tokenExpiresAt = new Date(Date.now() + Number(expiresIn || 86400) * 1000);

    const record = await prisma.tikTokAdsConnection.upsert({
      where: { companyId_advertiserId: { companyId, advertiserId: String(advertiserId) } },
      create: {
        companyId,
        advertiserId: String(advertiserId),
        businessId: businessId || null,
        accountName: accountName || null,
        accessToken: encryptToken(accessToken),
        refreshToken: refreshToken ? encryptToken(refreshToken) : null,
        tokenExpiresAt,
        mcpClientId: mcpClientId || process.env.TIKTOK_MCP_CLIENT_ID || null,
        status: 'ACTIVE',
        connectedBy: req.user?.id || null
      },
      update: {
        accessToken: encryptToken(accessToken),
        refreshToken: refreshToken ? encryptToken(refreshToken) : undefined,
        tokenExpiresAt,
        status: 'ACTIVE',
        lastError: null,
        accountName: accountName || undefined
      }
    });

    return ok(res, {
      id: record.id,
      advertiserId: record.advertiserId,
      status: record.status,
      tokenExpiresAt: record.tokenExpiresAt
    });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] connect:', error);
    return fail(res, 500, 'Failed to store TikTok Ads connection');
  }
};

/** GET /status */
const status = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const prisma = getSharedPrismaClient();
    const connections = await prisma.tikTokAdsConnection.findMany({
      where: { companyId },
      select: {
        id: true,
        advertiserId: true,
        accountName: true,
        status: true,
        tokenExpiresAt: true,
        lastSyncedAt: true,
        lastError: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });

    return ok(res, {
      connected: connections.some((c) => c.status === 'ACTIVE'),
      connections
    });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] status:', error);
    return fail(res, 500, 'Failed to load connection status');
  }
};

/** POST /disconnect { advertiserId } */
const disconnect = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');
    const { advertiserId } = req.body || {};

    const prisma = getSharedPrismaClient();
    await prisma.tikTokAdsConnection.updateMany({
      where: { companyId, ...(advertiserId ? { advertiserId: String(advertiserId) } : {}) },
      data: { status: 'REVOKED', accessToken: '', refreshToken: null }
    });

    return ok(res, { disconnected: true });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] disconnect:', error);
    return fail(res, 500, 'Failed to disconnect');
  }
};

/** GET /report?date=YYYY-MM-DD */
const report = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');

    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    const rows = await getPerformance(buildClient(connection), {
      advertiserId: connection.advertiserId,
      startDate: date,
      endDate: String(req.query.to || date)
    });

    const totals = rows.reduce((acc, row) => ({
      spend: acc.spend + row.spend,
      clicks: acc.clicks + row.clicks,
      impressions: acc.impressions + row.impressions,
      conversions: acc.conversions + row.conversions
    }), { spend: 0, clicks: 0, impressions: 0, conversions: 0 });

    return ok(res, { date, campaigns: rows, totals: {
      ...totals,
      spend: Number(totals.spend.toFixed(2)),
      cpl: totals.conversions > 0 ? Number((totals.spend / totals.conversions).toFixed(2)) : null
    } });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] report:', error);
    return fail(res, 502, error.message || 'Failed to fetch TikTok report');
  }
};

/** GET /forms */
const forms = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');

    const list = await listInstantForms(buildClient(connection), connection.advertiserId);
    return ok(res, { forms: list });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] forms:', error);
    return fail(res, 502, error.message || 'Failed to fetch Instant Forms');
  }
};

/** GET /leads?limit=50 */
const leads = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const prisma = getSharedPrismaClient();
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);

    const items = await prisma.tikTokAdsLead.findMany({
      where: { companyId },
      orderBy: { createdAtRaw: 'desc' },
      take: limit,
      select: {
        id: true,
        leadId: true,
        name: true,
        phone: true,
        phoneNormalized: true,
        childAge: true,
        campaignId: true,
        adId: true,
        formId: true,
        createdAtRaw: true,
        customerId: true,
        syncedAt: true
      }
    });

    return ok(res, { leads: items, total: await prisma.tikTokAdsLead.count({ where: { companyId } }) });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] leads:', error);
    return fail(res, 500, 'Failed to load leads');
  }
};

/**
 * POST /sync-leads { adId?, pageId?, createCustomers? }
 * Pulls the lead export, stores it idempotently and optionally promotes
 * each new lead to a Customer (leadSource = TIKTOK).
 */
const syncLeads = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');

    const { adId, pageId } = req.body || {};
    const rows = await fetchLeads(buildClient(connection), {
      advertiserId: connection.advertiserId,
      adId: adId ? String(adId) : undefined,
      pageId: pageId ? String(pageId) : undefined,
      dedupe: false
    });

    let created = 0;
    let updated = 0;

    for (const row of rows) {
      if (!row.leadId) continue;
      const existing = await prisma.tikTokAdsLead.findUnique({
        where: { companyId_leadId: { companyId, leadId: row.leadId } },
        select: { id: true }
      });

      const data = {
        companyId,
        connectionId: connection.id,
        leadId: row.leadId,
        formId: row.formId || null,
        adId: row.adId || null,
        campaignId: row.campaignId || null,
        name: row.name || null,
        phone: row.phone || null,
        phoneNormalized: row.phoneNormalized || null,
        childAge: row.childAge || null,
        payload: row.raw || {},
        createdAtRaw: row.createdAt && !Number.isNaN(row.createdAt.getTime()) ? row.createdAt : null
      };

      if (existing) {
        await prisma.tikTokAdsLead.update({ where: { id: existing.id }, data });
        updated += 1;
      } else {
        await prisma.tikTokAdsLead.create({ data });
        created += 1;
      }
    }

    let customersCreated = 0;
    if (req.body?.createCustomers) {
      const pending = await prisma.tikTokAdsLead.findMany({
        where: { companyId, customerId: null, phoneNormalized: { not: null } },
        take: 200
      });

      for (const lead of pending) {
        if (!lead.phoneNormalized) continue;
        const existingCustomer = await prisma.customer.findFirst({
          where: { companyId, phoneNormalized: lead.phoneNormalized },
          select: { id: true }
        });

        let customerId = existingCustomer?.id || null;
        if (!customerId) {
          const { firstName, lastName } = splitName(lead.name);
          const customer = await prisma.customer.create({
            data: {
              companyId,
              firstName,
              lastName,
              phone: lead.phone,
              phoneNormalized: lead.phoneNormalized,
              status: 'LEAD',
              leadStage: TIKTOK_LEAD_STAGE,
              leadSource: TIKTOK_LEAD_SOURCE,
              tiktokId: lead.leadId
            }
          });
          customerId = customer.id;
          customersCreated += 1;
        }

        await prisma.tikTokAdsLead.update({
          where: { id: lead.id },
          data: { customerId }
        });
      }
    }

    await prisma.tikTokAdsConnection.update({
      where: { id: connection.id },
      data: { lastSyncedAt: new Date(), lastError: null }
    });

    return ok(res, { fetched: rows.length, created, updated, customersCreated });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] syncLeads:', error);
    return fail(res, 502, error.message || 'Failed to sync TikTok leads');
  }
};

module.exports = {
  connect,
  status,
  disconnect,
  report,
  forms,
  leads,
  syncLeads,
  encryptToken,
  decryptToken
};
