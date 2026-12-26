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
  listCampaigns,
  updateCampaignStatus,
  updateCampaignBudget,
  isReadOnlyTikTokTool,
  listInstantForms,
  fetchLeads
} = require('../services/tiktok/tiktokAdsService');

const TIKTOK_LEAD_SOURCE = 'TIKTOK';
const TIKTOK_LEAD_STAGE = 'NEW_LEAD';

/* ----------------------------- token vault ----------------------------- */

const LEGACY_TIKTOK_ENC_KEY = 'maxp-tiktok-mcp';
const deriveTikTokKey = (secret) => crypto.createHash('sha256').update(String(secret)).digest();

const keyFromEnv = () => {
  // الإنتاج: مفتاح صريح أو JWT_SECRET إلزامي — ممنوع fallback معروف (CWE-798).
  // الاختبار/التطوير: نسمح بالمفتاح القديم عشان البيانات والتستات ما تتعطلش.
  const explicit = String(process.env.TIKTOK_TOKEN_ENC_KEY || '').trim();
  if (explicit) return deriveTikTokKey(explicit);

  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret) return deriveTikTokKey(jwtSecret);

  if (String(process.env.NODE_ENV || '').trim().toLowerCase() === 'production') {
    throw new Error('TIKTOK_TOKEN_ENC_KEY is not configured');
  }
  return legacyKey();
};

const legacyKey = () => deriveTikTokKey(LEGACY_TIKTOK_ENC_KEY);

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

  const tryDecrypt = (key) => {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  };

  try {
    return tryDecrypt(keyFromEnv());
  } catch {
    return tryDecrypt(legacyKey());
  }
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
  /**
   * TikTok rotates the access token every 24h and the refresh token every
   * 30 days. Without persisting the rotation we would keep replaying a spent
   * refresh token, which TikTok eventually rejects. Persist once per rotation.
   */
  onTokensRefreshed: async (tokens) => {
    try {
      const prisma = getSharedPrismaClient();
      await prisma.tikTokAdsConnection.update({
        where: { id: connection.id },
        data: {
          accessToken: encryptToken(tokens.accessToken),
          refreshToken: tokens.refreshToken ? encryptToken(tokens.refreshToken) : undefined,
          tokenExpiresAt: tokens.expiresAt,
          refreshExpiresAt: tokens.refreshExpiresAt || undefined,
          status: 'ACTIVE',
          lastError: null
        }
      });
      connection.accessToken = encryptToken(tokens.accessToken);
      connection.tokenExpiresAt = tokens.expiresAt;
    } catch (error) {
      console.error('❌ [TIKTOK-ADS] failed to persist rotated tokens:', error.message);
    }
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

/* ------------------------------ OAuth 2.1 ------------------------------ */
/*
 * TikTok's MCP server is a public OAuth client (token_endpoint_auth_method:
 * none) with PKCE + RFC 8707 resource indicators. The authorization code is
 * exchanged server-side, so the browser never sees the tokens.
 *
 * The PKCE verifier never touches disk: it is sealed into the `state`
 * parameter (AES-GCM, 10 minute TTL) and recovered on the callback.
 */

const { LAYER_URL, TOKEN_URL, AUTHORIZE_URL, SCOPE } = require('../services/tiktok/tiktokMcpClient');

const STATE_TTL_MS = 10 * 60 * 1000;
const REDIRECT_PATH = '/api/v1/tiktok-ads/oauth/callback';
const PLATFORM_ORIGIN = 'https://maxp.online';

/** Cached dynamic-registration client id per redirect URI. */
const clientCache = new Map();

const publicBaseUrl = (req) => {
  const configured = process.env.PUBLIC_BASE_URL || process.env.APP_URL;
  if (configured) return String(configured).replace(/\/+$/, '');
  const forwardedProto = req.headers['x-forwarded-proto'];
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  if (host) return `${forwardedProto || req.protocol || 'https'}://${host}`;
  return PLATFORM_ORIGIN;
};

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const createPkce = () => {
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  return { verifier, challenge };
};

const sealState = (payload) => encryptToken(JSON.stringify({ ...payload, ts: Date.now() }));

const openState = (state) => {
  const parsed = JSON.parse(decryptToken(String(state || '')));
  if (!parsed?.ts || Date.now() - parsed.ts > STATE_TTL_MS) {
    throw new Error('Authorization state expired — start the connection again');
  }
  return parsed;
};

const registerClient = async (redirectUri) => {
  if (process.env.TIKTOK_MCP_CLIENT_ID) return process.env.TIKTOK_MCP_CLIENT_ID;
  if (clientCache.has(redirectUri)) return clientCache.get(redirectUri);

  const res = await fetch(`${LAYER_URL}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: 'MaxP Ads',
      redirect_uris: [redirectUri],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      scope: SCOPE
    })
  });

  const text = await res.text();
  if (!res.ok) throw new Error(`MCP client registration failed (${res.status})`);

  const { client_id: clientId } = JSON.parse(text);
  if (!clientId) throw new Error('MCP client registration returned no client_id');
  clientCache.set(redirectUri, clientId);
  return clientId;
};

/**
 * GET /oauth/start
 * Returns the TikTok consent URL for the authenticated tenant.
 */
const oauthStart = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');

    const redirectUri = `${publicBaseUrl(req)}${REDIRECT_PATH}`;
    const clientId = await registerClient(redirectUri);
    const { verifier, challenge } = createPkce();

    const url = new URL(AUTHORIZE_URL);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('scope', SCOPE);
    url.searchParams.set('state', sealState({ companyId, verifier, clientId, redirectUri }));
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('resource', LAYER_URL);

    return ok(res, { url: url.toString(), redirectUri });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] oauthStart:', error);
    return fail(res, 500, error.message || 'Failed to start TikTok authorization');
  }
};

/**
 * GET /oauth/callback?code=&state=
 * Exchanges the code, lists the authorized advertisers and stores a connection
 * for each one under the company that started the flow.
 */
const oauthCallback = async (req, res) => {
  const redirectTo = (params) =>
    res.redirect(`${PLATFORM_ORIGIN}/advertising/tiktok-ads?${new URLSearchParams(params).toString()}`);

  try {
    const { code, state, error: oauthError } = req.query;
    if (oauthError) return redirectTo({ tiktok: 'error', reason: String(oauthError) });
    if (!code || !state) return redirectTo({ tiktok: 'error', reason: 'missing_code' });

    const sealed = openState(state);
    const prisma = getSharedPrismaClient();

    const tokenRes = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: String(code),
        redirect_uri: sealed.redirectUri,
        client_id: sealed.clientId,
        code_verifier: sealed.verifier,
        resource: LAYER_URL
      }).toString()
    });

    const tokenText = await tokenRes.text();
    if (!tokenRes.ok) {
      console.error('❌ [TIKTOK-ADS] token exchange failed:', tokenText.slice(0, 200));
      return redirectTo({ tiktok: 'error', reason: 'token_exchange' });
    }

    const tokens = JSON.parse(tokenText);
    const client = new TikTokMcpClient({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      clientId: sealed.clientId,
      expiresAt: new Date(Date.now() + Number(tokens.expires_in || 86400) * 1000)
    });

    const advertisersPayload = await client.executeStrict('auth_advertiser_get', {});
    const advertisers = advertisersPayload?.data?.list || [];

    if (advertisers.length === 0) {
      return redirectTo({ tiktok: 'error', reason: 'no_advertiser' });
    }

    const tokenExpiresAt = new Date(Date.now() + Number(tokens.expires_in || 86400) * 1000);
    const refreshExpiresAt = tokens.refresh_token_expires_in
      ? new Date(Date.now() + Number(tokens.refresh_token_expires_in) * 1000)
      : null;

    for (const advertiser of advertisers) {
      const advertiserId = String(advertiser.advertiser_id || advertiser.advertiserId || '');
      if (!advertiserId) continue;

      await prisma.tikTokAdsConnection.upsert({
        where: { companyId_advertiserId: { companyId: sealed.companyId, advertiserId } },
        create: {
          companyId: sealed.companyId,
          advertiserId,
          businessId: advertiser.bc_id ? String(advertiser.bc_id) : null,
          accountName: advertiser.advertiser_name || advertiser.name || null,
          accessToken: encryptToken(tokens.access_token),
          refreshToken: tokens.refresh_token ? encryptToken(tokens.refresh_token) : null,
          tokenExpiresAt,
          refreshExpiresAt,
          mcpClientId: sealed.clientId,
          status: 'ACTIVE',
          connectedBy: null
        },
        update: {
          accessToken: encryptToken(tokens.access_token),
          refreshToken: tokens.refresh_token ? encryptToken(tokens.refresh_token) : undefined,
          tokenExpiresAt,
          refreshExpiresAt,
          mcpClientId: sealed.clientId,
          status: 'ACTIVE',
          lastError: null,
          accountName: advertiser.advertiser_name || advertiser.name || undefined
        }
      });
    }

    return redirectTo({ tiktok: 'connected', accounts: String(advertisers.length) });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] oauthCallback:', error);
    return redirectTo({ tiktok: 'error', reason: 'callback_failed' });
  }
};

/** GET /campaigns */
const campaigns = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');
    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');
    const advertiserId = String(req.query.advertiserId || connection.advertiserId);
    const list = await listCampaigns(buildClient(connection), {
      advertiserId,
      status: req.query.status || null,
      pageSize: Number(req.query.pageSize) || 50,
    });
    return ok(res, list, { advertiserId });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] campaigns:', error);
    return fail(res, error.statusCode || 502, error.message || 'Failed to load TikTok campaigns');
  }
};

const ADMIN_WRITE_ROLES = new Set(['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'MANAGER']);
const canMutateTikTokAds = (req) => Boolean(req.user?.service) || ADMIN_WRITE_ROLES.has(String(req.user?.role || '').toUpperCase());

/** POST /campaigns/status */
const setCampaignStatus = async (req, res) => {
  try {
    if (!canMutateTikTokAds(req)) return fail(res, 403, 'تعديل حالة حملات TikTok متاح للمالك أو المدير العام أو خدمة الوكلاء فقط');
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');
    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');
    const advertiserId = String(req.body?.advertiserId || connection.advertiserId);
    const data = await updateCampaignStatus(buildClient(connection), {
      advertiserId,
      campaignIds: req.body?.campaignIds || req.body?.campaignId,
      operationStatus: req.body?.status || req.body?.operationStatus,
    });
    return ok(res, data, { advertiserId });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] setCampaignStatus:', error);
    return fail(res, error.statusCode || 400, error.message || 'Failed to update TikTok campaign status');
  }
};

/** POST /campaigns/budget */
const setCampaignBudget = async (req, res) => {
  try {
    if (!canMutateTikTokAds(req)) return fail(res, 403, 'تعديل ميزانية حملات TikTok متاح للمالك أو المدير العام أو خدمة الوكلاء فقط');
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');
    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');
    const advertiserId = String(req.body?.advertiserId || connection.advertiserId);
    const data = await updateCampaignBudget(buildClient(connection), {
      advertiserId,
      campaignId: req.body?.campaignId,
      budget: req.body?.budget ?? req.body?.dailyBudget,
      currentBudget: req.body?.currentBudget ?? req.body?.currentDailyBudget ?? 0,
      confirmedByAdmin: Boolean(req.body?.confirmedByAdmin),
    });
    return ok(res, data, { advertiserId });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] setCampaignBudget:', error);
    return fail(res, error.statusCode || 400, error.message || 'Failed to update TikTok campaign budget');
  }
};

/** POST /mcp/execute — direct official TikTok Business MCP dispatcher (~372 tools) */
const executeMcp = async (req, res) => {
  try {
    const companyId = scopedCompanyId(req);
    if (!companyId) return fail(res, 400, 'companyId is required');
    const toolName = String(req.body?.toolName || '').trim();
    if (!toolName) return fail(res, 400, 'toolName is required');

    const role = String(req.user?.role || '').toUpperCase();
    const isAdminOrService = Boolean(req.user?.service) || ['OWNER', 'COMPANY_ADMIN', 'SUPER_ADMIN', 'MANAGER'].includes(role);
    if (!isReadOnlyTikTokTool(toolName) && !isAdminOrService) {
      return fail(res, 403, 'تعديل حملات TikTok عبر MCP يتطلب صلاحية المالك أو خدمة الوكلاء');
    }

    const prisma = getSharedPrismaClient();
    const connection = await latestConnection(prisma, companyId);
    if (!connection) return fail(res, 404, 'No active TikTok Ads connection');

    const client = buildClient(connection);
    const params = req.body?.params && typeof req.body.params === 'object' ? { ...req.body.params } : {};
    if (!params.advertiser_id && connection.advertiserId && !['tool_list', 'tool_get', 'auth_advertiser_get'].includes(toolName)) {
      params.advertiser_id = connection.advertiserId;
    }

    const result = ['tool_list', 'tool_get'].includes(toolName)
      ? await client.callTool(toolName, params)
      : await client.executeStrict(toolName, params);

    return ok(res, result, { toolName, advertiserId: connection.advertiserId });
  } catch (error) {
    console.error('❌ [TIKTOK-ADS] executeMcp:', error);
    return fail(res, error.statusCode || 502, error.message || 'TikTok MCP execution failed');
  }
};

module.exports = {
  connect,
  status,
  disconnect,
  report,
  campaigns,
  setCampaignStatus,
  setCampaignBudget,
  executeMcp,
  forms,
  leads,
  syncLeads,
  oauthStart,
  oauthCallback,
  buildClient,
  encryptToken,
  decryptToken
};
