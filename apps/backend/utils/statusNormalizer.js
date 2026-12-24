/**
 * 🚚 Central Backend Status Normalizer (Single Source of Truth)
 * Maps all raw statuses, webhook payloads, and API filters to canonical Turbo codes 1..13
 * and valid system OrderStatus & PaymentStatus enums.
 */

const { STATUS_FILTER_ALIASES } = require('./turbo/constants');

const CANONICAL_TURBO_MAP = {
  // Saved locally / Created (تجهيز التاجر) — لم يُسلَّم لتربو بعد
  'created': 'turbo_saved',
  'turbo_saved': 'turbo_saved',
  'booked': 'turbo_sent',

  // Turbo status_code 1 = "قيد الانتظار" (البوليصة حُجِزت وبانتظار استلام المندوب).
  // PRODUCTION-FIX (turbo-code1-unify): كان بين,map لـ turbo_saved بينما النص العربي
  // "قيد الانتظار" بين,map لـ turbo_sent — نفس الحالة بقع في تصنيفين مختلفين حسب
  // مصدر التحديث (رقم من الويب هوك / نص من الـ API). وحّدناها على turbo_sent.
  'status_1': 'turbo_sent',
  '1': 'turbo_sent',

  // Code 2: Sent / Waiting Pickup (قيد الانتظار / مرسلة لتربو)
  'turbo_sent': 'turbo_sent',
  'sent': 'turbo_sent',
  'waiting': 'turbo_sent',
  'pending': 'turbo_sent',
  'قيد الانتظار': 'turbo_sent',
  'قيد الإنتظار': 'turbo_sent',
  'انتظار': 'turbo_sent',
  'بانتظار الاستلام': 'turbo_sent',
  'بانتظار المندوب': 'turbo_sent',
  'في انتظاري التسليم لتربو': 'turbo_sent',
  'في انتظار التسليم لتربو': 'turbo_sent',
  'في انتظار التسليم': 'turbo_sent',
  'في انتظار استلام مندوب تربو': 'turbo_sent',
  'تسليم لتربو': 'turbo_sent',
  'status_2': 'turbo_sent',
  '2': 'turbo_sent',

  // Code 3: Branch Processing (قيد التنفيذ بالفرع)
  'processing': 'processing',
  'preparing': 'processing',
  'underway': 'processing',
  'accepted': 'processing',
  'قيد التنفيذ': 'processing',
  'قيد التنفيذ بالفرع': 'processing',
  'تنفيذ': 'processing',
  'المقبوله': 'processing',
  'status_3': 'processing',
  '3': 'processing',

  // Code 4: Out for delivery / Captain (مسلمة للمندوب)
  'out_for_delivery': 'out_for_delivery',
  'under delivery': 'out_for_delivery',
  'with captain': 'out_for_delivery',
  'in transit': 'out_for_delivery',
  'shipped': 'out_for_delivery',
  'مسلمة للمندوب': 'out_for_delivery',
  'status_4': 'out_for_delivery',
  '4': 'out_for_delivery',

  // Code 5: Returned to Company (مرتجعات بالشركة)
  'returned_to_company': 'returned_to_company',
  'returned with company': 'returned_to_company',
  'مرتجع مع الشركة': 'returned_to_company',
  'مرتجعات بالشركة': 'returned_to_company',
  'راجع بالشركة': 'returned_to_company',
  'status_5': 'returned_to_company',
  'status_14': 'returned_to_company',
  '5': 'returned_to_company',
  '14': 'returned_to_company',

  // Code 6: Cancelled (ملغي من الشحن)
  'cancelled': 'cancelled',
  'ملغي من الشحن': 'cancelled',
  'ملغي': 'cancelled',
  'ملغية': 'cancelled',
  'status_6': 'cancelled',
  '6': 'cancelled',
  'مرتجعة': 'returned_to_customer',

  // Code 7: Delivered (تم التسليم)
  'delivered': 'delivered',
  'تم التسليم': 'delivered',
  'تسليم': 'delivered',
  'تم الاستلام': 'delivered',
  'status_7': 'delivered',
  '7': 'delivered',

  // Code 8: Remitted (تم التوريد والتحصيل)
  'remitted': 'remitted',
  'supplied': 'remitted',
  'تم التوريد والتحصيل': 'remitted',
  'موردة': 'remitted',
  'status_8': 'remitted',
  'status_19': 'remitted',
  '8': 'remitted',
  '19': 'remitted',

  // Code 9: Archived (شحنة محذوفة)
  'archived': 'archived',
  'status_9': 'archived',
  '9': 'archived',

  // Code 10: Returned Resent (معاد إرسالها)
  'returned_resent': 'returned_resent',
  'معاد إرسالها': 'returned_resent',
  'status_10': 'returned_resent',
  'status_15': 'returned_resent',
  '10': 'returned_resent',
  '15': 'returned_resent',

  // Code 11: Returned Missing (مرتجع مفقود)
  'returned_missing': 'returned_missing',
  'lost': 'returned_missing',
  'مرتجع مفقود': 'returned_missing',
  'status_11': 'returned_missing',
  'status_16': 'returned_missing',
  '11': 'returned_missing',
  '16': 'returned_missing',

  // Code 12: Returned Destroyed (مرتجع معدوم)
  'returned_destroyed': 'returned_destroyed',
  'مرتجع معدوم': 'returned_destroyed',
  'status_12': 'returned_destroyed',
  'status_17': 'returned_destroyed',
  '12': 'returned_destroyed',
  '17': 'returned_destroyed',

  // Code 20: Returned Received (مرتجعات وصلتني)
  'returned_received': 'returned_received',
  'مرتجعات وصلتني': 'returned_received',
  'status_20': 'returned_received',
  '20': 'returned_received',

  // Code 13: Delayed (مؤجلة مع المندوب)
  'delayed': 'delayed',
  'on hold': 'delayed',
  'failed delivery': 'delayed',
  'rescheduled': 'delayed',
  'مؤجلة': 'delayed',
  'مؤجله': 'delayed',
  'مؤجل': 'delayed',
  'تأجيل': 'delayed',
  'مؤجلة مع المندوب': 'delayed',
  'قيد الانتظار مع المندوب': 'delayed',
  'status_13': 'delayed',
  '13': 'delayed',

  // Code 18: Incomplete (غير مكتملة)
  'incomplete': 'incomplete',
  'غير مكتملة': 'incomplete',
  'status_18': 'incomplete',
  '18': 'incomplete',
  // كود 99 من /search-order = "غير مكتملة" في تربو (لايف 2026-10-17)
  '99': 'incomplete',
};

const SYSTEM_STATUS_MAPPING = {
  'turbo_saved': { orderStatus: null, paymentStatus: null },
  'turbo_sent': { orderStatus: null, paymentStatus: null },
  'processing': { orderStatus: 'PROCESSING', paymentStatus: null },
  'out_for_delivery': { orderStatus: 'SHIPPED', paymentStatus: null },
  'delivered': { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
  'remitted': { orderStatus: 'DELIVERED', paymentStatus: 'COMPLETED' },
  'returned_to_company': { orderStatus: 'RETURNED', paymentStatus: null },
  'returned_received': { orderStatus: 'RETURNED', paymentStatus: null },
  'returned_to_customer': { orderStatus: 'RETURNED', paymentStatus: null },
  'returned_resent': { orderStatus: 'SHIPPED', paymentStatus: null },
  'returned_missing': { orderStatus: 'RETURNED', paymentStatus: null },
  'returned_destroyed': { orderStatus: 'RETURNED', paymentStatus: null },
  'cancelled': { orderStatus: 'CANCELLED', paymentStatus: null },
  'delayed': { orderStatus: 'SHIPPED', paymentStatus: null },
  'incomplete': { orderStatus: null, paymentStatus: null },
  'archived': { orderStatus: null, paymentStatus: null }
};

const normalizeTurboStatus = (rawStatus) => {
  if (!rawStatus) return 'turbo_saved';
  const key = String(rawStatus).toLowerCase().trim();
  if (CANONICAL_TURBO_MAP[key]) return CANONICAL_TURBO_MAP[key];

  // Specific substring checks first (avoid generic substring hijacking)
  if (key.includes('مرتجعة للعميل') || key.includes('للعميل')) return 'returned_to_customer';
  if (key.includes('وصلتني') || key.includes('وصلت الشحنة للمرسل')) return 'returned_received';
  if (key.includes('معاد إرسال') || key.includes('معاد ارسال') || key.includes('اعادة ارسال') || key.includes('إعادة إرسال')) return 'returned_resent';
  if (key.includes('مفقود') || key.includes('ضائع')) return 'returned_missing';
  if (key.includes('معدوم') || key.includes('تالف') || key.includes('إعدام') || key.includes('تلف')) return 'returned_destroyed';
  if (key.includes('تسليم') || key.includes('استلام')) return 'delivered';
  if (key.includes('موردة') || key.includes('توريد') || key.includes('تحصيل')) return 'remitted';
  if (key.includes('غير مكتمل')) return 'incomplete';
  if (key.includes('مؤجل') || key.includes('تأجيل')) return 'delayed';
  if (key.includes('ملغي') || key.includes('إلغاء')) return 'cancelled';
  if (key.includes('تنفيذ')) return 'processing';
  if (key.includes('مندوب') || key.includes('كابتن') || key.includes('توزيع') || key.includes('في الطريق')) return 'out_for_delivery';
  if (key.includes('انتظار') || key.includes('بانتظار') || key.includes('التسليم لتربو')) return 'turbo_sent';

  // Generic fallback checks last
  if (key.includes('مرتجع') || key.includes('مسترجع') || key.includes('راجع')) return 'returned_to_company';

  return key;
};

/**
 * Maps any raw Turbo status code/string to the canonical Turbo status string
 * and valid system OrderStatus & PaymentStatus enums.
 */
const getSystemStatusFromTurbo = (rawStatus) => {
  const canonical = normalizeTurboStatus(rawStatus);
  const mapped = SYSTEM_STATUS_MAPPING[canonical] || { orderStatus: null, paymentStatus: null };
  return {
    canonicalTurboStatus: canonical,
    orderStatus: mapped.orderStatus,
    paymentStatus: mapped.paymentStatus
  };
};

/**
 * Maps a raw Turbo status using per-company custom mapping, falling back to the hard-coded defaults.
 * @param {string} rawStatus - Raw status from Turbo API/webhook
 * @param {Object|null} customMapping - Per-company mapping { turboStatus: { orderStatus: 'STATUS' } }
 */
const getSystemStatusFromTurboWithCustomMapping = (rawStatus, customMapping) => {
  const canonical = normalizeTurboStatus(rawStatus);
  const defaultResult = getSystemStatusFromTurbo(rawStatus);

  // A configured `{ orderStatus: null }` means "leave the order status alone".
  // Do not treat it as missing configuration and fall back to the default mapping.
  if (
    customMapping &&
    Object.prototype.hasOwnProperty.call(customMapping, canonical) &&
    customMapping[canonical] !== null &&
    typeof customMapping[canonical] === 'object'
  ) {
    const entry = customMapping[canonical];
    const mappedOrderStatus = entry.orderStatus || null;
    const hasExplicitPaymentStatus = Object.prototype.hasOwnProperty.call(entry, 'paymentStatus');
    const mappedPaymentStatus = hasExplicitPaymentStatus
      ? entry.paymentStatus || null
      : mappedOrderStatus === 'DELIVERED'
        ? 'COMPLETED'
        : null;
    return {
      canonicalTurboStatus: canonical,
      orderStatus: mappedOrderStatus,
      paymentStatus: mappedPaymentStatus,
    };
  }

  return defaultResult;
};

/**
 * Returns the list of canonical Turbo statuses with Arabic labels for the UI.
 */
const TURBO_STATUS_DEFINITIONS = {
  turbo_saved: { labelAr: 'تم الحفظ (بانتظار الإرسال)', labelEn: 'Saved (Pending Send)' },
  turbo_sent: { labelAr: 'مرسلة لتربو', labelEn: 'Sent to Turbo' },
  processing: { labelAr: 'قيد التنفيذ بالفرع', labelEn: 'Branch Processing' },
  out_for_delivery: { labelAr: 'مسلمة للمندوب', labelEn: 'Out for Delivery' },
  delivered: { labelAr: 'تم التسليم', labelEn: 'Delivered' },
  remitted: { labelAr: 'تم التوريد والتحصيل', labelEn: 'Remitted' },
  returned_to_company: { labelAr: 'مرتجعات بالشركة', labelEn: 'Returned to Company' },
  returned_received: { labelAr: 'مرتجعات وصلتني', labelEn: 'Returned Received' },
  returned_to_customer: { labelAr: 'مرتجعة للعميل', labelEn: 'Returned to Customer' },
  returned_resent: { labelAr: 'معاد إرسالها', labelEn: 'Returned Resent' },
  returned_missing: { labelAr: 'مرتجع مفقود', labelEn: 'Returned Missing' },
  returned_destroyed: { labelAr: 'مرتجع معدوم', labelEn: 'Returned Destroyed' },
  cancelled: { labelAr: 'ملغي', labelEn: 'Cancelled' },
  delayed: { labelAr: 'مؤجلة', labelEn: 'Delayed' },
  incomplete: { labelAr: 'غير مكتملة', labelEn: 'Incomplete' },
  archived: { labelAr: 'مؤرشفة', labelEn: 'Archived' }
};

/**
 * Canonical operational shipment stages used by the stage cards, the list filter,
 * and the per-stage metrics. Keep the legacy Turbo keys for API/UI compatibility,
 * but drive them from the same status aliases for every carrier.
 */
const CARRIER_STAGE_KEYS = Object.freeze([
  'incomplete',
  'turbo_sent',
  'processing',
  'out_for_delivery',
  'delayed',
  'delivered',
  'returned_to_company',
  'returned_to_customer',
  'returned_received',
  'returned_resent',
  'returned_missing',
  'returned_destroyed',
  'remitted',
  'cancelled',
  'archived',
]);

// STATUS_FILTER_ALIASES is the legacy Turbo list. Extend it with the statuses emitted
// by the other live carrier maps (Bosta, QP Express, Hashtag, LG Express, Mega) and
// by the shared carrierStatusSync table.
const CARRIER_STAGE_EXTRA_ALIASES = Object.freeze({
  incomplete: ['unknown', 'unclassified'],
  turbo_sent: ['new', 'pickup_requested', 'waiting_for_pickup'],
  processing: [
    'confirmed',
    'picked',
    'picked_up',
    'received',
    'received_at_warehouse',
    'at_warehouse',
    'in_warehouse',
    'under_preparation',
    'ready_to_ship',
  ],
  out_for_delivery: [
    'dispatched',
    'with_courier',
    'with_delegate',
    'under_delivery',
    'on_the_way',
    'on_the_road',
    'transit',
    'in_transit_between_hubs',
  ],
  delayed: ['postponed', 'exception', 'failed', 'failed_delivery', 'delivery_failed', 'rescheduled', 'failed_attempt'],
  delivered: [
    'partially_delivered',
    'partial_delivery',
    'partial_delivered',
    'delivery_success',
    'delivered_to_customer',
    'exchanged',
  ],
  returned_to_company: [
    'returned_at_company',
    'returned_to_sender',
    'returned_to_business',
    'partially_returned',
    'partial_returned',
    'refunded',
  ],
  returned_to_customer: [],
  returned_received: [],
  returned_resent: [],
  returned_missing: ['missing', 'investigation'],
  returned_destroyed: ['damaged'],
  remitted: [],
  cancelled: ['rejected'],
  archived: [],
});

const CARRIER_STAGE_STATUS_ALIASES = Object.freeze(
  Object.fromEntries(
    CARRIER_STAGE_KEYS.map((stage) => {
      const legacy = STATUS_FILTER_ALIASES[stage] || [];
      const savedAliases = stage === 'turbo_sent' ? (STATUS_FILTER_ALIASES.turbo_saved || []) : [];
      const extras = CARRIER_STAGE_EXTRA_ALIASES[stage] || [];
      return [stage, Object.freeze([...new Set([...legacy, ...savedAliases, ...extras])])];
    }),
  ),
);

const normalizeCarrierStageStatus = (rawStatus) =>
  String(rawStatus ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[\s_\-./\\]+/g, '');

const CARRIER_STAGE_BY_STATUS = new Map();
for (const stage of CARRIER_STAGE_KEYS) {
  for (const alias of CARRIER_STAGE_STATUS_ALIASES[stage]) {
    const key = normalizeCarrierStageStatus(alias);
    if (key && !CARRIER_STAGE_BY_STATUS.has(key)) CARRIER_STAGE_BY_STATUS.set(key, stage);
  }
}

/**
 * Returns the raw statuses that the stage filter must accept for a stage.
 * The caller can pass these to Prisma (`status: { in: candidates }`) and get
 * exactly the same result set as classifyCarrierShipmentStage().
 *
 * @param {string} stageKey
 * @returns {string[]|null} null when stageKey is not a canonical stage.
 */
const getCarrierStageStatusCandidates = (stageKey) => {
  const aliases = CARRIER_STAGE_STATUS_ALIASES[String(stageKey || '').toLowerCase()];
  if (!aliases) return null;
  const candidates = new Set();
  for (const alias of aliases) {
    const value = String(alias ?? '').trim();
    if (!value) continue;
    candidates.add(value);
    candidates.add(value.toLowerCase());
    candidates.add(value.toUpperCase());
  }
  return [...candidates];
};

/**
 * 🎯 Unified Carrier Shipment Stage Classifier (single source of truth)
 *
 * Every raw shipment status — Turbo, Bosta, QP Express, Hashtag, LG Express, Mega,
 * or the shared carrierStatusSync table — resolves to one canonical stage here.
 * The stage metrics and the list filter both read from this mapping, so a card's
 * count is the number of rows returned when that card is clicked.
 *
 * Do NOT pass `order.turboShipmentStatus` here for non-Turbo carriers: it is a
 * Turbo-only legacy field and can override the carrier's own status.
 *
 * @param {string|null} rawStatus - prisma.shipment.status
 * @returns {string} One of CARRIER_STAGE_KEYS
 */
const classifyCarrierShipmentStage = (rawStatus) => {
  const s = String(rawStatus || '').toLowerCase().trim();
  if (!s) return 'incomplete';

  const byAlias = CARRIER_STAGE_BY_STATUS.get(normalizeCarrierStageStatus(s));
  if (byAlias) return byAlias;

  // Arabic descriptive statuses that are not exact provider codes.
  if (s.includes('غير مكتمل')) return 'incomplete';
  if (s.includes('مرتجعة للعميل') || s.includes('للعميل')) return 'returned_to_customer';
  if (s.includes('وصلتني') || s.includes('وصلت الشحنة للمرسل')) return 'returned_received';
  if (s.includes('معاد إرسال') || s.includes('معاد ارسال') || s.includes('اعادة ارسال') || s.includes('إعادة إرسال')) return 'returned_resent';
  if (s.includes('مفقود') || s.includes('ضائع')) return 'returned_missing';
  if (s.includes('معدوم') || s.includes('تالف') || s.includes('إعدام') || s.includes('تلف')) return 'returned_destroyed';
  if (s.includes('تسليم') || s.includes('استلام')) return 'delivered';
  if (s.includes('موردة') || s.includes('توريد') || s.includes('تحصيل')) return 'remitted';
  if (s.includes('مؤجل') || s.includes('تأجيل') || s.includes('معلق')) return 'delayed';
  if (s.includes('ملغي') || s.includes('إلغاء')) return 'cancelled';
  if (s.includes('تنفيذ') || s.includes('المقبوله')) return 'processing';
  if (s.includes('مندوب') || s.includes('كابتن') || s.includes('توزيع') || s.includes('في الطريق')) return 'out_for_delivery';
  if (s.includes('انتظار') || s.includes('بانتظار') || s.includes('التسليم لتربو')) return 'turbo_sent';
  if (s.includes('مرتجع') || s.includes('مسترجع') || s.includes('راجع')) return 'returned_to_company';

  return 'incomplete';
};

module.exports = {
  CANONICAL_TURBO_MAP,
  SYSTEM_STATUS_MAPPING,
  TURBO_STATUS_DEFINITIONS,
  normalizeTurboStatus,
  getSystemStatusFromTurbo,
  getSystemStatusFromTurboWithCustomMapping,
  classifyCarrierShipmentStage,
  CARRIER_STAGE_KEYS,
  CARRIER_STAGE_STATUS_ALIASES,
  getCarrierStageStatusCandidates,
};
