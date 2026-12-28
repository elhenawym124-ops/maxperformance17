/**
 * Rules every Demo Day booking path shares (staff, inbox, public form, agent):
 * a usable phone, an event that is still open, and the right customer.
 */
const { toAsciiDigits, toCanonicalE164 } = require('../utils/phoneNormalization');

const EVENT_TYPES = ['DEMO', 'WEBINAR', 'CAMP'];

// Stripping non-digits before converting ٠١٢ used to save an empty phone.
const cleanDemoPhone = (value) => toAsciiDigits(String(value ?? '')).replace(/[^\d+]/g, '').trim();

const isUsableDemoPhone = (phone) => {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 8 && digits.length <= 15;
};

// «10-13» / 12 / «١٢ سنة» → 10 / 12 / 12 ؛ «other» → null
const parseDemoAge = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const match = toAsciiDigits(String(value)).match(/\d+/);
  if (!match) return null;
  const age = parseInt(match[0], 10);
  return age > 0 && age < 120 ? age : null;
};

const childNameKey = (value) => String(value || '')
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

/**
 * Same child under a longer or shorter name: «عمر» and «عمر أحمد محمد» from one phone.
 * Brothers differ in the first name, so only a full prefix counts.
 */
const isSameChildName = (a, b) => {
  const words = (value) => childNameKey(value).replace(/(^|\s)(عبد|ابو)\s+/g, '$1$2').split(' ').filter(Boolean);
  const [short, long] = [words(a), words(b)].sort((x, y) => x.length - y.length);
  return short.length > 0 && short.every((word, i) => word === long[i]);
};

// الفعالية مقفولة؟ (ملغية/خلصت/الوقت عدّى) → مفيش تسجيل جديد
const isDemoEventClosed = (event) => {
  const status = String(event?.status || '').toUpperCase();
  if (status === 'CANCELLED' || status === 'COMPLETED') return true;
  const start = new Date(event?.scheduledAt).getTime();
  if (!Number.isFinite(start)) return false;
  const duration = (parseInt(event?.durationMinutes, 10) || 60) * 60000;
  return start + duration < Date.now();
};

/** Validated { eventType, price }; price belongs to a paid camp only. */
const resolveEventOffer = ({ eventType, price }, current = {}) => {
  const type = eventType === undefined || eventType === null || eventType === ''
    ? (current.eventType || 'DEMO')
    : String(eventType).trim().toUpperCase();
  if (!EVENT_TYPES.includes(type)) return { error: 'نوع الفعالية غير معروف' };
  if (type !== 'CAMP') return { eventType: type, price: null };
  const amount = Number(price === undefined ? current.price : price);
  if (!Number.isFinite(amount) || amount <= 0) return { error: 'سعر الكامب مطلوب' };
  return { eventType: type, price: amount };
};

/**
 * Owner of a booking: whoever holds the phone, else the chat's customer when the
 * number can be theirs. A chat customer with a different phone is somebody else
 * (staff book several families from one open chat).
 */
const findBookingCustomer = async (prisma, { companyId, phone, conversationCustomerId = null }) => {
  const { findCustomerByPhone } = require('../utils/customerIdentity');
  const owner = await findCustomerByPhone(prisma, phone, companyId);
  if (owner || !conversationCustomerId) return owner || null;
  const chatCustomer = await prisma.customer
    .findFirst({ where: { id: conversationCustomerId, companyId } })
    .catch(() => null);
  if (!chatCustomer) return null;
  if (!chatCustomer.phone) return chatCustomer;
  const wanted = toCanonicalE164(phone);
  const known = [chatCustomer.phone, chatCustomer.phone2].filter(Boolean).map(toCanonicalE164);
  return wanted && known.includes(wanted) ? chatCustomer : null;
};

module.exports = {
  EVENT_TYPES,
  cleanDemoPhone,
  isUsableDemoPhone,
  parseDemoAge,
  childNameKey,
  isSameChildName,
  isDemoEventClosed,
  resolveEventOffer,
  findBookingCustomer,
};
