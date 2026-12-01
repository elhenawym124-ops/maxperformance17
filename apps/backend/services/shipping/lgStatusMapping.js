/**
 * LG Express (A2X / Accurate Logistics) status mapping.
 * يُستخدم من الويب هوك ومن السحب الدوري — مصدر واحد للحقيقة.
 *
 * A2X ShipmentStatusCode enum (موثّق من السكيما الحيّة):
 *   PKR PKM PKH PKD RJCT BMR BMT PRP PRPD RITS STD OTD DTR DEX HTR RTS RCV OTR RTRN
 * ملاحظة: لا يوجد O4D ولا CAN — الكود القديم كان يعتمد عليهما فلم يطابق شيئاً.
 */

const DELIVERED_CODES = ['DTR'];
const RETURNED_CODES = ['RTS', 'RTRN', 'HTR', 'BMR', 'BMT', 'OTR'];
const REJECTED_CODES = ['RJCT'];
const OUT_FOR_DELIVERY_CODES = ['OTD'];
const NEW_CODES = ['PKR', 'PKM', 'PKH', 'PKD'];

const DELIVERED_TEXT = /تم التوصيل|تم التسليم|تم الاستلام من العميل/;
const RETURNED_TEXT = /مرتجع|ارتجاع|رجوع/;
const REJECTED_TEXT = /مرفوض|رفض|الغاء|إلغاء/;
const OUT_FOR_DELIVERY_TEXT = /قيد التوصيل|خارج للتوصيل|مع المندوب|جاري التوصيل/;
const NEW_TEXT = /^طلب شحن$|^جديد$/;

/**
 * @param {{ code?: string, name?: string }} input
 * @returns {{ status: string, orderStatus: string|null, reason: string }}
 */
function mapLgStatus({ code, name } = {}) {
  const normCode = String(code || '').toUpperCase().trim();
  const text = String(name || '').trim();

  if (DELIVERED_CODES.includes(normCode) || text.search(DELIVERED_TEXT) !== -1) {
    return { status: 'DELIVERED', orderStatus: 'DELIVERED', reason: 'DELIVERED' };
  }
  if (RETURNED_CODES.includes(normCode) || text.search(RETURNED_TEXT) !== -1) {
    return { status: 'RETURNED', orderStatus: 'RETURNED', reason: 'RETURNED' };
  }
  if (REJECTED_CODES.includes(normCode) || text.search(REJECTED_TEXT) !== -1) {
    return { status: 'CANCELLED', orderStatus: 'CANCELLED', reason: 'CANCELLED' };
  }
  if (OUT_FOR_DELIVERY_CODES.includes(normCode) || text.search(OUT_FOR_DELIVERY_TEXT) !== -1) {
    return { status: 'OUT_FOR_DELIVERY', orderStatus: null, reason: 'OUT_FOR_DELIVERY' };
  }
  if (NEW_CODES.includes(normCode) || text.search(NEW_TEXT) !== -1) {
    return { status: 'CREATED', orderStatus: null, reason: 'CREATED' };
  }

  // أي حالة تشغيلية أخرى (استلام بالمخزن، تجهيز، إلخ) = في الطريق
  return { status: 'SHIPPED', orderStatus: 'SHIPPED', reason: 'IN_TRANSIT' };
}

module.exports = { mapLgStatus };
