/**
 * TikTok Ads data access on top of the official MCP server.
 *
 * Everything here is read-only. Writes (budget/status/create) live behind an
 * approval queue and are NOT part of this module.
 */

const DEFAULT_METRICS = [
  'spend',
  'impressions',
  'clicks',
  'ctr',
  'cpm',
  'cpc',
  'conversion',
  'cost_per_conversion'
];

/** Poll window for the async lead export: TikTok generates the file in seconds. */
const LEAD_POLL_ATTEMPTS = 8;
const LEAD_POLL_DELAY_MS = 1500;

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const toNumber = (value) => {
  const n = Number(String(value ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * Per-campaign performance for a window.
 * @returns {Array<{campaignId, spend, impressions, clicks, ctr, cpm, cpc, conversions, costPerConversion, cpl}>}
 */
const getPerformance = async (client, opts = {}) => {
  const {
    advertiserId,
    startDate,
    endDate = startDate,
    metrics = DEFAULT_METRICS,
    dataLevel = 'AUCTION_CAMPAIGN',
    pageSize = 50
  } = opts;

  if (!advertiserId) throw new Error('advertiserId is required');
  if (!startDate) throw new Error('startDate is required');

  const payload = await client.executeStrict('report_integrated_get', {
    advertiser_id: advertiserId,
    report_type: 'BASIC',
    data_level: dataLevel,
    dimensions: ['campaign_id'],
    metrics,
    start_date: startDate,
    end_date: endDate,
    page_size: pageSize
  });

  const list = payload?.data?.list || [];
  return list
    .map((row) => {
      const spend = toNumber(row.metrics?.spend);
      const conversions = toNumber(row.metrics?.conversion);
      return {
        campaignId: String(row.dimensions?.campaign_id || ''),
        spend,
        impressions: toNumber(row.metrics?.impressions),
        clicks: toNumber(row.metrics?.clicks),
        ctr: toNumber(row.metrics?.ctr),
        cpm: toNumber(row.metrics?.cpm),
        cpc: toNumber(row.metrics?.cpc),
        conversions,
        costPerConversion: toNumber(row.metrics?.cost_per_conversion),
        cpl: conversions > 0 ? Number((spend / conversions).toFixed(2)) : null
      };
    })
    .filter((row) => row.campaignId && (row.spend > 0 || row.impressions > 0));
};

/**
 * Instant Forms belonging to an ad account.
 */
const listInstantForms = async (client, advertiserId) => {
  const payload = await client.executeStrict('page_get', {
    advertiser_id: advertiserId,
    business_type: 'LEAD_GEN'
  });
  return (payload?.data?.list || []).map((page) => ({
    pageId: String(page.page_id),
    title: page.title,
    status: page.status,
    createdAt: page.create_time || null,
    destinationUrls: page.destination_urls || []
  }));
};

/**
 * Create an async lead export task for a form or a single ad.
 * @returns {string} taskId
 */
const createLeadExportTask = async (client, { advertiserId, pageId, adId }) => {
  if (!advertiserId) throw new Error('advertiserId is required');
  if (!pageId && !adId) throw new Error('pageId or adId is required');

  const params = { advertiser_id: advertiserId };
  if (adId) params.ad_id = adId;
  else params.page_id = pageId;

  const payload = await client.executeStrict('page_lead_task_create', params);
  const taskId = payload?.data?.task_id;
  if (!taskId) throw new Error('TikTok did not return a lead task id');
  return String(taskId);
};

/**
 * Poll the export task until it succeeds (or the window closes).
 * @returns {{status: string, taskId: string, fileName?: string}}
 */
const waitForLeadExport = async (client, { advertiserId, taskId, attempts = LEAD_POLL_ATTEMPTS, delayMs = LEAD_POLL_DELAY_MS }) => {
  let lastStatus = 'UNKNOWN';
  for (let i = 0; i < attempts; i += 1) {
    const payload = await client.executeStrict('page_lead_task_create', {
      advertiser_id: advertiserId,
      task_id: taskId
    });
    lastStatus = payload?.data?.status || 'UNKNOWN';
    if (lastStatus === 'SUCCEED') {
      return { status: lastStatus, taskId, fileName: payload?.data?.file_name };
    }
    if (lastStatus === 'FAILED') {
      throw new Error(`TikTok lead export failed for task ${taskId}`);
    }
    if (i < attempts - 1) await sleep(delayMs);
  }
  return { status: lastStatus, taskId };
};

/**
 * Parse a CSV document into objects keyed by the header row.
 * Handles quoted fields with embedded commas and newlines.
 */
const parseCsv = (text) => {
  const src = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let field = '';
  let row = [];
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 1; }
        else inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') { inQuotes = true; continue; }
    if (ch === ',') { row.push(field); field = ''; continue; }
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    if (ch === '\r') continue;
    field += ch;
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }

  const nonEmpty = rows.filter((r) => r.some((c) => String(c).trim() !== ''));
  if (nonEmpty.length === 0) return [];

  const header = nonEmpty[0].map((h) => h.trim());
  return nonEmpty.slice(1).map((cells) => {
    const obj = {};
    header.forEach((key, idx) => { obj[key] = cells[idx] ?? ''; });
    return obj;
  });
};

/** Egyptian-friendly phone normalisation: digits only, 20XXXXXXXXXX. */
const normalizePhone = (raw) => {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0020')) return digits.slice(2);
  if (digits.startsWith('20')) return digits;
  if (digits.startsWith('0')) return `20${digits.slice(1)}`;
  return digits;
};

const NAME_KEYS = ['Name', 'name', 'Full name', 'full_name'];
const PHONE_KEYS = ['Phone number', 'phone_number', 'Phone', 'phone'];
const AGE_KEYS = ['عمر طفلك كام سنة؟', 'child_age', 'Child age'];

const pick = (row, keys) => {
  for (const key of keys) {
    if (row[key] !== undefined && String(row[key]).trim() !== '') return String(row[key]).trim();
  }
  return '';
};

/**
 * Map exported CSV rows to the shape MaxP stores.
 * Unknown columns are preserved in `raw`.
 */
const mapLeadRows = (rows = []) => rows.map((row) => ({
  leadId: String(row.lead_id || ''),
  createdAt: row.created_time ? new Date(String(row.created_time).replace(/\(UTC[^)]*\)/, '').trim()) : null,
  name: pick(row, NAME_KEYS),
  phone: pick(row, PHONE_KEYS),
  phoneNormalized: normalizePhone(pick(row, PHONE_KEYS)),
  childAge: pick(row, AGE_KEYS),
  adId: String(row.ad_id || ''),
  adName: row.ad_name || '',
  adGroupId: String(row.adgroup_id || ''),
  campaignId: String(row.campaign_id || ''),
  campaignName: row.campaign_name || '',
  formId: String(row.form_id || ''),
  formName: row.form_name || '',
  raw: row
}));

/** Drop repeated phone numbers, keeping the earliest submission. */
const dedupeByPhone = (leads = []) => {
  const seen = new Map();
  for (const lead of leads) {
    const key = lead.phoneNormalized || lead.leadId;
    if (!key) continue;
    const existing = seen.get(key);
    if (!existing) { seen.set(key, lead); continue; }
    const a = existing.createdAt?.getTime?.() ?? Infinity;
    const b = lead.createdAt?.getTime?.() ?? Infinity;
    if (b < a) seen.set(key, lead);
  }
  return Array.from(seen.values());
};

/**
 * End-to-end read: export leads for a form/ad and return mapped rows.
 */
const fetchLeads = async (client, opts = {}) => {
  const { advertiserId, pageId, adId, dedupe = false } = opts;
  const taskId = await createLeadExportTask(client, { advertiserId, pageId, adId });
  const task = await waitForLeadExport(client, { advertiserId, taskId });
  if (task.status !== 'SUCCEED') {
    throw new Error(`Lead export not ready (status: ${task.status})`);
  }
  const csv = await client.executeStrict('page_lead_task_download', {
    advertiser_id: advertiserId,
    task_id: taskId
  });
  const text = typeof csv === 'string' ? csv : '';
  const leads = mapLeadRows(parseCsv(text));
  return dedupe ? dedupeByPhone(leads) : leads;
};

/** List campaigns for an advertiser via TikTok official MCP (`campaign_get`). */
const listCampaigns = async (client, opts = {}) => {
  const { advertiserId, status = null, pageSize = 50 } = opts;
  if (!advertiserId) throw new Error('advertiserId is required');
  const params = { advertiser_id: String(advertiserId), page_size: Math.min(Number(pageSize) || 50, 100) };
  if (status && ['ENABLE', 'DISABLE'].includes(String(status).toUpperCase())) {
    params.filtering = { primary_status: String(status).toUpperCase() === 'ENABLE' ? 'STATUS_DELIVERY_OK' : 'STATUS_DISABLE' };
  }
  const payload = await client.executeStrict('campaign_get', params);
  return (payload?.data?.list || []).map((c) => ({
    campaignId: String(c.campaign_id || ''),
    name: String(c.campaign_name || ''),
    objective: String(c.objective_type || ''),
    status: String(c.operation_status || c.secondary_status || ''),
    budget: toNumber(c.budget),
    budgetMode: String(c.budget_mode || ''),
  }));
};

/** Toggle TikTok campaign status (`ENABLE` or `DISABLE` only — DELETE is intentionally blocked). */
const updateCampaignStatus = async (client, opts = {}) => {
  const { advertiserId, campaignIds, operationStatus } = opts;
  if (!advertiserId) throw new Error('advertiserId is required');
  const ids = (Array.isArray(campaignIds) ? campaignIds : [campaignIds]).map((x) => String(x || '').trim()).filter(Boolean);
  if (ids.length === 0) throw new Error('campaignIds is required');
  const status = String(operationStatus || '').toUpperCase();
  if (!['ENABLE', 'DISABLE'].includes(status)) {
    throw Object.assign(new Error('الحالة المسموحة لتيك توك هي ENABLE أو DISABLE فقط'), { statusCode: 400 });
  }
  const payload = await client.executeStrict('campaign_status_update', {
    advertiser_id: String(advertiserId),
    campaign_ids: ids,
    operation_status: status,
  });
  return { updated: true, campaignIds: ids, status, data: payload?.data || null };
};

/** Update TikTok campaign daily budget with ±25% Spend Safety Guardrail. */
const updateCampaignBudget = async (client, opts = {}) => {
  const {
    advertiserId,
    campaignId,
    budget,
    currentBudget = 0,
    maxBudgetChangePct = 25,
    confirmedByAdmin = false,
  } = opts;
  if (!advertiserId) throw new Error('advertiserId is required');
  if (!campaignId) throw new Error('campaignId is required');
  const next = Number(budget);
  const cur = Number(currentBudget);
  if (!Number.isFinite(next) || next <= 0) {
    throw Object.assign(new Error('الميزانية الجديدة يجب أن تكون رقماً موجباً'), { statusCode: 400 });
  }
  if (cur > 0) {
    const pct = Math.round((Math.abs(next - cur) / cur) * 1000) / 10;
    if (pct > maxBudgetChangePct && !confirmedByAdmin) {
      throw Object.assign(
        new Error(`تعديل ميزانية TikTok بنسبة ${pct}% يتجاوز حد الأمان (${maxBudgetChangePct}%) — يلزم تأكيد الأدمن.`),
        { statusCode: 400, code: 'SPEND_GUARDRAIL_EXCEEDED' },
      );
    }
  }
  const payload = await client.executeStrict('campaign_update', {
    advertiser_id: String(advertiserId),
    campaign_id: String(campaignId),
    budget: next,
  });
  return { updated: true, campaignId: String(campaignId), budget: next, data: payload?.data || null };
};

const isReadOnlyTikTokTool = (toolName) => {
  const name = String(toolName || '').trim().toLowerCase();
  if (!name) return false;
  if (/(create|update|delete|remove|upload|modify|publish|status_update|budget)/.test(name)) return false;
  return /(_get|_list|_info|_search|^report_|^tool_list$|^tool_get$|^auth_)/.test(name);
};

module.exports = {
  DEFAULT_METRICS,
  getPerformance,
  listCampaigns,
  updateCampaignStatus,
  updateCampaignBudget,
  isReadOnlyTikTokTool,
  listInstantForms,
  createLeadExportTask,
  waitForLeadExport,
  parseCsv,
  normalizePhone,
  mapLeadRows,
  dedupeByPhone,
  fetchLeads,
  toNumber
};
