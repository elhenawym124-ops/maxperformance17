/**
 * Per-provider carrier status mapping.
 *
 * The carrier status (the string each provider adapter already computes) stays
 * separate from the merchant-facing order/payment status. A mapping entry only
 * changes what is written to the order; it never changes the shipment stage.
 */

const {
  TURBO_STATUS_DEFINITIONS,
  SYSTEM_STATUS_MAPPING,
} = require('../../utils/statusNormalizer');
const { MEGA_STATUS_ENTRIES } = require('../mega/megaStatusMap');

const PAYMENT_STATUS_OPTIONS = Object.freeze([
  { value: 'PENDING', labelAr: 'قيد الانتظار', labelEn: 'Pending' },
  { value: 'COMPLETED', labelAr: 'مكتمل', labelEn: 'Completed' },
  { value: 'PARTIALLY_PAID', labelAr: 'مدفوع جزئياً', labelEn: 'Partially paid' },
  { value: 'FAILED', labelAr: 'فشل الدفع', labelEn: 'Failed' },
  { value: 'REFUNDED', labelAr: 'مسترد', labelEn: 'Refunded' },
]);

const PAYMENT_STATUSES = new Set(PAYMENT_STATUS_OPTIONS.map((item) => item.value));

// A mapping may move payment forward, but a late/duplicate carrier event must
// never turn an already-paid or refunded order back into unpaid/partially paid.
const ALLOWED_PAYMENT_TRANSITIONS = Object.freeze({
  PENDING: new Set(['PARTIALLY_PAID', 'COMPLETED', 'FAILED', 'REFUNDED']),
  PARTIALLY_PAID: new Set(['COMPLETED', 'REFUNDED']),
  COMPLETED: new Set(['REFUNDED']),
  FAILED: new Set(['PENDING', 'PARTIALLY_PAID', 'COMPLETED', 'REFUNDED']),
  REFUNDED: new Set(),
});

const makeStatus = (
  key,
  labelAr,
  labelEn,
  defaultOrderStatus = null,
  defaultPaymentStatus = null,
) => ({
  key,
  labelAr,
  labelEn,
  defaultOrderStatus: defaultOrderStatus || null,
  defaultPaymentStatus: defaultPaymentStatus || null,
});

const fromPairs = (rows) =>
  rows.map(([key, labelAr, labelEn, orderStatus = null, paymentStatus = null]) =>
    makeStatus(key, labelAr, labelEn, orderStatus, paymentStatus),
  );

const TURBO_STATUSES = Object.keys(SYSTEM_STATUS_MAPPING).map((key) => {
  const definition = TURBO_STATUS_DEFINITIONS[key] || {};
  const mapping = SYSTEM_STATUS_MAPPING[key];
  return makeStatus(
    key.toUpperCase(),
    definition.labelAr || key,
    definition.labelEn || key,
    mapping.orderStatus,
    mapping.paymentStatus,
  );
});

// Mega reports roughly 47 distinct carrier statuses, many of which collapse into
// the same coarse bucket above. Keep their raw identities so a merchant can
// override one raw status (e.g. "Wrong address") without changing the whole
// "Out for delivery" bucket.
const MEGA_RAW_STATUSES = (() => {
  const seen = new Set();
  const rows = [];
  for (const [statusId, bucket, labelAr, labelEn] of MEGA_STATUS_ENTRIES) {
    const id = String(statusId);
    const key = id === '7' ? `7:${bucket === 'RETURNED' ? 'RETURNED' : 'PROCESSING'}` : id;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(Object.freeze({ key, statusId: id, bucket, labelAr, labelEn }));
  }
  return Object.freeze(rows);
})();

const PROVIDER_PROFILES = Object.freeze({
  TURBO: Object.freeze({ providerKey: 'TURBO', statuses: Object.freeze(TURBO_STATUSES) }),
  MEGA: Object.freeze({
    providerKey: 'MEGA',
    rawStatuses: MEGA_RAW_STATUSES,
    statuses: Object.freeze(
      fromPairs([
        ['PROCESSING', 'قيد التنفيذ', 'Processing', 'PROCESSING'],
        ['SHIPPED', 'تم الشحن', 'Shipped', 'SHIPPED'],
        ['OUT_FOR_DELIVERY', 'خرج للتوصيل', 'Out for delivery', 'OUT_FOR_DELIVERY'],
        ['DELIVERED', 'تم التسليم', 'Delivered', 'DELIVERED', 'COMPLETED'],
        ['ON_HOLD', 'مؤجلة', 'On hold', 'ON_HOLD'],
        ['RETURNED', 'مرتجع', 'Returned', 'RETURNED'],
        ['PARTIALLY_DELIVERED', 'تسليم جزئي', 'Partially delivered', 'PARTIALLY_DELIVERED'],
        ['CANCELLED', 'ملغي', 'Cancelled', 'CANCELLED'],
        ['PARTIALLY_RETURNED', 'مرتجع جزئي', 'Partially returned', 'PARTIALLY_RETURNED'],
        ['LOST', 'مفقود', 'Lost', 'LOST'],
      ]),
    ),
  }),
  HASHTAG: Object.freeze({
    providerKey: 'HASHTAG',
    statuses: Object.freeze(
      fromPairs([
        ['PENDING', 'قيد الانتظار', 'Pending', 'PENDING'],
        ['CONFIRMED', 'مؤكد', 'Confirmed', 'CONFIRMED'],
        ['PROCESSING', 'قيد التجهيز', 'Processing', 'PROCESSING'],
        ['SHIPPED', 'تم الشحن', 'Shipped', 'SHIPPED'],
        ['OUT_FOR_DELIVERY', 'خرج للتوصيل', 'Out for delivery', 'OUT_FOR_DELIVERY'],
        ['DELIVERED', 'تم التسليم', 'Delivered', 'DELIVERED'],
        ['PARTIALLY_DELIVERED', 'تسليم جزئي', 'Partially delivered', 'PARTIALLY_DELIVERED'],
        ['RETURNED', 'مرتجع', 'Returned', 'RETURNED'],
        ['PARTIALLY_RETURNED', 'مرتجع جزئي', 'Partially returned', 'PARTIALLY_RETURNED'],
        ['CANCELLED', 'ملغي', 'Cancelled', 'CANCELLED'],
        ['LOST', 'مفقود', 'Lost', 'LOST'],
        ['EXCHANGED', 'استبدال', 'Exchanged', 'EXCHANGED'],
        ['REFUNDED', 'مسترد', 'Refunded', 'REFUNDED'],
        ['ON_HOLD', 'مؤجل', 'On hold', 'ON_HOLD'],
      ]),
    ),
  }),
  BOSTA: Object.freeze({
    providerKey: 'BOSTA',
    statuses: Object.freeze(
      fromPairs([
        ['PENDING', 'بانتظار الاستلام', 'Pending pickup'],
        ['PROCESSING', 'قيد التجهيز', 'Processing'],
        ['IN_TRANSIT', 'في الطريق', 'In transit', 'SHIPPED'],
        ['OUT_FOR_DELIVERY', 'خرج للتوصيل', 'Out for delivery', 'SHIPPED'],
        ['DELIVERED', 'تم التسليم', 'Delivered', 'DELIVERED'],
        ['CANCELLED', 'ملغي', 'Cancelled', 'CANCELLED'],
        ['EXCEPTION', 'استثناء', 'Exception'],
        ['RETURNED', 'مرتجع', 'Returned', 'RETURNED'],
        ['LOST', 'مفقود', 'Lost'],
        ['DAMAGED', 'تالف', 'Damaged'],
        ['INVESTIGATION', 'قيد التحقيق', 'Investigation'],
      ]),
    ),
  }),
  QP_EXPRESS: Object.freeze({
    providerKey: 'QP_EXPRESS',
    statuses: Object.freeze(
      fromPairs([
        ['PENDING', 'طلب جديد', 'New request'],
        ['OUT_FOR_DELIVERY', 'خرج للتوصيل', 'Out for delivery', 'SHIPPED'],
        ['DELIVERED', 'تم التسليم', 'Delivered', 'DELIVERED'],
        ['POSTPONED', 'مؤجل', 'Postponed'],
        ['RETURNED', 'مرتجع', 'Returned', 'RETURNED'],
        ['CANCELLED', 'ملغي', 'Cancelled', 'CANCELLED'],
        ['ARCHIVED', 'مؤرشف', 'Archived'],
        ['UNKNOWN', 'غير محدد', 'Unknown'],
      ]),
    ),
  }),
  LG_EXPRESS: Object.freeze({
    providerKey: 'LG_EXPRESS',
    statuses: Object.freeze(
      fromPairs([
        ['CREATED', 'طلب جديد', 'Created'],
        ['SHIPPED', 'تم الشحن', 'Shipped', 'SHIPPED'],
        ['OUT_FOR_DELIVERY', 'خرج للتوصيل', 'Out for delivery'],
        ['DELIVERED', 'تم التسليم', 'Delivered', 'DELIVERED'],
        ['RETURNED', 'مرتجع', 'Returned', 'RETURNED'],
        ['CANCELLED', 'ملغي', 'Cancelled', 'CANCELLED'],
      ]),
    ),
  }),
});

const normalizeKey = (value) => String(value || '').trim().toUpperCase();

const parseSettings = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

const cloneMapping = (mapping) =>
  Object.fromEntries(
    Object.entries(mapping || {}).map(([key, value]) => [
      key,
      {
        orderStatus: value?.orderStatus ?? null,
        paymentStatus: value?.paymentStatus ?? null,
      },
    ]),
  );

const DEFAULT_MAPPINGS = Object.freeze(
  Object.fromEntries(
    Object.entries(PROVIDER_PROFILES).map(([providerKey, profile]) => [
      providerKey,
      Object.fromEntries(
        profile.statuses.map((status) => [
          status.key,
          {
            orderStatus: status.defaultOrderStatus,
            paymentStatus: status.defaultPaymentStatus,
          },
        ]),
      ),
    ]),
  ),
);

const getCarrierStatusProfile = (providerKey) =>
  PROVIDER_PROFILES[normalizeKey(providerKey)] || null;

const getDefaultCarrierMapping = (providerKey) => {
  const defaults = DEFAULT_MAPPINGS[normalizeKey(providerKey)];
  return defaults ? cloneMapping(defaults) : null;
};

const mergeMappingWithDefaults = (providerKey, mapping) => {
  const defaults = getDefaultCarrierMapping(providerKey);
  if (!defaults) return null;
  for (const [key, value] of Object.entries(mapping || {})) {
    if (!Object.prototype.hasOwnProperty.call(defaults, key)) continue;
    defaults[key] = {
      orderStatus: value?.orderStatus ?? null,
      paymentStatus: value?.paymentStatus ?? null,
    };
  }
  return defaults;
};

const sanitizeRawMapping = (profile, rawMapping) => {
  if (!profile?.rawStatuses?.length || !rawMapping || typeof rawMapping !== 'object' || Array.isArray(rawMapping)) {
    return {};
  }
  const allowed = new Set(profile.rawStatuses.map((status) => status.key));
  const clean = {};
  for (const [key, value] of Object.entries(rawMapping)) {
    if (!allowed.has(key)) continue;
    clean[key] = {
      orderStatus: value?.orderStatus ?? null,
      paymentStatus: value?.paymentStatus ?? null,
    };
  }
  return clean;
};

const getLegacyTurboMapping = (profile, defaults, legacyMapping) => {
  if (!legacyMapping || typeof legacyMapping !== 'object') return null;
  let found = false;
  const merged = cloneMapping(defaults);
  for (const status of profile.statuses) {
    const legacyKey = status.key.toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(legacyMapping, legacyKey)) continue;
    const legacyEntry = legacyMapping[legacyKey];
    const orderStatus = legacyEntry?.orderStatus || null;
    merged[status.key] = {
      orderStatus,
      paymentStatus: orderStatus === 'DELIVERED' ? 'COMPLETED' : null,
    };
    found = true;
  }
  return found ? merged : null;
};

/**
 * Pure state builder: accepts either the parsed Company.settings object or its
 * raw JSON string. Legacy `turboStatusMapping` is only a fallback; once a
 * provider has a carrierStatusMappings entry that entry is the source of truth.
 */
const getCarrierStatusMappingState = (providerKey, rawSettings, shippingCompanyId = null) => {
  const profile = getCarrierStatusProfile(providerKey);
  if (!profile) return null;

  const key = normalizeKey(providerKey);
  const settings = parseSettings(rawSettings);
  const defaults = getDefaultCarrierMapping(key);
  const accountId = shippingCompanyId ? String(shippingCompanyId) : null;
  const accountStored = accountId ? settings?.carrierStatusAccountMappings?.[accountId] : null;
  if (
    accountStored &&
    typeof accountStored === 'object' &&
    normalizeKey(accountStored.providerKey || key) === key &&
    accountStored.mapping &&
    typeof accountStored.mapping === 'object'
  ) {
      return {
      providerKey: key,
      profile,
      defaults,
      mapping: mergeMappingWithDefaults(key, accountStored.mapping),
      rawMapping: sanitizeRawMapping(profile, accountStored.rawMapping),
      customized: true,
      updatedAt: accountStored.updatedAt || null,
      updatedBy: accountStored.updatedBy || null,
      updatedByName: accountStored.updatedByName || null,
      history: Array.isArray(accountStored.history) ? accountStored.history.slice(0, 20) : [],
    };
  }

  const stored = settings?.carrierStatusMappings?.[key];

  if (stored && typeof stored === 'object' && stored.mapping && typeof stored.mapping === 'object') {
    return {
      providerKey: key,
      profile,
      defaults,
      mapping: mergeMappingWithDefaults(key, stored.mapping),
      rawMapping: sanitizeRawMapping(profile, stored.rawMapping),
      customized: true,
      updatedAt: stored.updatedAt || null,
      updatedBy: stored.updatedBy || null,
      updatedByName: stored.updatedByName || null,
      history: Array.isArray(stored.history) ? stored.history.slice(0, 20) : [],
    };
  }

  if (key === 'TURBO') {
    const legacyMapping = getLegacyTurboMapping(profile, defaults, settings?.turboStatusMapping);
    if (legacyMapping) {
      return {
        providerKey: key,
        profile,
        defaults,
        mapping: legacyMapping,
        rawMapping: {},
        customized: true,
        updatedAt: null,
        updatedBy: null,
        updatedByName: null,
        history: [],
      };
    }
  }

  return {
    providerKey: key,
    profile,
    defaults,
    mapping: defaults,
    rawMapping: {},
    customized: false,
    updatedAt: null,
    updatedBy: null,
    updatedByName: null,
    history: [],
  };
};

const diffMappings = (previousMapping, nextMapping) => {
  const changes = [];
  for (const key of Object.keys(nextMapping || {})) {
    const before = previousMapping?.[key] || {};
    const after = nextMapping[key];
    const from = {
      orderStatus: before.orderStatus ?? null,
      paymentStatus: before.paymentStatus ?? null,
    };
    const to = {
      orderStatus: after?.orderStatus ?? null,
      paymentStatus: after?.paymentStatus ?? null,
    };
    if (from.orderStatus !== to.orderStatus || from.paymentStatus !== to.paymentStatus) {
      changes.push({ key, from, to });
    }
  }
  return changes;
};

const diffRawMappings = (previousMapping, nextMapping) => {
  const changes = [];
  const keys = new Set([...Object.keys(previousMapping || {}), ...Object.keys(nextMapping || {})]);
  for (const key of keys) {
    const before = previousMapping?.[key] || {};
    const after = nextMapping?.[key] || {};
    const from = {
      orderStatus: before.orderStatus ?? null,
      paymentStatus: before.paymentStatus ?? null,
    };
    const to = {
      orderStatus: after.orderStatus ?? null,
      paymentStatus: after.paymentStatus ?? null,
    };
    if (from.orderStatus !== to.orderStatus || from.paymentStatus !== to.paymentStatus) {
      changes.push({ key, from, to, raw: true });
    }
  }
  return changes;
};

const toLegacyTurboOrderMapping = (mapping) =>
  Object.fromEntries(
    Object.entries(mapping || {}).map(([key, value]) => [
      key.toLowerCase(),
      { orderStatus: value?.orderStatus ?? null },
    ]),
  );

const saveCarrierStatusMapping = async ({
  prisma,
  companyId,
  providerKey,
  mapping,
  actor,
  shippingCompanyId = null,
  rawMapping = undefined,
}) => {
  const key = normalizeKey(providerKey);
  const profile = getCarrierStatusProfile(key);
  if (!profile) return null;
  const accountId = shippingCompanyId ? String(shippingCompanyId) : null;

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseSettings(company?.settings);
  const previousState = getCarrierStatusMappingState(key, settings, accountId);
  const previousStored = accountId
    ? settings?.carrierStatusAccountMappings?.[accountId]
    : settings?.carrierStatusMappings?.[key];
  const cleanMapping = mergeMappingWithDefaults(key, mapping);
  const changes = diffMappings(previousState?.mapping, cleanMapping);
  const previousRawMapping = previousState?.rawMapping || {};
  const nextRawMapping = profile.rawStatuses?.length
    ? sanitizeRawMapping(profile, rawMapping === undefined ? previousRawMapping : rawMapping)
    : {};
  const rawChanges = diffRawMappings(previousRawMapping, nextRawMapping);
  const allChanges = [...changes, ...rawChanges];

  if (allChanges.length === 0) {
    return {
      changed: false,
      state: previousState,
      changes: allChanges,
    };
  }

  const now = new Date().toISOString();
  const actorId = actor?.id || actor?.userId || null;
  const actorName =
    [actor?.firstName, actor?.lastName].filter(Boolean).join(' ').trim() ||
    actor?.name ||
    actor?.email ||
    null;
  const history = [
    { at: now, by: actorId, byName: actorName, changes: allChanges },
    ...(Array.isArray(previousStored?.history) ? previousStored.history : []),
  ].slice(0, 20);

  const storedEntry = {
    ...(accountId ? { providerKey: key } : {}),
    mapping: cleanMapping,
    ...(profile.rawStatuses?.length ? { rawMapping: nextRawMapping } : {}),
    updatedAt: now,
    updatedBy: actorId,
    updatedByName: actorName,
    history,
  };
  const nextSettings = accountId
    ? {
        ...settings,
        carrierStatusAccountMappings: {
          ...(settings.carrierStatusAccountMappings || {}),
          [accountId]: storedEntry,
        },
      }
    : {
        ...settings,
        carrierStatusMappings: {
          ...(settings.carrierStatusMappings || {}),
          [key]: storedEntry,
        },
      };

  // Keep the legacy field in sync for older API consumers and existing tooling.
  if (key === 'TURBO' && !accountId) {
    nextSettings.turboStatusMapping = toLegacyTurboOrderMapping(cleanMapping);
  }

  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(nextSettings) },
  });

  return {
    changed: true,
    state: getCarrierStatusMappingState(key, nextSettings, accountId),
    changes: allChanges,
  };
};

const resetCarrierStatusAccountOverride = async ({ prisma, companyId, shippingCompanyId }) => {
  const accountId = String(shippingCompanyId || '').trim();
  if (!accountId) return { changed: false };
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  const settings = parseSettings(company?.settings);
  if (!settings.carrierStatusAccountMappings?.[accountId]) return { changed: false };
  const nextMappings = { ...settings.carrierStatusAccountMappings };
  delete nextMappings[accountId];
  const nextSettings = { ...settings, carrierStatusAccountMappings: nextMappings };
  await prisma.company.update({
    where: { id: companyId },
    data: { settings: JSON.stringify(nextSettings) },
  });
  return { changed: true };
};

/**
 * Fetch the effective mapping for a carrier inside an event handler/webhook.
 * Returns `{ customized, mapping, ... }`; a non-customized state means callers
 * should keep their existing built-in behavior.
 */
const loadCarrierStatusMappingState = async ({ prisma, companyId, providerKey, shippingCompanyId = null }) => {
  if (!prisma || !companyId) return null;
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { settings: true },
  });
  return getCarrierStatusMappingState(providerKey, company?.settings, shippingCompanyId);
};

const resolveCustomCarrierRule = (state, sourceStatus, rawStatusKey = null) => {
  if (!state?.customized) return null;
  if (rawStatusKey && Object.prototype.hasOwnProperty.call(state.rawMapping || {}, rawStatusKey)) {
    return state.rawMapping[rawStatusKey];
  }
  return state.mapping?.[normalizeKey(sourceStatus)] || null;
};

const canApplyMappedPaymentStatus = (currentStatus, nextStatus) => {
  const current = String(currentStatus || '').trim().toUpperCase();
  const next = String(nextStatus || '').trim().toUpperCase();
  if (!PAYMENT_STATUSES.has(next) || current === next) return false;
  if (!ALLOWED_PAYMENT_TRANSITIONS[current]) return true;
  return ALLOWED_PAYMENT_TRANSITIONS[current].has(next);
};

module.exports = {
  PAYMENT_STATUS_OPTIONS,
  PAYMENT_STATUSES,
  PROVIDER_PROFILES,
  normalizeKey,
  getCarrierStatusProfile,
  getDefaultCarrierMapping,
  getCarrierStatusMappingState,
  loadCarrierStatusMappingState,
  resolveCustomCarrierRule,
  canApplyMappedPaymentStatus,
  diffMappings,
  saveCarrierStatusMapping,
  resetCarrierStatusAccountOverride,
  toLegacyTurboOrderMapping,
};
