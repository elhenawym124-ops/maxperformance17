// Shared helpers for marketplace listing adapters and services.
const COUNTRY_CODES = { EGY: 'eg', KSA: 'sa', UAE: 'ae' };

function listingError(code, statusCode, message, extra = {}) {
  const err = new Error(message || code);
  err.code = code;
  err.statusCode = statusCode;
  Object.assign(err, extra);
  return err;
}

function invalidInput(message) {
  return listingError('INVALID_INPUT', 400, message || 'بيانات غير صالحة');
}

function notConnected() {
  return listingError('NOT_CONNECTED', 409, 'لا يوجد اتصال مفعّل بهذه المنصة وهذا البلد');
}

function platformRejected(message, extra = {}) {
  return listingError('PLATFORM_REJECTED', 422, message || 'رفضت المنصة هذا الطلب', extra);
}

function platformUnavailable(message) {
  return listingError('PLATFORM_UNAVAILABLE', 424, message || 'تعذر الاتصال بالمنصة مؤقتًا. حاول مرة أخرى.');
}

function normalizeListingPlatform(platform) {
  const plat = String(platform || '').trim().toLowerCase();
  if (!['amazon', 'noon', 'jumia'].includes(plat)) {
    throw invalidInput('منصة غير مدعومة. المنصات المتاحة: amazon, noon, jumia');
  }
  return plat;
}

function normalizeListingCountry(country) {
  const ctry = String(country || 'EGY').trim().toUpperCase();
  const normalized = ctry === 'EG' || ctry === 'EGYPT' ? 'EGY' : ctry === 'SA' ? 'KSA' : ctry === 'AE' ? 'UAE' : ctry;
  if (!['EGY', 'KSA', 'UAE'].includes(normalized)) {
    throw invalidInput('الدولة غير مدعومة. الدول المتاحة: EGY, KSA, UAE');
  }
  return normalized;
}

function assertPlatformCountry(platform, country) {
  const plat = normalizeListingPlatform(platform);
  const ctry = normalizeListingCountry(country);
  if (plat === 'jumia' && ctry !== 'EGY') {
    throw invalidInput('منصة Jumia متاحة في مصر فقط');
  }
  return { platform: plat, country: ctry };
}

function readJsonSafe(res) {
  if (!res) return Promise.resolve({});
  if (typeof res.json === 'function') {
    return res.json().catch(() => ({}));
  }
  return Promise.resolve({});
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

function platformMessage(json, fallback) {
  if (!json || typeof json !== 'object') return fallback;
  return (
    json?.rpcStatus?.message
    || json?.status?.message
    || json?.message
    || json?.error_description
    || json?.error
    || (Array.isArray(json?.errors) ? json.errors[0]?.message : null)
    || fallback
  );
}

async function callPlatformJson(session, label, method, url, options = {}) {
  let res;
  try {
    res = await session.request(method, url, options);
  } catch (err) {
    if (err && !err.code) {
      throw platformUnavailable(err.message);
    }
    throw err;
  }
  const json = await readJsonSafe(res);
  if (!res.ok) {
    if (isRetryableStatus(res.status)) {
      throw platformUnavailable(`تعذر الاتصال بمنصة ${label} مؤقتًا. حاول مرة أخرى.`);
    }
    const detail = platformMessage(json, `HTTP ${res.status}`);
    throw platformRejected(`رفضت منصة ${label} الطلب: ${detail}`);
  }
  return { res, json, status: res.status };
}

function assertStatusOk(json, label, step) {
  const status = json?.status && typeof json.status === 'object' ? json.status : null;
  if (!status) return;
  if (Number(status.status_id) !== 0) {
    throw platformRejected(
      `رفضت منصة ${label} الخطوة (${step}): ${status.message || status.status_code || status.status_id}`,
      { step, platformStatus: status },
    );
  }
}

/** Keeps items matching any searched word, best match first, so "running shoes" finds "shoes". */
function rankByWords(items, query, textOf) {
  const words = String(query || '').toLowerCase().split(/[\s,/-]+/).filter((word) => word.length > 1);
  if (!words.length) return items;
  return items
    .map((item) => {
      const text = String(textOf(item) || '').toLowerCase();
      return { item, score: words.filter((word) => text.includes(word)).length };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

function toNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function roundPrice(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

module.exports = {
  COUNTRY_CODES,
  listingError,
  invalidInput,
  notConnected,
  platformRejected,
  platformUnavailable,
  normalizeListingPlatform,
  normalizeListingCountry,
  assertPlatformCountry,
  readJsonSafe,
  isRetryableStatus,
  platformMessage,
  callPlatformJson,
  assertStatusOk,
  toNumber,
  roundPrice,
  rankByWords,
};
