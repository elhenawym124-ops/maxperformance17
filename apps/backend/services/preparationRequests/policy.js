'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');

const WORK_STAGES = new Set([
  'PROCESSING', 'PREPARING', 'QUALITY_CHECK', 'PACKAGED', 'PACKED', 'READY', 'READY_TO_SHIP',
]);
// Packed or checked with the old contents: an applied edit sends it back to PREPARING.
const REPACK_STAGES = new Set(['QUALITY_CHECK', 'PACKAGED', 'PACKED', 'READY', 'READY_TO_SHIP']);
// The parcel is out of the warehouse: a request has nothing to stop any more.
const OUT_STATUSES = new Set([
  'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED', 'PARTIALLY_DELIVERED', 'RETURNED', 'PARTIALLY_RETURNED',
  'REFUNDED', 'PARTIALLY_REFUNDED', 'EXCHANGED', 'LOST',
]);
const DEAD_STATUSES = new Set(['CANCELLED', 'DUPLICATE_ORDER', 'TRASH']);

const REJECT_REASONS = {
  CANCEL: {
    WITH_CARRIER: 'الطرد اتسلّم لشركة الشحن',
    CUSTOMER_KEEPS: 'العميل رجع في كلامه',
  },
  EDIT: {
    SIZE_UNAVAILABLE: 'المقاس مش متوفر',
    COLOR_UNAVAILABLE: 'اللون مش متوفر',
    WITH_CARRIER: 'الطرد اتسلّم لشركة الشحن',
    WRONG_EDIT: 'بيانات التعديل غلط',
  },
};
const SHIPPED_MEANWHILE = 'SHIPPED_MEANWHILE';
const rejectReasonLabel = (type, code) =>
  (code === SHIPPED_MEANWHILE ? 'شركة الشحن استلمته قبل الرد' : REJECT_REASONS[type]?.[code] || code || null);

const upper = (value) => String(value || '').trim().toUpperCase();

const parseObject = (value) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const CACHE_MS = 30 * 1000;
const cache = new Map();

/** A switch in the preparation settings. Off until the company turns it on. */
const hasSetting = async (companyId, key, prisma = getSharedPrismaClient()) => {
  if (!companyId || typeof prisma?.company?.findUnique !== 'function') return false;
  let hit = cache.get(companyId);
  if (!hit || hit.until <= Date.now()) {
    const company = await prisma.company.findUnique({ where: { id: companyId }, select: { settings: true } });
    hit = { settings: parseObject(company?.settings).orderPreparation || {}, until: Date.now() + CACHE_MS };
    cache.set(companyId, hit);
  }
  return hit.settings[key] === true;
};

const isEnabled = (companyId, prisma) => hasSetting(companyId, 'changeRequests', prisma);

const currentStage = (order) => {
  const status = upper(order?.status);
  const prepared = upper(parseObject(order?.metadata).preparationStatus);
  return prepared && !DEAD_STATUSES.has(status) && !OUT_STATUSES.has(status) ? prepared : status;
};

/**
 * Did the warehouse start? A work stage, or the invoice is already on paper: every Swan order cancelled
 * after printing left with the carrier, none of those cancelled before it did.
 * Returns the stage, or null when it has not started or is already out.
 */
const startedStage = (order, printCount = 0) => {
  const status = upper(order?.status);
  if (!status || DEAD_STATUSES.has(status) || OUT_STATUSES.has(status)) return null;
  const stage = currentStage(order);
  return WORK_STAGES.has(stage) || Number(printCount) > 0 ? stage : null;
};

const isDeadOrder = (order) => DEAD_STATUSES.has(upper(order?.status));

module.exports = {
  WORK_STAGES,
  REPACK_STAGES,
  OUT_STATUSES,
  DEAD_STATUSES,
  REJECT_REASONS,
  SHIPPED_MEANWHILE,
  rejectReasonLabel,
  hasSetting,
  isEnabled,
  currentStage,
  startedStage,
  isDeadOrder,
  parseObject,
  upper,
  _clearCache: () => cache.clear(),
};
