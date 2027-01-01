const axios = require('axios');
const { getSharedPrismaClient } = require('../sharedDatabase');
const MetaCloudProvider = require('./providers/MetaCloudProvider');

const GRAPH_BASE = 'https://graph.facebook.com';
const MAX_RANGE_DAYS = 90;
const MAX_TEMPLATE_IDS = 10;
const MAX_CONCURRENT_BATCHES = 4;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function requestError(message, statusCode, code) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function parseDateOnly(value) {
  const text = String(value || '').trim();
  if (!DATE_ONLY.test(text)) return null;
  const date = new Date(`${text}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) return null;
  return date;
}

function nextDateOnly(value) {
  const date = parseDateOnly(value);
  return new Date(date.getTime() + 86400000).toISOString().slice(0, 10);
}

function normalizeRange(startDate, endDate) {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  if (!start || !end) {
    throw requestError('اختر تاريخ بداية وتاريخ نهاية صحيحين.', 400, 'INVALID_DATE_RANGE');
  }
  if (end < start) {
    throw requestError('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.', 400, 'INVALID_DATE_RANGE');
  }
  const days = Math.floor((end - start) / 86400000) + 1;
  if (days > MAX_RANGE_DAYS) {
    throw requestError('أقصى فترة متاحة هي 90 يومًا.', 400, 'INVALID_DATE_RANGE');
  }
  return { startDate: start.toISOString().slice(0, 10), endDate: end.toISOString().slice(0, 10), days };
}

function chunk(items, size) {
  const groups = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

function serializeTemplateIds(ids) {
  return `[${ids.map((id) => (/^\d+$/.test(id) ? id : JSON.stringify(id))).join(',')}]`;
}

function roundAmount(value) {
  return Number((Number(value) || 0).toFixed(6));
}

function mapMetaError(error) {
  if (error?.code && String(error.code).startsWith('META_TEMPLATE_')) return error;
  if (!error?.response && error?.statusCode) return error;

  const meta = error?.response?.data?.error || {};
  const raw = String(meta.message || error?.message || '');
  const lower = raw.toLowerCase();
  const status = Number(error?.response?.status || error?.statusCode) || 502;
  let code = 'META_TEMPLATE_COSTS_FAILED';
  let message = 'تعذر جلب تكلفة القوالب من Meta.';

  if (lower.includes('cost not available') || lower.includes('solution partner') || lower.includes('credit line')) {
    code = 'META_COST_UNAVAILABLE_PARTNER';
    message = 'حساب واتساب محاسبته عبر مزوّد شريك؛ التكلفة التفصيلية لكل قالب غير متاحة من Meta.';
  } else if (lower.includes('90 days') || lower.includes('lookback')) {
    code = 'META_DATE_RANGE_UNSUPPORTED';
    message = 'Meta لا ترجع تكلفة القوالب لفترة أقدم من 90 يومًا.';
  } else if (lower.includes('insight') || lower.includes('template analytics')) {
    code = 'META_INSIGHTS_NOT_ENABLED';
    message = 'تحليلات القوالب غير مفعّلة لهذا الحساب في Meta.';
  } else if (meta.code === 190 || /access token|session has expired|oauth/i.test(raw)) {
    code = 'META_AUTH_FAILED';
    message = 'توكن Meta غير صالح أو منتهي. أعد ربط حساب واتساب.';
  } else if (status === 403) {
    code = 'META_PERMISSION_DENIED';
    message = 'توكن Meta لا يملك صلاحية قراءة تحليلات القوالب.';
  }

  const mapped = requestError(message, status >= 400 && status < 600 ? status : 502, code);
  mapped.metaCode = meta.code;
  return mapped;
}

async function fetchCurrency({ apiVersion, accessToken, wabaId }) {
  try {
    const response = await axios.get(`${GRAPH_BASE}/${apiVersion}/${encodeURIComponent(wabaId)}`, {
      params: { fields: 'currency' },
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 15000,
    });
    const currency = String(response.data?.currency || '').trim().toUpperCase();
    return currency || null;
  } catch {
    return null;
  }
}

async function fetchTemplateAnalytics({ apiVersion, accessToken, wabaId, templateIds, startDate, endDate }) {
  const url = `${GRAPH_BASE}/${apiVersion}/${encodeURIComponent(wabaId)}/template_analytics`;
  const points = [];
  let after = null;
  const seenCursors = new Set();

  do {
    const params = {
      start: startDate,
      end: endDate,
      granularity: 'DAILY',
      metric_types: 'cost,delivered,sent',
      template_ids: serializeTemplateIds(templateIds),
      use_waba_timezone: true,
      limit: 1000,
    };
    if (after) params.after = after;

    const response = await axios.get(url, {
      params,
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 30000,
    });
    const body = response.data || {};
    const blocks = Array.isArray(body.data) ? body.data : body.data ? [body.data] : [];
    for (const block of blocks) {
      if (Array.isArray(block?.data_points)) points.push(...block.data_points);
    }

    const nextAfter = body.paging?.next ? body.paging?.cursors?.after : null;
    after = nextAfter && !seenCursors.has(nextAfter) ? nextAfter : null;
    if (after) seenCursors.add(after);
  } while (after);

  return points;
}

async function selectSession(prisma, companyId) {
  const sessions = await prisma.whatsAppSession.findMany({
    where: { companyId, provider: 'META_CLOUD' },
    select: {
      id: true,
      metaWabaId: true,
      metaAccessToken: true,
      metaApiVersion: true,
      isDefault: true,
      updatedAt: true,
    },
  });
  const session = (sessions || [])
    .filter((item) => String(item.metaWabaId || '').trim() && String(item.metaAccessToken || '').trim())
    .sort((a, b) => {
      const defaultDiff = Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
      if (defaultDiff) return defaultDiff;
      return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
    })[0];
  if (!session) {
    throw requestError('لا يوجد اتصال Meta Cloud مكتمل لهذا الحساب. اربط WABA أولًا.', 400, 'META_NOT_CONFIGURED');
  }
  return session;
}

async function getTemplateCosts(companyId, { startDate, endDate }) {
  const range = normalizeRange(startDate, endDate);
  // Meta's end date is exclusive for multi-day ranges, so request one extra day.
  const analyticsEndDate = nextDateOnly(range.endDate);
  const prisma = getSharedPrismaClient();
  const session = await selectSession(prisma, companyId);
  const { apiVersion, accessToken } = (() => {
    try {
      return MetaCloudProvider.resolveBaseConfig(session);
    } catch (error) {
      throw requestError('لا يوجد توكن Meta Cloud صالح لهذا الحساب.', 400, 'META_NOT_CONFIGURED');
    }
  })();
  const wabaId = String(session.metaWabaId).trim();

  let metaTemplates;
  try {
    metaTemplates = await MetaCloudProvider.listTemplates(session.id);
  } catch (error) {
    throw mapMetaError(error);
  }

  const templatesById = new Map();
  for (const template of metaTemplates || []) {
    if (template?.id) templatesById.set(String(template.id), template);
  }

  const localTemplates = await prisma.whatsAppNotificationTemplate.findMany({
    where: { companyId, OR: [{ metaTemplateId: { not: null } }, { metaTemplateName: { not: null } }] },
    select: {
      name: true,
      metaTemplateId: true,
      metaTemplateName: true,
      metaTemplateLanguage: true,
    },
    orderBy: { updatedAt: 'desc' },
  });
  const localById = new Map();
  const localByNameAndLanguage = new Map();
  const localByName = new Map();
  for (const row of localTemplates) {
    if (row.metaTemplateId && !localById.has(String(row.metaTemplateId))) {
      localById.set(String(row.metaTemplateId), row);
    }
    if (row.metaTemplateName) {
      const nameKey = `${row.metaTemplateName}::${row.metaTemplateLanguage || ''}`;
      if (!localByNameAndLanguage.has(nameKey)) localByNameAndLanguage.set(nameKey, row);
      if (!localByName.has(row.metaTemplateName)) localByName.set(row.metaTemplateName, row);
    }
  }

  const currencyPromise = fetchCurrency({ apiVersion, accessToken, wabaId });
  const metricsById = new Map();
  if (templatesById.size > 0) {
    const batches = chunk(Array.from(templatesById.keys()), MAX_TEMPLATE_IDS);
    for (const group of chunk(batches, MAX_CONCURRENT_BATCHES)) {
      let groupPoints;
      try {
        groupPoints = await Promise.all(group.map((templateIds) => fetchTemplateAnalytics({
          apiVersion,
          accessToken,
          wabaId,
          templateIds,
          startDate: range.startDate,
          endDate: analyticsEndDate,
        })));
      } catch (error) {
        throw mapMetaError(error);
      }
      for (const points of groupPoints) {
        for (const point of points) {
          const id = String(point?.template_id || '');
          if (!templatesById.has(id)) continue;
          const current = metricsById.get(id) || { sent: 0, delivered: 0, cost: 0 };
          current.sent += Number(point.sent) || 0;
          current.delivered += Number(point.delivered) || 0;
          const amount = Array.isArray(point.cost)
            ? point.cost.find((item) => item?.type === 'amount_spent')
            : null;
          current.cost += Number(amount?.value) || 0;
          metricsById.set(id, current);
        }
      }
    }
  }
  const currency = await currencyPromise;

  const templates = Array.from(templatesById.values()).map((template) => {
    const id = String(template.id);
    const metrics = metricsById.get(id) || { sent: 0, delivered: 0, cost: 0 };
    const local = localById.get(id)
      || localByNameAndLanguage.get(`${template.name}::${template.language || ''}`)
      || localByName.get(template.name);
    return {
      id,
      name: template.name || 'بدون اسم',
      localName: local?.name || null,
      language: template.language || null,
      category: template.category || null,
      status: template.status || null,
      sent: metrics.sent,
      delivered: metrics.delivered,
      cost: roundAmount(metrics.cost),
      costPerDelivered: metrics.delivered > 0 ? roundAmount(metrics.cost / metrics.delivered) : null,
    };
  }).sort((a, b) => (
    b.cost - a.cost
    || b.delivered - a.delivered
    || a.name.localeCompare(b.name)
  ));

  const totalCost = roundAmount(templates.reduce((sum, item) => sum + item.cost, 0));
  const totalDelivered = templates.reduce((sum, item) => sum + item.delivered, 0);
  const totalSent = templates.reduce((sum, item) => sum + item.sent, 0);

  return {
    range,
    currency,
    summary: {
      totalCost,
      totalDelivered,
      totalSent,
      templateCount: templates.length,
    },
    templates,
  };
}

module.exports = {
  getTemplateCosts,
  normalizeRange,
  mapMetaError,
};
