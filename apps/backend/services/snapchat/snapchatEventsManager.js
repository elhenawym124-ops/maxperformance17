/**
 * snapchatEventsManager.js
 *
 * Orchestrates Snapchat Conversions API v2 tracking for a company with
 * event_id deduplication (1 event per order/event_id per company).
 * Best effort — never throws into checkout/order flows.
 */

const { getSharedPrismaClient } = require('../sharedDatabase');

const LOG_PREFIX = '[Snapchat Events Manager]';
const DEDUP_TTL_MS = 48 * 60 * 60 * 1000; // 48h matching Snapchat CAPI dedup window
const DEDUP_MAX_ENTRIES = 10000;

const sentEventIds = new Map();

function pruneDedupCache(now = Date.now()) {
  for (const [key, expiresAt] of sentEventIds.entries()) {
    if (expiresAt <= now) {
      sentEventIds.delete(key);
    }
  }
  while (sentEventIds.size > DEDUP_MAX_ENTRIES) {
    const oldestKey = sentEventIds.keys().next().value;
    if (!oldestKey) break;
    sentEventIds.delete(oldestKey);
  }
}

function buildDedupKey(companyId, eventType, eventId) {
  if (!eventId) return null;
  const cleanId = String(eventId).trim();
  if (!cleanId) return null;
  return `${String(companyId || 'default')}:${String(eventType || 'EVENT').toUpperCase()}:${cleanId}`;
}

function reserveEventId(companyId, eventType, eventId) {
  const key = buildDedupKey(companyId, eventType, eventId);
  if (!key) return { duplicate: false, key: null };

  const now = Date.now();
  pruneDedupCache(now);

  const existingExpiry = sentEventIds.get(key);
  if (existingExpiry && existingExpiry > now) {
    return { duplicate: true, key };
  }

  sentEventIds.set(key, now + DEDUP_TTL_MS);
  return { duplicate: false, key };
}

function releaseEventId(key) {
  if (key) {
    sentEventIds.delete(key);
  }
}

function clearDedupCache() {
  sentEventIds.clear();
}

function hasProcessedEvent(companyId, eventType, eventId) {
  const key = buildDedupKey(companyId, eventType, eventId);
  if (!key) return false;
  const expiresAt = sentEventIds.get(key);
  return Boolean(expiresAt && expiresAt > Date.now());
}

async function getActiveConfig(companyId) {
  const prisma = getSharedPrismaClient();
  return prisma.snapPixelConfig.findFirst({
    where: { companyId, isActive: true },
    orderBy: { updatedAt: 'desc' },
  });
}

function buildService(config, options = {}) {
  const SnapchatEventsService = require('../snapchatEventsService');
  return new SnapchatEventsService(
    config.pixelId,
    config.accessToken,
    config.testEventCode || null,
    config.apiEndpoint || process.env.SNAPCHAT_EVENTS_API_ENDPOINT || null,
    options.transport || null,
  );
}

function buildEnvFallbackService(options = {}) {
  const pixelId = process.env.SNAPCHAT_EVENTS_PIXEL_ID;
  const accessToken = process.env.SNAPCHAT_EVENTS_ACCESS_TOKEN;
  if (!pixelId || !accessToken) return null;
  return buildService(
    {
      pixelId,
      accessToken,
      testEventCode: process.env.SNAPCHAT_EVENTS_TEST_EVENT_CODE || null,
      apiEndpoint: process.env.SNAPCHAT_EVENTS_API_ENDPOINT || null,
    },
    options,
  );
}

async function resolveService(companyId, options = {}) {
  try {
    const config = await getActiveConfig(companyId);
    if (config) return buildService(config, options);
  } catch (error) {
    console.error(
      LOG_PREFIX,
      'Failed loading active config, falling back to env:',
      error.message,
    );
  }
  return buildEnvFallbackService(options);
}

async function sendEvent(
  companyId,
  eventName,
  userData,
  properties,
  eventId,
  options = {},
) {
  let service = null;
  try {
    service = await resolveService(companyId, options);
  } catch (error) {
    console.error(LOG_PREFIX, 'Failed resolving service:', error.message);
    return { success: false, error: error.message };
  }

  if (!service) {
    console.warn(
      LOG_PREFIX,
      `No config or env fallback for company ${companyId}. Skipping.`,
    );
    return { success: false, skipped: true, reason: 'no_config' };
  }

  const SnapchatEventsService = require('../snapchatEventsService');
  const normalizedEventType =
    SnapchatEventsService.normalizeSnapEventType(eventName);
  const dedup = reserveEventId(companyId, normalizedEventType, eventId);
  if (dedup.duplicate) {
    return {
      success: true,
      skipped: true,
      deduplicated: true,
      reason: 'duplicate_event_id',
    };
  }

  try {
    const payload = service.buildPayload(
      normalizedEventType,
      userData || {},
      properties || {},
      eventId,
    );
    const result = await service.sendEvent(payload);
    if (!result?.success) {
      releaseEventId(dedup.key);
    }
    return result;
  } catch (error) {
    releaseEventId(dedup.key);
    console.error(LOG_PREFIX, `sendEvent(${eventName}) failed:`, error.message);
    return { success: false, error: error.message };
  }
}

async function trackPurchaseForCompany(
  companyId,
  userData,
  order,
  eventId,
  options = {},
) {
  let dedupKey = null;
  try {
    const config = await getActiveConfig(companyId);
    if (!config) {
      return { success: false, skipped: true, reason: 'no_config' };
    }
    if (config.trackPurchase === false) {
      return {
        success: false,
        skipped: true,
        reason: 'track_purchase_disabled',
      };
    }

    const dedup = reserveEventId(companyId, 'PURCHASE', eventId);
    if (dedup.duplicate) {
      return {
        success: true,
        skipped: true,
        deduplicated: true,
        reason: 'duplicate_event_id',
      };
    }
    dedupKey = dedup.key;

    const service = buildService(config, options);
    const result = await service.trackPurchase(userData, order, eventId);
    if (!result?.success) {
      releaseEventId(dedupKey);
    }
    return result;
  } catch (error) {
    releaseEventId(dedupKey);
    console.error(LOG_PREFIX, 'trackPurchaseForCompany failed:', error.message);
    return { success: false, error: error.message };
  }
}

async function trackPageViewForCompany(companyId, userData, eventId, options = {}) {
  let dedupKey = null;
  try {
    const config = await getActiveConfig(companyId);
    if (!config) {
      return { success: false, skipped: true, reason: 'no_config' };
    }
    if (config.trackPageView === false) {
      return {
        success: false,
        skipped: true,
        reason: 'track_page_view_disabled',
      };
    }

    const dedup = reserveEventId(companyId, 'PAGE_VIEW', eventId);
    if (dedup.duplicate) {
      return {
        success: true,
        skipped: true,
        deduplicated: true,
        reason: 'duplicate_event_id',
      };
    }
    dedupKey = dedup.key;

    const service = buildService(config, options);
    const payload = service.buildPayload('PAGE_VIEW', userData || {}, {}, eventId);
    const result = await service.sendEvent(payload);
    if (!result?.success) {
      releaseEventId(dedupKey);
    }
    return result;
  } catch (error) {
    releaseEventId(dedupKey);
    console.error(LOG_PREFIX, 'trackPageViewForCompany failed:', error.message);
    return { success: false, error: error.message };
  }
}

module.exports = {
  getActiveConfig,
  buildService,
  sendEvent,
  trackPurchaseForCompany,
  trackPageViewForCompany,
  clearDedupCache,
  hasProcessedEvent,
};
