const axios = require('axios');
const { DateTime } = require('luxon');
const { getSharedPrismaClient } = require('../sharedDatabase');
const MetaCloudProvider = require('./providers/MetaCloudProvider');
const redisCacheService = require('../redisCacheService');
const {
  storeTemplateCostSnapshots,
  loadTemplateCostSnapshots,
  getEarliestSnapshotDay,
} = require('./whatsappTemplateCostSnapshots');

const GRAPH_BASE = 'https://graph.facebook.com';
const MAX_TEMPLATE_IDS = 10;
const MAX_CONCURRENT_BATCHES = 4;
const LIVE_WINDOW_DAYS = 90;
const MAX_QUERY_DAYS = 366;
const RESULT_CACHE_TTL_SECONDS = 300;
const META_CACHE_TTL_SECONDS = 86400;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const META_CACHE_PREFIX = 'wa_template_costs:meta:';
const RESULT_CACHE_PREFIX = 'wa_template_costs:result:';
const TEMPLATE_PRICING_CATEGORIES = new Set([
  'AUTHENTICATION',
  'AUTHENTICATION_INTERNATIONAL',
  'MARKETING',
  'MARKETING_LITE',
  'UTILITY',
]);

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

function addDays(dateText, amount) {
  const date = parseDateOnly(dateText);
  if (!date) return null;
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function safeTimeZone(value) {
  const zone = String(value || '').trim();
  if (!zone) return null;
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
    return zone;
  } catch {
    return null;
  }
}

function formatDateInTimeZone(date, timeZone) {
  const zone = safeTimeZone(timeZone) || 'UTC';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = {};
  for (const part of parts) {
    if (part.type !== 'literal') values[part.type] = part.value;
  }
  return `${values.year}-${values.month}-${values.day}`;
}

function todayInTimeZone(timeZone) {
  return formatDateInTimeZone(new Date(), timeZone);
}

function inclusiveDays(startDate, endDate) {
  return Math.floor((parseDateOnly(endDate) - parseDateOnly(startDate)) / 86400000) + 1;
}

function resolveRequestedRange({ startDate, endDate, days }, today) {
  const hasExplicitRange = Boolean(startDate || endDate);
  let range;
  if (hasExplicitRange) {
    const start = parseDateOnly(startDate);
    const end = parseDateOnly(endDate);
    if (!start || !end) {
      throw requestError('اختر تاريخ بداية وتاريخ نهاية صحيحين.', 400, 'INVALID_DATE_RANGE');
    }
    if (end < start) {
      throw requestError('تاريخ النهاية يجب أن يكون بعد تاريخ البداية.', 400, 'INVALID_DATE_RANGE');
    }
    const dayCount = inclusiveDays(startDate, endDate);
    if (dayCount > MAX_QUERY_DAYS) {
      throw requestError('أقصى فترة متاحة هي سنة.', 400, 'INVALID_DATE_RANGE');
    }
    range = { startDate: String(startDate).trim(), endDate: String(endDate).trim(), days: dayCount };
  } else {
    const requestedDays = Number.parseInt(String(days ?? 30), 10);
    if (!Number.isFinite(requestedDays) || requestedDays < 1 || requestedDays > MAX_QUERY_DAYS) {
      throw requestError('عدد الأيام غير صحيح.', 400, 'INVALID_DATE_RANGE');
    }
    range = {
      startDate: addDays(today, -(requestedDays - 1)),
      endDate: today,
      days: requestedDays,
    };
  }
  if (range.endDate > today) {
    throw requestError('لا يمكن اختيار تاريخ في المستقبل.', 400, 'INVALID_DATE_RANGE');
  }
  return range;
}

function chunk(items, size) {
  const groups = [];
  for (let index = 0; index < items.length; index += size) {
    groups.push(items.slice(index, index + size));
  }
  return groups;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let index = 0;
  async function run() {
    while (index < items.length) {
      const current = index;
      index += 1;
      results[current] = await worker(items[current], current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()));
  return results;
}

function serializeTemplateIds(ids) {
  return `[${ids.map((id) => (/^\d+$/.test(id) ? id : JSON.stringify(id))).join(',')}]`;
}

function roundAmount(value) {
  return Number((Number(value) || 0).toFixed(6));
}

function amountSpent(point) {
  if (!Array.isArray(point?.cost)) return 0;
  const entry = point.cost.find((item) => item?.type === 'amount_spent');
  return Number(entry?.value) || 0;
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

async function cacheGet(key) {
  try {
    return await redisCacheService.get(key);
  } catch {
    return null;
  }
}

async function cacheSet(key, value, ttlSeconds) {
  try {
    await redisCacheService.set(key, value, ttlSeconds);
  } catch {
    // Cache is best-effort; Meta and the database remain the sources of truth.
  }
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

async function fetchPricingReconciliation({ apiVersion, accessToken, wabaId, startDate, endDate, timezone }) {
  if (!timezone) return null;
  const start = DateTime.fromISO(startDate, { zone: timezone }).startOf('day');
  const end = DateTime.fromISO(addDays(endDate, 1), { zone: timezone }).startOf('day');
  if (!start.isValid || !end.isValid) return null;

  const fields = `pricing_analytics.start(${Math.floor(start.toSeconds())}).end(${Math.floor(end.toSeconds())}).granularity(DAILY).metric_types(COST,VOLUME).dimensions(PRICING_CATEGORY)`;
  const points = [];
  let after = null;
  const seenCursors = new Set();
  do {
    const url = `${GRAPH_BASE}/${apiVersion}/${encodeURIComponent(wabaId)}?fields=${encodeURIComponent(fields)}${after ? `&after=${encodeURIComponent(after)}` : ''}`;
    const response = await axios.get(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      timeout: 10000,
    });
    const analytics = response.data?.pricing_analytics;
    for (const block of analytics?.data || []) {
      if (Array.isArray(block?.data_points)) points.push(...block.data_points);
    }
    const nextAfter = analytics?.paging?.next ? analytics.paging?.cursors?.after : null;
    after = nextAfter && !seenCursors.has(nextAfter) ? nextAfter : null;
    if (after) seenCursors.add(after);
  } while (after);
  if (points.length === 0) return null;

  let pricingTemplateCost = 0;
  let pricingTemplateVolume = 0;
  let pricingTotalCost = 0;
  for (const point of points) {
    const cost = Number(point.cost) || 0;
    pricingTotalCost += cost;
    if (TEMPLATE_PRICING_CATEGORIES.has(String(point.pricing_category || '').toUpperCase())) {
      pricingTemplateCost += cost;
      pricingTemplateVolume += Number(point.volume) || 0;
    }
  }
  return {
    pricingTemplateCost: roundAmount(pricingTemplateCost),
    pricingTemplateVolume,
    pricingTotalCost: roundAmount(pricingTotalCost),
  };
}

async function fetchTemplateAnalytics({ apiVersion, accessToken, wabaId, templateIds, startDate, endDate }) {
  const url = `${GRAPH_BASE}/${apiVersion}/${encodeURIComponent(wabaId)}/template_analytics`;
  const points = [];
  let timezone = null;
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
      if (!timezone) timezone = safeTimeZone(block?.waba_timezone);
      if (Array.isArray(block?.data_points)) points.push(...block.data_points);
    }
    if (!timezone) timezone = safeTimeZone(body?.waba_timezone);

    const nextAfter = body.paging?.next ? body.paging?.cursors?.after : null;
    after = nextAfter && !seenCursors.has(nextAfter) ? nextAfter : null;
    if (after) seenCursors.add(after);
  } while (after);

  return { points, timezone };
}

function resolveBaseConfig(session) {
  try {
    return MetaCloudProvider.resolveBaseConfig(session);
  } catch (error) {
    throw requestError('لا يوجد توكن Meta Cloud صالح لهذا الحساب.', 400, 'META_NOT_CONFIGURED');
  }
}

function accountName(session) {
  return session.name || session.metaDisplayPhoneNumber || session.phoneNumber || 'WhatsApp';
}

function accountPhone(session) {
  return session.metaDisplayPhoneNumber || session.phoneNumber || null;
}

function sortSessions(sessions) {
  return sessions.slice().sort((a, b) => {
    const defaultDiff = Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault));
    if (defaultDiff) return defaultDiff;
    return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
  });
}

async function selectAccount(prisma, companyId, requestedSessionId) {
  const sessions = await prisma.whatsAppSession.findMany({
    where: { companyId, provider: 'META_CLOUD' },
    select: {
      id: true,
      name: true,
      phoneNumber: true,
      metaDisplayPhoneNumber: true,
      metaWabaId: true,
      metaAccessToken: true,
      metaApiVersion: true,
      isDefault: true,
      updatedAt: true,
    },
  });
  const validSessions = sortSessions((sessions || []).filter((item) => (
    String(item.metaWabaId || '').trim() && String(item.metaAccessToken || '').trim()
  )));
  const byWaba = new Map();
  for (const session of validSessions) {
    const wabaId = String(session.metaWabaId).trim();
    if (!byWaba.has(wabaId)) byWaba.set(wabaId, session);
  }
  const accounts = Array.from(byWaba.values()).map((session) => ({
    id: session.id,
    name: accountName(session),
    phoneNumber: accountPhone(session),
    isDefault: Boolean(session.isDefault),
  }));
  if (accounts.length === 0) {
    throw requestError('لا يوجد اتصال Meta Cloud مكتمل لهذا الحساب. اربط WABA أولًا.', 400, 'META_NOT_CONFIGURED');
  }

  let selected = byWaba.values().next().value;
  if (requestedSessionId) {
    const requested = (sessions || []).find((session) => session.id === requestedSessionId);
    if (!requested || !String(requested.metaWabaId || '').trim()) {
      throw requestError('حساب واتساب المحدد غير موجود.', 404, 'ACCOUNT_NOT_FOUND');
    }
    selected = byWaba.get(String(requested.metaWabaId).trim()) || null;
    if (!selected) {
      throw requestError('حساب واتساب المحدد غير مكتمل.', 400, 'ACCOUNT_NOT_FOUND');
    }
  }
  return { selected, accounts };
}

async function getAccountMeta(session, templates, baseConfig) {
  const wabaId = String(session.metaWabaId).trim();
  const cacheKey = `${META_CACHE_PREFIX}${wabaId}`;
  const cached = await cacheGet(cacheKey);
  let currency = cached?.currency ? String(cached.currency).toUpperCase() : null;
  let timezone = safeTimeZone(cached?.timezone);
  if (timezone && currency) return { timezone, currency };

  const { apiVersion, accessToken } = baseConfig || resolveBaseConfig(session);
  if (!currency) {
    currency = await fetchCurrency({ apiVersion, accessToken, wabaId });
  }
  if (!timezone && templates.length > 0) {
    try {
      const todayUtc = formatDateInTimeZone(new Date(), 'UTC');
      const probe = await fetchTemplateAnalytics({
        apiVersion,
        accessToken,
        wabaId,
        templateIds: [String(templates[0].id)],
        startDate: todayUtc,
        endDate: addDays(todayUtc, 1),
      });
      timezone = probe.timezone;
    } catch {
      timezone = null;
    }
  }
  const meta = { timezone, currency };
  if (timezone || currency) {
    await cacheSet(cacheKey, meta, timezone ? META_CACHE_TTL_SECONDS : 600);
  }
  return meta;
}

async function loadLocalTemplateMaps(prisma, companyId) {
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
  return { localById, localByNameAndLanguage, localByName };
}

async function fetchLiveAccountCosts({
  apiVersion,
  accessToken,
  wabaId,
  templatesById,
  startDate,
  endDate,
  timezone,
}) {
  const ids = Array.from(templatesById.keys());
  if (ids.length === 0) {
    return { metricsById: new Map(), dailyByTemplate: new Map(), timezone: timezone || null };
  }
  const points = [];
  let detectedTimezone = null;
  const batches = chunk(ids, MAX_TEMPLATE_IDS);
  const queryEndDate = addDays(endDate, 1);

  for (const group of chunk(batches, MAX_CONCURRENT_BATCHES)) {
    let groupResults;
    try {
      groupResults = await Promise.all(group.map((templateIds) => fetchTemplateAnalytics({
        apiVersion,
        accessToken,
        wabaId,
        templateIds,
        startDate,
        endDate: queryEndDate,
      })));
    } catch (error) {
      throw mapMetaError(error);
    }
    for (const result of groupResults) {
      if (!detectedTimezone && result.timezone) detectedTimezone = result.timezone;
      points.push(...result.points);
    }
  }

  const effectiveTimezone = detectedTimezone || timezone || 'UTC';
  const metricsById = new Map();
  const dailyByTemplate = new Map();
  for (const point of points) {
    const id = String(point?.template_id || '');
    if (!templatesById.has(id)) continue;
    const cost = amountSpent(point);
    const sent = Number(point.sent) || 0;
    const delivered = Number(point.delivered) || 0;

    const current = metricsById.get(id) || { sent: 0, delivered: 0, cost: 0 };
    current.sent += sent;
    current.delivered += delivered;
    current.cost += cost;
    metricsById.set(id, current);

    if (point.start != null) {
      const day = formatDateInTimeZone(new Date(Number(point.start) * 1000), effectiveTimezone);
      let days = dailyByTemplate.get(id);
      if (!days) {
        days = new Map();
        dailyByTemplate.set(id, days);
      }
      const dayMetrics = days.get(day) || { sent: 0, delivered: 0, cost: 0 };
      dayMetrics.sent += sent;
      dayMetrics.delivered += delivered;
      dayMetrics.cost += cost;
      days.set(day, dayMetrics);
    }
  }
  return {
    metricsById,
    dailyByTemplate,
    timezone: detectedTimezone || timezone || effectiveTimezone,
    effectiveTimezone,
  };
}

async function captureTemplateCostSnapshotsForSession(prisma, session, { days = 3, startDate, endDate } = {}) {
  const baseConfig = resolveBaseConfig(session);
  const wabaId = String(session.metaWabaId).trim();
  const templates = (await MetaCloudProvider.listTemplates(session.id)) || [];
  const templatesById = new Map();
  for (const template of templates || []) {
    if (template?.id) templatesById.set(String(template.id), template);
  }
  if (templatesById.size === 0) {
    return { companyId: session.companyId, wabaId, templates: 0, days: 0, rows: 0, immutable: 0, mutable: 0 };
  }

  const meta = await getAccountMeta(session, templates, baseConfig);
  const timezone = meta.timezone || 'UTC';
  const today = todayInTimeZone(timezone);
  const requestedDays = Number.parseInt(String(days), 10);
  if (!startDate && !endDate && (!Number.isFinite(requestedDays) || requestedDays < 1 || requestedDays > LIVE_WINDOW_DAYS)) {
    throw requestError('عدد أيام الحفظ يجب أن يكون بين 1 و90 يومًا.', 400, 'INVALID_DATE_RANGE');
  }
  const range = startDate || endDate
    ? resolveRequestedRange({ startDate, endDate }, today)
    : resolveRequestedRange({ days: requestedDays }, today);
  const live = await fetchLiveAccountCosts({
    apiVersion: baseConfig.apiVersion,
    accessToken: baseConfig.accessToken,
    wabaId,
    templatesById,
    startDate: range.startDate,
    endDate: range.endDate,
    timezone,
  });
  const effectiveTimezone = live.timezone || timezone;
  const todayLocal = todayInTimeZone(effectiveTimezone);
  const mutableDays = new Set([todayLocal, addDays(todayLocal, -1)]);
  const stored = await storeTemplateCostSnapshots(prisma, {
    companyId: session.companyId,
    wabaId,
    currency: meta.currency,
    dailyByTemplate: live.dailyByTemplate,
    templatesById,
    mutableDays,
  });
  return {
    companyId: session.companyId,
    wabaId,
    templates: templatesById.size,
    days: range.days,
    currency: meta.currency,
    timezone: effectiveTimezone,
    ...stored,
  };
}

async function captureAllTemplateCostSnapshots({ days = 3 } = {}) {
  const requestedDays = Number.parseInt(String(days), 10);
  if (!Number.isFinite(requestedDays) || requestedDays < 1 || requestedDays > LIVE_WINDOW_DAYS) {
    throw requestError('عدد أيام الحفظ يجب أن يكون بين 1 و90 يومًا.', 400, 'INVALID_DATE_RANGE');
  }
  const prisma = getSharedPrismaClient();
  const sessions = await prisma.whatsAppSession.findMany({
    where: { provider: 'META_CLOUD' },
    select: {
      id: true,
      companyId: true,
      name: true,
      phoneNumber: true,
      metaDisplayPhoneNumber: true,
      metaWabaId: true,
      metaAccessToken: true,
      metaApiVersion: true,
      isDefault: true,
      updatedAt: true,
    },
  });
  const grouped = new Map();
  for (const session of sortSessions((sessions || []).filter((item) => (
    String(item.metaWabaId || '').trim() && String(item.metaAccessToken || '').trim()
  )))) {
    const key = `${session.companyId}:${String(session.metaWabaId).trim()}`;
    if (!grouped.has(key)) grouped.set(key, session);
  }
  const accounts = Array.from(grouped.values());
  const results = await mapLimit(accounts, 2, async (session) => {
    try {
      return { ok: true, ...(await captureTemplateCostSnapshotsForSession(prisma, session, { days: requestedDays })) };
    } catch (error) {
      return {
        ok: false,
        companyId: session.companyId,
        wabaId: String(session.metaWabaId),
        statusCode: error?.statusCode || 500,
        code: error?.code || 'CAPTURE_FAILED',
        error: error?.message || 'Snapshot capture failed',
      };
    }
  });
  return {
    accounts: accounts.length,
    succeeded: results.filter((item) => item.ok).length,
    failed: results.filter((item) => !item.ok).length,
    results,
  };
}

function mergeMetrics(target, source) {
  target.sent += Number(source.sent) || 0;
  target.delivered += Number(source.delivered) || 0;
  target.cost += Number(source.cost) || 0;
}

async function getTemplateCosts(companyId, { sessionId, startDate, endDate, days } = {}) {
  const prisma = getSharedPrismaClient();
  const { selected: session, accounts } = await selectAccount(prisma, companyId, sessionId);
  const baseConfig = resolveBaseConfig(session);
  const wabaId = String(session.metaWabaId).trim();
  let templates = [];
  try {
    templates = (await MetaCloudProvider.listTemplates(session.id)) || [];
  } catch (error) {
    throw mapMetaError(error);
  }
  const templatesById = new Map();
  for (const template of templates || []) {
    if (template?.id) templatesById.set(String(template.id), template);
  }
  const meta = await getAccountMeta(session, templates, baseConfig);
  const timezone = meta.timezone || 'UTC';
  const today = todayInTimeZone(timezone);
  const range = resolveRequestedRange({ startDate, endDate, days }, today);
  const liveStart = addDays(today, -(LIVE_WINDOW_DAYS - 1));
  const earliestSnapshot = await getEarliestSnapshotDay(prisma, companyId, wabaId);
  const earliestDate = earliestSnapshot && earliestSnapshot < liveStart ? earliestSnapshot : liveStart;
  if (range.startDate < earliestDate) {
    throw requestError(`لا توجد بيانات محفوظة قبل ${earliestDate}.`, 400, 'DATE_OUT_OF_RANGE');
  }

  const cacheKey = `${RESULT_CACHE_PREFIX}${companyId}:${wabaId}:${range.startDate}:${range.endDate}:${today}`;
  const cached = await cacheGet(cacheKey);
  if (cached && cached.templates) {
    return {
      ...cached,
      accounts,
      selectedAccountId: session.id,
      selectedAccountName: accountName(session),
    };
  }
  const reconciliationPromise = fetchPricingReconciliation({
    apiVersion: baseConfig.apiVersion,
    accessToken: baseConfig.accessToken,
    wabaId,
    startDate: range.startDate,
    endDate: range.endDate,
    timezone,
  }).catch(() => null);

  const historicalEnd = addDays(liveStart, -1);
  const snapshotStart = range.startDate;
  const snapshotEnd = range.endDate < liveStart ? range.endDate : historicalEnd;
  const hasSnapshotSegment = snapshotStart <= snapshotEnd;
  const liveSegmentStart = range.startDate > liveStart ? range.startDate : liveStart;
  const liveSegmentEnd = range.endDate;
  const hasLiveSegment = liveSegmentStart <= liveSegmentEnd;
  const warnings = [];

  let historical = { rows: [], daysPresent: new Set(), currency: null };
  if (hasSnapshotSegment) {
    historical = await loadTemplateCostSnapshots(prisma, {
      companyId,
      wabaId,
      startDate: snapshotStart,
      endDate: snapshotEnd,
    });
    const expectedDays = inclusiveDays(snapshotStart, snapshotEnd);
    const presentDays = historical.daysPresent.size;
    if (presentDays === 0) {
      warnings.push('لا توجد بيانات محفوظة للفترة الأقدم من 90 يومًا.');
    } else if (presentDays < expectedDays) {
      warnings.push(`بعض الأيام الأقدم من 90 يومًا غير محفوظة (${expectedDays - presentDays} يوم).`);
    }
  }

  let live = null;
  if (hasLiveSegment) {
    live = await fetchLiveAccountCosts({
      apiVersion: baseConfig.apiVersion,
      accessToken: baseConfig.accessToken,
      wabaId,
      templatesById,
      startDate: liveSegmentStart,
      endDate: liveSegmentEnd,
      timezone,
    });
  }

  const merged = new Map();
  if (hasLiveSegment) {
    for (const template of templatesById.values()) {
      merged.set(String(template.id), {
        name: template.name || 'بدون اسم',
        language: template.language || null,
        category: template.category || null,
        status: template.status || null,
        metrics: live.metricsById.get(String(template.id)) || { sent: 0, delivered: 0, cost: 0 },
      });
    }
  }
  for (const row of historical.rows) {
    const existing = merged.get(row.id);
    if (existing) {
      mergeMetrics(existing.metrics, row);
    } else {
      merged.set(row.id, {
        name: row.templateName,
        language: row.language,
        category: row.category,
        status: row.status,
        metrics: { sent: row.sent, delivered: row.delivered, cost: row.cost },
      });
    }
  }

  let localMaps = { localById: new Map(), localByNameAndLanguage: new Map(), localByName: new Map() };
  if (merged.size > 0) {
    localMaps = await loadLocalTemplateMaps(prisma, companyId);
  }
  const templatesResult = Array.from(merged.entries()).map(([id, item]) => {
    const metrics = item.metrics;
    const local = localMaps.localById.get(id)
      || localMaps.localByNameAndLanguage.get(`${item.name}::${item.language || ''}`)
      || localMaps.localByName.get(item.name);
    return {
      id,
      name: item.name,
      localName: local?.name || null,
      language: item.language,
      category: item.category,
      status: item.status,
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

  const summary = {
    totalCost: roundAmount(templatesResult.reduce((sum, item) => sum + item.cost, 0)),
    totalDelivered: templatesResult.reduce((sum, item) => sum + item.delivered, 0),
    totalSent: templatesResult.reduce((sum, item) => sum + item.sent, 0),
    templateCount: templatesResult.length,
  };
  const pricingReconciliation = await reconciliationPromise;
  const reconciliation = pricingReconciliation
    ? {
        ...pricingReconciliation,
        difference: roundAmount(pricingReconciliation.pricingTemplateCost - summary.totalCost),
      }
    : null;
  const core = {
    range,
    timezone: live?.effectiveTimezone || timezone,
    currency: meta.currency || historical.currency || null,
    summary,
    templates: templatesResult,
    warnings,
    limits: {
      earliestDate,
      latestDate: today,
    },
    reconciliation,
  };
  await cacheSet(cacheKey, core, RESULT_CACHE_TTL_SECONDS);
  return {
    ...core,
    accounts,
    selectedAccountId: session.id,
    selectedAccountName: accountName(session),
  };
}

module.exports = {
  getTemplateCosts,
  captureTemplateCostSnapshotsForSession,
  captureAllTemplateCostSnapshots,
  resolveRequestedRange,
  mapMetaError,
};
