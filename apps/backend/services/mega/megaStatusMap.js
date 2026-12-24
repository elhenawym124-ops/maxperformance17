/**
 * Mega (ميجا) status → MaxP legal order status map.
 *
 * Read-only map. Every target is an existing OrderStatus enum value; unknown
 * provider statuses are a no-op (never invent a new merchant status).
 * Primary lookup is the numeric `status_id`; text fallback is used only when
 * no status_id was sent. Code 7 is duplicated in Mega's PDF for two different
 * labels, so it is resolved from the status label.
 */

const FINAL_SYSTEM_STATUSES = new Set([
  'DELIVERED',
  'PARTIALLY_DELIVERED',
  'RETURNED',
  'PARTIALLY_RETURNED',
  'CANCELLED',
  'LOST',
  'REFUNDED',
  'EXCHANGED',
]);

// [status_id, MaxP status, Arabic label, English label]
const MEGA_STATUS_ENTRIES = [
  // Carrier-side queue states after booking. PENDING would put a booked order back in
  // the "new / unconfirmed" queue (confirmation calls, auto-ship ON_ORDER).
  [100, 'PROCESSING', 'بانتظار المكالمة', 'Waiting for the call'],
  [120, 'PROCESSING', 'بانتظار التسليم', 'Waiting for the delivery'],
  [1, 'PROCESSING', 'طلب بيك اب', 'Pickup request'],
  [7, 'PROCESSING', 'استبدال او جلب طرد', 'Exchange or fetch parcel'],
  [7, 'RETURNED', 'تم الارتجاع', 'Returned'],
  [115, 'PROCESSING', 'استلام انتجريشن', 'Integration pickup'],
  [23, 'PROCESSING', 'استلام طرد', 'Parcel received'],
  [122, 'PROCESSING', 'اعادة تشغيل', 'Re-run'],
  [32, 'PROCESSING', 'اعادة تشغيل', 'Re-run'],
  [125, 'PROCESSING', 'استلام في الفرع', 'Received at branch'],
  [700, 'PROCESSING', 'تأكيد الاستلام - عبر الواتساب', 'Pickup confirmed via WhatsApp'],
  [800, 'ON_HOLD', 'تأجيل عبر الواتساب', 'Postponed via WhatsApp'],
  [29, 'SHIPPED', 'تحويلات', 'Transfers'],
  [36, 'PROCESSING', 'تخصيص البيك اب', 'Pickup assigned'],
  [330, 'PROCESSING', 'تخصيص البيك اب', 'Pickup assigned'],
  [18, 'PARTIALLY_DELIVERED', 'تسليم جزئي', 'Partial delivery'],
  [5, 'DELIVERED', 'تسليم ناجح', 'Delivered'],
  [8, 'RETURNED', 'تقفيل مرتجع', 'Return closed'],
  [2, 'SHIPPED', 'تم استلام البيك اب', 'Picked up'],
  [14, 'RETURNED', 'تم الارتجاع للراسل', 'Returned to sender'],
  [3, 'PROCESSING', 'تم الاستلام في المخزن', 'Received at warehouse'],
  [33, 'OUT_FOR_DELIVERY', 'المحاولة الاولى ولم يتم التواصل', 'First attempt - no contact'],
  [34, 'OUT_FOR_DELIVERY', 'المحاولة الثانية ولم يتم التواصل', 'Second attempt - no contact'],
  [35, 'OUT_FOR_DELIVERY', 'المحاولة الثالثة ولم يتم التواصل', 'Third attempt - no contact'],
  [28, 'OUT_FOR_DELIVERY', 'تم تأكيد الافادة', 'Report confirmed'],
  [400, 'SHIPPED', 'توجيه الى منطقة التوزيع', 'Routed to distribution area'],
  [450, 'SHIPPED', 'توجيه من منطقة التوزيع', 'Routed from distribution area'],
  [155, 'RETURNED', 'جاهز للاستلام بواسطة الراسل', 'Ready for sender pickup'],
  [750, 'OUT_FOR_DELIVERY', 'جاهز للاستلام واتساب', 'Ready for pickup via WhatsApp'],
  [25, 'RETURNED', 'رفض الاستلام والدفع', 'Refused receipt and payment'],
  [31, 'RETURNED', 'رفض الاستلام والدفع بدون شحن', 'Refused receipt (no shipping)'],
  [6, 'ON_HOLD', 'شحنة مؤجلة', 'Postponed shipment'],
  [19, 'CANCELLED', 'شحنة ملغاة', 'Cancelled shipment'],
  [24, 'RETURNED', 'طرد مرتجع', 'Returned parcel'],
  [150, 'OUT_FOR_DELIVERY', 'عنوان خطا', 'Wrong address'],
  [13, 'OUT_FOR_DELIVERY', 'فشل التسليم', 'Delivery Failed'],
  [110, 'LOST', 'فقد', 'Lost'],
  [26, 'SHIPPED', 'في الطريق إلي الفرع', 'On the way to branch'],
  [27, 'SHIPPED', 'في الطريق للراسل', 'On the way to sender'],
  [16, 'SHIPPED', 'في الطريق', 'On the way'],
  [37, 'ON_HOLD', 'مؤجلة تم التأكيد', 'Postponed - confirmed'],
  [30, 'SHIPPED', 'في الطريق للمخزن المرتجعات', 'Internal operations - to returns warehouse'],
  [38, 'OUT_FOR_DELIVERY', 'لتاكيد الافاده', 'Report pending'],
  [121, 'OUT_FOR_DELIVERY', 'لم يتم الرد', 'No answer'],
  [4, 'OUT_FOR_DELIVERY', 'قيد التوصيل', 'Out for delivery'],
  [22, 'RETURNED', 'مرتجع استبدال', 'Exchange return'],
  [21, 'PARTIALLY_RETURNED', 'مرتجع جزئي', 'Partial return'],
  [20, 'RETURNED', 'مرتجع و تم دفع الشحن', 'Returned with shipping paid'],
  [105, 'RETURNED', 'مرتجعات', 'Returns'],
  [135, 'SHIPPED', 'مرتجعات فى الطريق', 'Returns in transit'],
];

const normalizeMegaStatusText = (rawStatus) => {
  if (rawStatus === null || rawStatus === undefined) return '';
  return String(rawStatus)
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[\s_\-./\\،,():]+/g, '');
};

const MEGA_STATUS_MAP = {};
const MEGA_STATUS_TEXT_MAP = {};

for (const [id, systemStatus, labelAr, labelEn] of MEGA_STATUS_ENTRIES) {
  const key = String(id);
  if (!MEGA_STATUS_MAP[key]) MEGA_STATUS_MAP[key] = systemStatus;
  for (const label of [labelAr, labelEn]) {
    const normalized = normalizeMegaStatusText(label);
    if (normalized && !MEGA_STATUS_TEXT_MAP[normalized]) {
      MEGA_STATUS_TEXT_MAP[normalized] = systemStatus;
    }
  }
}

Object.freeze(MEGA_STATUS_MAP);
Object.freeze(MEGA_STATUS_TEXT_MAP);

const AMBIGUOUS_EXCHANGE_FETCH_ID = 7;

/**
 * @param {string|number|{statusId?: any, statusAr?: string, statusEn?: string}} input
 * @returns {{ rawStatus: string|null, statusId: string|null, normalizedText: string, mapsToSystem: string|null, isKnown: boolean, isFinal: boolean }}
 */
const mapMegaStatus = (input) => {
  const payload =
    input && typeof input === 'object'
      ? input
      : { statusId: input };
  const { statusId, statusAr, statusEn } = payload || {};

  const rawId =
    statusId === null || statusId === undefined || String(statusId).trim() === ''
      ? null
      : String(statusId).trim();
  const rawStatus = [statusAr, statusEn]
    .map((value) => (value === null || value === undefined ? '' : String(value).trim()))
    .find(Boolean) || (rawId !== null ? statusId : null);
  const normalizedText = normalizeMegaStatusText(
    `${statusAr || ''} ${statusEn || ''}`,
  );

  let mapsToSystem = null;

  if (rawId !== null) {
    if (/^\d+$/.test(rawId)) {
      if (Number(rawId) === AMBIGUOUS_EXCHANGE_FETCH_ID) {
        // Mega uses code 7 for both "تم الارتجاع" (returned) and
        // "استبدال او جلب طرد" (exchange/fetch pickup). Resolve by label; if
        // no label can disambiguate it, stay a safe no-op.
        if (/ارتجاع|ارجاع|return/.test(normalizedText)) {
          mapsToSystem = 'RETURNED';
        } else if (/استبدال|جلب|exchange|fetch/.test(normalizedText)) {
          mapsToSystem = 'PROCESSING';
        }
      } else if (Object.prototype.hasOwnProperty.call(MEGA_STATUS_MAP, rawId)) {
        mapsToSystem = MEGA_STATUS_MAP[rawId];
      }
    }
    // A numeric status_id that is not in the map is always a no-op.
  } else if (normalizedText) {
    mapsToSystem = MEGA_STATUS_TEXT_MAP[normalizedText] || null;
  }

  return {
    rawStatus: rawStatus === null || rawStatus === undefined ? null : String(rawStatus),
    statusId: rawId,
    rawKey:
      rawId === null
        ? null
        : rawId === String(AMBIGUOUS_EXCHANGE_FETCH_ID)
          ? `7:${mapsToSystem === 'RETURNED' ? 'RETURNED' : mapsToSystem === 'PROCESSING' ? 'PROCESSING' : 'UNKNOWN'}`
          : rawId,
    normalizedText,
    mapsToSystem,
    isKnown: Boolean(mapsToSystem),
    isFinal: Boolean(mapsToSystem && FINAL_SYSTEM_STATUSES.has(mapsToSystem)),
  };
};

module.exports = {
  MEGA_STATUS_ENTRIES,
  MEGA_STATUS_MAP,
  MEGA_STATUS_TEXT_MAP,
  FINAL_SYSTEM_STATUSES,
  normalizeMegaStatusText,
  mapMegaStatus,
};
