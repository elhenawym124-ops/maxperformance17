/**
 * Phone-first lead capture — "الرقم أول ما يوصل، العميل يتعمل/يتحدّث فورًا".
 *
 * Business law (2026-12-09): the customer does NOT have to finish the form.
 * The moment a valid mobile number arrives we attach it to the customer row
 * (one customer per number, company-scoped) and keep the rest of the profile
 * for later. Two entry points share this module:
 *
 *   • capturePhoneFromInboundMessage() — best-effort hook on inbound chat text
 *     (Messenger / Instagram, the channels that give us no phone in the payload).
 *   • upsertCustomerByPhone()          — the agent tool path, exposed through
 *     POST /api/v1/internal/customers/upsert-by-phone.
 *
 * The write always goes through findCustomerByPhone / createCustomerByPhone so
 * this path can never create a duplicate of a number that already exists,
 * whichever screen (order, form, demo day, inbox) created it first.
 */
const { toAsciiDigits, stripPhone, toCanonicalE164 } = require('./phoneNormalization');
const { findCustomerByPhone, createCustomerByPhone } = require('./customerIdentity');

// Egyptian mobile in canonical E.164: +201[0125] + 8 digits.
const EG_MOBILE_CANONICAL_RE = /^\+201[0125]\d{8}$/;
// One mobile, optionally split by separators (011 4933 6241 / +20 11 …). Anchored on
// the mobile prefix so a neighbouring number (flat, age, second phone) on the next
// line is never glued to it. A bare 10-digit form (1149336241) must be unbroken.
const MOBILE_IN_TEXT_RE =
  /(?<!\d)(?:(?:(?:\+?20|0020)[\s\-.()]*0?|0)1[0125](?:[\s\-.()]*\d){8}|1[0125]\d{8})(?!\d)/g;

const CHANNEL_TO_LEAD_SOURCE = {
  facebook: 'FACEBOOK',
  messenger: 'FACEBOOK',
  instagram: 'INSTAGRAM',
  whatsapp: 'WHATSAPP',
  website: 'WEBSITE',
  phone: 'PHONE',
  walk_in: 'WALK_IN',
};

/**
 * First valid Egyptian mobile inside free text, as canonical E.164 (+2011…).
 * Returns null when the text carries no plausible mobile number.
 */
function extractCustomerPhone(text) {
  if (!text) return null;
  const normalized = toAsciiDigits(String(text)).replace(/https?:\/\/\S+/gi, ' ');
  for (const candidate of normalized.match(MOBILE_IN_TEXT_RE) || []) {
    const canonical = toCanonicalE164(stripPhone(candidate));
    if (canonical && EG_MOBILE_CANONICAL_RE.test(canonical)) return canonical;
  }
  return null;
}

function readMetadata(customer) {
  if (!customer?.metadata) return {};
  if (typeof customer.metadata === 'object') return { ...customer.metadata };
  try {
    const parsed = JSON.parse(customer.metadata);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_err) {
    return {};
  }
}

async function resolveConversationCustomer(prisma, { companyId, conversationId, customerId }) {
  if (customerId) {
    return prisma.customer.findFirst({ where: { id: customerId, companyId } });
  }
  if (!conversationId) return null;
  const conversation = await prisma.conversation.findFirst({
    where: { id: conversationId, companyId },
    select: { id: true, customerId: true },
  });
  if (!conversation?.customerId) return null;
  return prisma.customer.findFirst({ where: { id: conversation.customerId, companyId } });
}

function splitName(name) {
  const clean = String(name || '').trim();
  if (!clean) return { firstName: '', lastName: '' };
  const [first, ...rest] = clean.split(/\s+/);
  return { firstName: first, lastName: rest.join(' ') };
}

function demoDayMissingFields({ childName, childAge, demoDayId }) {
  const missing = [];
  if (!String(childName || '').trim()) missing.push('child_name');
  if (!Number.isFinite(Number(childAge)) || Number(childAge) <= 0) missing.push('child_age');
  if (!String(demoDayId || '').trim()) missing.push('demo_day_id');
  return missing;
}

/**
 * Attach a phone number to the customer of this conversation / to the number's
 * existing owner, creating a lead row only when neither exists.
 *
 * Never destructive: an existing phone is never overwritten, and when the
 * number already belongs to a different customer we return the conflict instead
 * of merging two CRM rows behind the merchant's back.
 */
async function upsertCustomerByPhone(prisma, {
  companyId,
  phone,
  name = '',
  conversationId = null,
  customerId = null,
  childName = '',
  childAge = null,
  demoDayId = '',
  channel = '',
  note = '',
} = {}) {
  if (!companyId) return { ok: false, code: 'COMPANY_REQUIRED' };
  const canonical = toCanonicalE164(phone);
  if (!canonical || !EG_MOBILE_CANONICAL_RE.test(canonical)) {
    return { ok: false, code: 'INVALID_PHONE', phone: phone || null };
  }

  const owner = await findCustomerByPhone(prisma, canonical, companyId);
  const conversationCustomer = await resolveConversationCustomer(prisma, {
    companyId,
    conversationId,
    customerId,
  });

  const phoneOwnerIsOtherCustomer = Boolean(
    owner && conversationCustomer && owner.id !== conversationCustomer.id,
  );

  let customer = conversationCustomer || owner;
  let created = false;

  if (!customer) {
    const { firstName, lastName } = splitName(name);
    const fallbackFirst = firstName || `عميل ${canonical.slice(-4)}`;
    const leadSource = CHANNEL_TO_LEAD_SOURCE[String(channel || '').toLowerCase()] || 'OTHER';
    customer = await createCustomerByPhone(prisma, {
      companyId,
      phone: canonical,
      data: {
        firstName: fallbackFirst,
        lastName,
        status: 'LEAD',
        leadStage: 'NEW_LEAD',
        leadSource,
        firstContactAt: new Date(),
        metadata: JSON.stringify({ leadCapture: { source: 'agent', channel: channel || null, capturedAt: new Date().toISOString() } }),
      },
    });
    created = true;
  }

  const saved = { phone: false, childName: false, childAge: false };
  const update = {};

  if (!customer.phone && !phoneOwnerIsOtherCustomer) {
    update.phone = canonical;
    update.phoneNormalized = canonical;
    if (!customer.firstContactAt) update.firstContactAt = new Date();
    if (!customer.leadSource || customer.leadSource === 'OTHER') {
      const mapped = CHANNEL_TO_LEAD_SOURCE[String(channel || '').toLowerCase()];
      if (mapped) update.leadSource = mapped;
    }
    saved.phone = true;
  }

  const wantsDraft = Boolean(String(childName || '').trim()) || Number(childAge) > 0 || Boolean(note);
  if (wantsDraft) {
    const metadata = readMetadata(customer);
    const draft = { ...(metadata.leadDraft || {}) };
    if (String(childName || '').trim()) {
      draft.childName = String(childName).trim();
      saved.childName = true;
    }
    if (Number(childAge) > 0) {
      draft.childAge = Number(childAge);
      saved.childAge = true;
    }
    if (String(demoDayId || '').trim()) draft.demoDayId = String(demoDayId).trim();
    if (String(note || '').trim()) draft.note = String(note).trim();
    draft.channel = channel || draft.channel || null;
    draft.updatedAt = new Date().toISOString();
    metadata.leadDraft = draft;
    update.metadata = JSON.stringify(metadata);
  }

  if (Object.keys(update).length > 0) {
    customer = await prisma.customer.update({ where: { id: customer.id }, data: update });
  }

  // Link the conversation to the resolved customer when it has none yet.
  if (conversationId && !conversationCustomer && !phoneOwnerIsOtherCustomer) {
    await prisma.conversation
      .updateMany({
        where: { id: conversationId, companyId, customerId: null },
        data: { customerId: customer.id },
      })
      .catch(() => null);
  }

  return {
    ok: true,
    customerId: customer.id,
    created,
    phone: customer.phone || canonical,
    alreadyHadPhone: Boolean(customer.phone) && !saved.phone,
    conflict: phoneOwnerIsOtherCustomer ? 'PHONE_OWNED_BY_OTHER_CUSTOMER' : null,
    phoneOwnerCustomerId: phoneOwnerIsOtherCustomer ? owner.id : null,
    saved,
    nextMissingDemoDay: demoDayMissingFields({ childName, childAge, demoDayId }),
  };
}

/**
 * Hook for inbound chat text. Captures the first plausible mobile only when the
 * conversation's customer has no phone yet — never overwrites, never throws.
 * At an education center every number also reaches the team's follow-up list, known card or not.
 */
async function capturePhoneFromInboundMessage(prisma, {
  companyId,
  conversationId = null,
  customerId = null,
  text = '',
  channel = 'facebook',
} = {}) {
  try {
    const phone = extractCustomerPhone(text);
    if (!phone) return { captured: false, reason: 'NO_PHONE_IN_TEXT' };

    const customer = await resolveConversationCustomer(prisma, { companyId, conversationId, customerId });
    if (!customer) return { captured: false, reason: 'NO_CUSTOMER' };
    const { ensureChatLeadRequest } = require('../services/educationChatLeadService');
    await ensureChatLeadRequest(prisma, { companyId, phone, conversationId, customerId: customer.id, channel })
      .catch((err) => console.warn('[PHONE-CAPTURE] follow-up request failed:', err.message));
    if (customer.phone) return { captured: false, reason: 'ALREADY_HAS_PHONE', customerId: customer.id };

    const result = await upsertCustomerByPhone(prisma, {
      companyId,
      phone,
      conversationId,
      customerId: customer.id,
      channel,
    });
    if (!result.ok) return { captured: false, reason: result.code, customerId: customer.id };
    return {
      captured: result.saved.phone,
      reason: result.saved.phone ? 'CAPTURED' : result.conflict || 'NO_CHANGE',
      customerId: result.customerId,
      phone: result.phone,
    };
  } catch (err) {
    return { captured: false, reason: 'ERROR', error: err?.message || String(err) };
  }
}

module.exports = {
  EG_MOBILE_CANONICAL_RE,
  extractCustomerPhone,
  upsertCustomerByPhone,
  capturePhoneFromInboundMessage,
  demoDayMissingFields,
  CHANNEL_TO_LEAD_SOURCE,
};
