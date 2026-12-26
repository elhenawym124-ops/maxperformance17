/**
 * Google Ads Service (Company-Scoped via `agent_company_connections`, provider = 'google_ads').
 *
 * Uses Google Ads REST API (`v18`) with zero extra dependencies or DB schema migrations.
 * Supports:
 * - Connection status & customer listing
 * - GAQL campaign listing & date-range performance reporting (spend, impressions, clicks, conversions, ROAS)
 * - Campaign status toggle (`ENABLED` | `PAUSED`)
 * - Campaign daily budget update with strict ±25% Spend Safety Guardrail
 */
'use strict';

const agentConnectionsService = require('./agentConnectionsService');

const GOOGLE_ADS_API_VERSION = 'v18';
const GOOGLE_ADS_BASE = `https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}`;
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DEFAULT_MAX_BUDGET_CHANGE_PCT = 25;

function cleanCustomerId(raw) {
  return String(raw || '').replace(/\D/g, '');
}

async function getGoogleAdsConnection(companyId) {
  const rows = await agentConnectionsService.listConnectionsRaw(companyId, 'google_ads');
  return rows[0] || null;
}

async function resolveAccessToken(cfg, fetchImpl = fetch) {
  if (cfg.accessToken && (!cfg.tokenExpiresAt || Date.parse(cfg.tokenExpiresAt) - Date.now() > 60_000)) {
    return String(cfg.accessToken);
  }
  const refreshToken = String(cfg.refreshToken || '').trim();
  const clientId = String(cfg.clientId || process.env.GOOGLE_ADS_CLIENT_ID || '').trim();
  const clientSecret = String(cfg.clientSecret || process.env.GOOGLE_ADS_CLIENT_SECRET || '').trim();
  if (!refreshToken || !clientId || !clientSecret) {
    if (cfg.accessToken) return String(cfg.accessToken);
    throw Object.assign(new Error('ربط Google Ads يحتاج accessToken أو refreshToken مع بيانات OAuth'), { statusCode: 400 });
  }

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }).toString(),
  });
  const text = await res.text();
  if (!res.ok) {
    throw Object.assign(new Error(`تعذر تجديد توكن Google Ads (HTTP ${res.status})`), { statusCode: 502 });
  }
  const parsed = JSON.parse(text);
  if (!parsed.access_token) throw Object.assign(new Error('Google OAuth لم يرجع access_token'), { statusCode: 502 });
  return String(parsed.access_token);
}

async function googleAdsRequest({
  companyId,
  customerId: explicitCustomerId = null,
  path,
  body,
  fetchImpl = fetch,
  connectionOverride = null,
}) {
  const conn = connectionOverride || (await getGoogleAdsConnection(companyId));
  if (!conn) {
    throw Object.assign(
      new Error('لا يوجد اتصال Google Ads مفعّل لهذه الشركة — أضفه من الاتصالات والتكاملات (google_ads)'),
      { statusCode: 404, code: 'GOOGLE_ADS_NOT_CONNECTED' },
    );
  }
  const cfg = conn.config || {};
  const customerId = cleanCustomerId(explicitCustomerId || cfg.customerId);
  if (!customerId) {
    throw Object.assign(new Error('معرّف حساب Google Ads (customerId) مطلوب'), { statusCode: 400 });
  }
  const developerToken = String(cfg.developerToken || process.env.GOOGLE_ADS_DEVELOPER_TOKEN || '').trim();
  if (!developerToken) {
    throw Object.assign(new Error('GOOGLE_ADS_DEVELOPER_TOKEN غير مضبوط'), { statusCode: 400 });
  }

  const accessToken = await resolveAccessToken(cfg, fetchImpl);
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    'developer-token': developerToken,
    'Content-Type': 'application/json',
  };
  const loginCid = cleanCustomerId(cfg.loginCustomerId);
  if (loginCid) headers['login-customer-id'] = loginCid;

  const url = `${GOOGLE_ADS_BASE}/customers/${customerId}/${path}`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    throw Object.assign(new Error(`Google Ads API HTTP ${res.status}: ${text.slice(0, 240)}`), { statusCode: res.status });
  }
  return text ? JSON.parse(text) : {};
}

function flattenSearchStreamRows(payload) {
  if (Array.isArray(payload)) {
    return payload.flatMap((chunk) => (Array.isArray(chunk?.results) ? chunk.results : []));
  }
  return Array.isArray(payload?.results) ? payload.results : [];
}

async function getStatus(companyId) {
  const conn = await getGoogleAdsConnection(companyId);
  if (!conn) return { connected: false, customerId: null };
  return {
    connected: true,
    connectionId: conn.id,
    label: conn.label,
    customerId: cleanCustomerId(conn.config?.customerId) || null,
    loginCustomerId: cleanCustomerId(conn.config?.loginCustomerId) || null,
  };
}

async function listCampaigns(companyId, { customerId = null, status = 'ALL', fetchImpl = fetch, connectionOverride = null } = {}) {
  const whereStatus = ['ENABLED', 'PAUSED'].includes(String(status || '').toUpperCase())
    ? `AND campaign.status = '${String(status).toUpperCase()}'`
    : "AND campaign.status != 'REMOVED'";

  const query = `
    SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type,
           campaign_budget.resource_name, campaign_budget.amount_micros
    FROM campaign
    WHERE campaign.id > 0 ${whereStatus}
    ORDER BY campaign.id DESC
    LIMIT 50
  `.trim();

  const raw = await googleAdsRequest({
    companyId,
    customerId,
    path: 'googleAds:searchStream',
    body: { query },
    fetchImpl,
    connectionOverride,
  });

  return flattenSearchStreamRows(raw).map((row) => ({
    campaignId: String(row.campaign?.id || ''),
    name: String(row.campaign?.name || ''),
    status: String(row.campaign?.status || ''),
    channelType: String(row.campaign?.advertisingChannelType || ''),
    budgetResourceName: String(row.campaignBudget?.resourceName || ''),
    dailyBudget: Math.round((Number(row.campaignBudget?.amountMicros || 0) / 1_000_000) * 100) / 100,
  }));
}

async function getPerformanceReport(companyId, { customerId = null, from, to, fetchImpl = fetch, connectionOverride = null } = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const start = /^\d{4}-\d{2}-\d{2}$/.test(String(from || '')) ? from : today;
  const end = /^\d{4}-\d{2}-\d{2}$/.test(String(to || '')) ? to : start;

  const query = `
    SELECT campaign.id, campaign.name, campaign.status,
           metrics.cost_micros, metrics.impressions, metrics.clicks,
           metrics.conversions, metrics.conversions_value
    FROM campaign
    WHERE segments.date BETWEEN '${start}' AND '${end}'
      AND campaign.status != 'REMOVED'
    ORDER BY metrics.cost_micros DESC
    LIMIT 50
  `.trim();

  const raw = await googleAdsRequest({
    companyId,
    customerId,
    path: 'googleAds:searchStream',
    body: { query },
    fetchImpl,
    connectionOverride,
  });

  const rows = flattenSearchStreamRows(raw).map((row) => {
    const spend = Math.round((Number(row.metrics?.costMicros || 0) / 1_000_000) * 100) / 100;
    const conversions = Number(row.metrics?.conversions || 0);
    const revenue = Math.round(Number(row.metrics?.conversionsValue || 0) * 100) / 100;
    return {
      campaignId: String(row.campaign?.id || ''),
      name: String(row.campaign?.name || ''),
      status: String(row.campaign?.status || ''),
      spend,
      impressions: Number(row.metrics?.impressions || 0),
      clicks: Number(row.metrics?.clicks || 0),
      conversions,
      revenue,
      cpa: conversions > 0 ? Math.round((spend / conversions) * 100) / 100 : null,
      roas: spend > 0 && revenue > 0 ? Math.round((revenue / spend) * 100) / 100 : null,
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      spend: Math.round((acc.spend + r.spend) * 100) / 100,
      impressions: acc.impressions + r.impressions,
      clicks: acc.clicks + r.clicks,
      conversions: Math.round((acc.conversions + r.conversions) * 100) / 100,
      revenue: Math.round((acc.revenue + r.revenue) * 100) / 100,
    }),
    { spend: 0, impressions: 0, clicks: 0, conversions: 0, revenue: 0 },
  );

  return { range: { from: start, to: end }, totals, campaigns: rows };
}

async function updateCampaignStatus(companyId, { customerId = null, campaignId, status, fetchImpl = fetch, connectionOverride = null }) {
  const target = String(status || '').toUpperCase();
  if (!['ENABLED', 'PAUSED'].includes(target)) {
    throw Object.assign(new Error('الحالة المسموحة لـ Google Ads هي ENABLED أو PAUSED فقط'), { statusCode: 400 });
  }
  const cleanCampId = cleanCustomerId(campaignId);
  if (!cleanCampId) throw Object.assign(new Error('معرف الحملة campaignId مطلوب'), { statusCode: 400 });

  const conn = connectionOverride || (await getGoogleAdsConnection(companyId));
  const cid = cleanCustomerId(customerId || conn?.config?.customerId);
  if (!cid) throw Object.assign(new Error('customerId مطلوب'), { statusCode: 400 });

  const result = await googleAdsRequest({
    companyId,
    customerId: cid,
    path: 'campaigns:mutate',
    body: {
      operations: [
        {
          updateMask: 'status',
          update: {
            resourceName: `customers/${cid}/campaigns/${cleanCampId}`,
            status: target,
          },
        },
      ],
    },
    fetchImpl,
    connectionOverride: conn,
  });

  return { updated: true, campaignId: cleanCampId, status: target, result };
}

async function updateCampaignBudget(
  companyId,
  {
    customerId = null,
    budgetResourceName,
    dailyBudget,
    currentDailyBudget = 0,
    maxBudgetChangePct = DEFAULT_MAX_BUDGET_CHANGE_PCT,
    confirmedByAdmin = false,
    fetchImpl = fetch,
    connectionOverride = null,
  },
) {
  const next = Number(dailyBudget);
  const cur = Number(currentDailyBudget);
  if (!Number.isFinite(next) || next <= 0) {
    throw Object.assign(new Error('الميزانية اليومية الجديدة يجب أن تكون رقماً موجباً'), { statusCode: 400 });
  }
  if (!String(budgetResourceName || '').trim()) {
    throw Object.assign(new Error('budgetResourceName مطلوب لتحديث ميزانية Google Ads'), { statusCode: 400 });
  }
  if (cur > 0) {
    const pct = Math.round((Math.abs(next - cur) / cur) * 1000) / 10;
    if (pct > maxBudgetChangePct && !confirmedByAdmin) {
      throw Object.assign(
        new Error(`تغيير ميزانية Google Ads بنسبة ${pct}% يتجاوز حد الأمان (${maxBudgetChangePct}%) — يلزم تأكيد الأدمن.`),
        { statusCode: 400, code: 'SPEND_GUARDRAIL_EXCEEDED' },
      );
    }
  }

  const amountMicros = String(Math.round(next * 1_000_000));
  const result = await googleAdsRequest({
    companyId,
    customerId,
    path: 'campaignBudgets:mutate',
    body: {
      operations: [
        {
          updateMask: 'amount_micros',
          update: {
            resourceName: String(budgetResourceName).trim(),
            amountMicros,
          },
        },
      ],
    },
    fetchImpl,
    connectionOverride,
  });

  return { updated: true, budgetResourceName, dailyBudget: next, amountMicros, result };
}

module.exports = {
  cleanCustomerId,
  getStatus,
  listCampaigns,
  getPerformanceReport,
  updateCampaignStatus,
  updateCampaignBudget,
};
