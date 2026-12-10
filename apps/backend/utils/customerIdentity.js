const { toCanonicalE164, getPhoneVariants } = require('./phoneNormalization');

// ── Channel identity (who is talking) ────────────────────────────────
// Every inbound channel stores its own identifier on the same customers
// row, so one person who writes on WhatsApp and Telegram is one customer.
const CHANNEL_IDENTITY_FIELDS = Object.freeze({
  whatsapp: 'whatsappId',
  telegram: 'telegramId',
  messenger: 'facebookId',
  facebook: 'facebookId',
  instagram: 'instagramId',
  tiktok: 'tiktokId',
});

const CHANNEL_LEAD_SOURCE = Object.freeze({
  whatsapp: 'WHATSAPP',
  telegram: 'OTHER',
  messenger: 'FACEBOOK',
  facebook: 'FACEBOOK',
  instagram: 'INSTAGRAM',
  tiktok: 'TIKTOK',
});

const CHANNEL_FALLBACK_NAMES = Object.freeze({
  whatsapp: 'عميل واتساب',
  telegram: 'عميل تليجرام',
  messenger: 'عميل ماسنجر',
  facebook: 'عميل ماسنجر',
  instagram: 'عميل انستجرام',
  tiktok: 'عميل تيك توك',
});

// Group / newsletter / community ids must never become customers.
const NON_DIRECT_ID_PATTERNS = [/@g\.us$/i, /^group:/i, /@newsletter$/i, /^newsletter:/i, /@broadcast$/i];

const PLACEHOLDER_NAME_PATTERNS = [
  /^(wa|tg|fb|ig|tt)\s+user\b/i,
  /^(whatsapp|telegram|messenger|facebook|instagram|tiktok)\s+user\b/i,
  /^(unknown|user|customer|guest)$/i,
  /^عميل\s+(واتساب|تليجرام|ماسنجر|انستجرام|فيسبوك|تيك\s*توك)$/,
  /^عميل\s+(واتساب|تليجرام|ماسنجر|انستجرام|فيسبوك|تيك\s*توك)\s+\S+$/,
];

const CUSTOMER_IDENTITY_SELECT = {
  id: true,
  companyId: true,
  firstName: true,
  lastName: true,
  phone: true,
  phoneNormalized: true,
  email: true,
  metadata: true,
  whatsappId: true,
  telegramId: true,
  facebookId: true,
  instagramId: true,
  tiktokId: true,
};

function isPlaceholderName(name) {
  const value = String(name || '').replace(/\s+/g, ' ').trim();
  if (!value) return true;
  return PLACEHOLDER_NAME_PATTERNS.some((pattern) => pattern.test(value));
}

function isRealPhone(value) {
  const raw = String(value || '').trim();
  if (!raw || raw.includes(':') || raw.includes('@')) return false;
  const digits = raw.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function sanitizeDisplayName(value) {
  const cleaned = String(value || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (isPlaceholderName(cleaned)) return null;
  if (isRealPhone(cleaned)) return null;
  if (cleaned.length > 80) return cleaned.slice(0, 80).trim();
  return cleaned || null;
}

function splitFullName(value) {
  const cleaned = sanitizeDisplayName(value);
  if (!cleaned) return null;
  const parts = cleaned.split(' ').filter(Boolean);
  const firstName = parts.shift() || '';
  if (!firstName) return null;
  return { firstName, lastName: parts.join(' ') };
}

// The same WhatsApp identity is stored in three shapes across the codebase
// (bare E.164 digits, `digits@s.whatsapp.net`, `digits@lid`). Search all of
// them so Cloud API + Baileys + imports converge on one customer row.
function externalIdCandidates(channel, externalId) {
  const ext = String(externalId || '').trim();
  const candidates = new Set([ext]);
  if (channel !== 'whatsapp') return [...candidates];

  const bare = ext.split('@')[0].trim();
  if (bare) candidates.add(bare);
  if (/^\d{7,15}$/.test(bare)) candidates.add(`${bare}@s.whatsapp.net`);
  return [...candidates].filter(Boolean);
}

function readMetadataObject(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return Array.isArray(raw) ? {} : { ...raw };
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { ...parsed } : {};
  } catch (err) {
    return {};
  }
}

function buildChannelMetadata(currentRaw, { channel, externalId, username, displayName, aliases = [] }) {
  const current = readMetadataObject(currentRaw);
  const profiles = current.channelProfiles && typeof current.channelProfiles === 'object' && !Array.isArray(current.channelProfiles)
    ? current.channelProfiles
    : {};
  const previous = profiles[channel] || {};
  const mergedAliases = [...new Set([
    ...(Array.isArray(previous.aliases) ? previous.aliases : []),
    ...aliases.filter(Boolean).map(String),
  ])].filter((alias) => alias && alias !== (previous.externalId || externalId)).slice(0, 5);

  const next = {
    ...previous,
    externalId: previous.externalId || externalId,
    ...(username ? { username } : {}),
    ...(displayName ? { name: displayName } : (previous.name ? { name: previous.name } : {})),
    ...(mergedAliases.length ? { aliases: mergedAliases } : {}),
  };

  const unchanged = JSON.stringify(previous) === JSON.stringify(next);
  if (unchanged && current.lastChannel === channel) return currentRaw || null;

  const nextMeta = {
    ...current,
    lastChannel: channel,
    channelProfiles: { ...profiles, [channel]: next },
  };
  return JSON.stringify(nextMeta);
}

async function patchChannelIdentity(prisma, customer, ctx) {
  const patch = {};
  const { field, candidates, canonicalPhone, realPhone, displayName, username, email, channel, aliases } = ctx;

  if (!customer[field]) {
    patch[field] = candidates[0];
  }

  const desiredName = splitFullName(displayName);
  if (desiredName && isPlaceholderName(customer.firstName)) {
    patch.firstName = desiredName.firstName;
    if (desiredName.lastName) patch.lastName = desiredName.lastName;
    else if (!customer.lastName) patch.lastName = '';
  }

  const hasPhone = Boolean(String(customer.phone || '').trim() || String(customer.phoneNormalized || '').trim());
  if (!hasPhone && canonicalPhone && realPhone) {
    patch.phone = realPhone;
    patch.phoneNormalized = canonicalPhone;
  }

  if (email && !customer.email) patch.email = email;

  const nextMeta = buildChannelMetadata(customer.metadata, {
    channel,
    externalId: candidates[0],
    username,
    displayName: desiredName ? `${desiredName.firstName} ${desiredName.lastName}`.trim() : null,
    aliases,
  });
  if (nextMeta && nextMeta !== customer.metadata) patch.metadata = nextMeta;

  if (Object.keys(patch).length === 0) return customer;

  try {
    return await prisma.customer.update({
      where: { id: customer.id },
      data: patch,
      select: CUSTOMER_IDENTITY_SELECT,
    });
  } catch (err) {
    // P2002 = another customer row already owns this identity/phone. Never
    // break the inbound message for a dedupe conflict — keep what we have.
    if (err?.code === 'P2002') return customer;
    throw err;
  }
}

/**
 * Single resolver for "who is talking" on every channel.
 *
 * Search order: channel identity → phone → phone suffix (legacy fuzzy rows).
 * Links the found customer to the current channel instead of creating a
 * duplicate row, upgrades placeholder names, and never throws on races.
 *
 * @returns {Promise<{customer: object|null, created: boolean, matchedBy: string|null, skipped?: string}>}
 */
async function resolveChannelCustomer(prisma, options = {}) {
  const {
    companyId,
    channel,
    externalId,
    phone = null,
    displayName = null,
    firstName = null,
    lastName = null,
    username = null,
    email = null,
    aliases = [],
    extraMetadata = null,
    status = null,
    leadSource = null,
    allowCreate = true,
  } = options;

  const normalizedChannel = String(channel || '').trim().toLowerCase();
  const field = CHANNEL_IDENTITY_FIELDS[normalizedChannel];
  if (!prisma || !companyId || !field) {
    return { customer: null, created: false, matchedBy: null, skipped: 'invalid_input' };
  }

  const ext = String(externalId || '').trim();
  if (!ext) {
    return { customer: null, created: false, matchedBy: null, skipped: 'missing_external_id' };
  }
  if (NON_DIRECT_ID_PATTERNS.some((pattern) => pattern.test(ext))) {
    return { customer: null, created: false, matchedBy: null, skipped: 'non_direct_chat' };
  }

  const candidates = externalIdCandidates(normalizedChannel, ext);
  const realPhone = isRealPhone(phone) ? String(phone).trim() : (isRealPhone(ext) ? ext : null);
  const canonicalPhone = realPhone ? toCanonicalE164(realPhone) : null;
  const ctx = { field, candidates, canonicalPhone, realPhone, displayName, username, email, channel: normalizedChannel, aliases };

  const findByIdentity = () => prisma.customer.findFirst({
    where: { companyId, [field]: { in: candidates } },
    select: CUSTOMER_IDENTITY_SELECT,
  });

  const lockKey = `identity:${companyId}:${normalizedChannel}:${candidates[0]}`;
  return withKeyLock(lockKey, async () => {
    let customer = await findByIdentity();
    let matchedBy = customer ? 'identity' : null;

    if (!customer && realPhone) {
      const byPhone = await findCustomerByPhone(prisma, realPhone, companyId);
      if (byPhone) {
        customer = byPhone;
        matchedBy = 'phone';
      }
    }

    if (!customer && canonicalPhone) {
      const tail = canonicalPhone.replace(/\D/g, '').slice(-9);
      if (tail.length === 9) {
        const fuzzy = await prisma.customer.findFirst({
          where: {
            companyId,
            OR: [{ phone: { endsWith: tail } }, { phoneNormalized: { endsWith: tail } }],
          },
          select: CUSTOMER_IDENTITY_SELECT,
        });
        if (fuzzy) {
          customer = fuzzy;
          matchedBy = 'phone_suffix';
        }
      }
    }

    if (customer) {
      const linked = await patchChannelIdentity(prisma, customer, ctx);
      return { customer: linked, created: false, matchedBy };
    }

    if (!allowCreate) {
      return { customer: null, created: false, matchedBy: null, skipped: 'not_found' };
    }

    const nameParts = splitFullName(displayName)
      || splitFullName(`${firstName || ''} ${lastName || ''}`.trim())
      || { firstName: CHANNEL_FALLBACK_NAMES[normalizedChannel] || 'عميل', lastName: '' };

    const data = {
      companyId,
      [field]: candidates[0],
      firstName: nameParts.firstName,
      lastName: nameParts.lastName || '',
      status: status || 'LEAD',
      leadSource: leadSource || CHANNEL_LEAD_SOURCE[normalizedChannel] || 'OTHER',
    };
    if (canonicalPhone && realPhone) {
      data.phone = realPhone;
      data.phoneNormalized = canonicalPhone;
    }
    if (email) data.email = email;
    let meta = buildChannelMetadata(null, {
      channel: normalizedChannel,
      externalId: candidates[0],
      username,
      displayName: nameParts.lastName ? `${nameParts.firstName} ${nameParts.lastName}` : nameParts.firstName,
      aliases,
    });
    if (extraMetadata && typeof extraMetadata === "object") {
      // Channel-specific keys the caller owns (e.g. the Facebook profile blob)
      // are merged on create only — never rewritten on later messages.
      const extras = Object.fromEntries(
        Object.entries(extraMetadata).filter(([, value]) => value !== undefined && value !== null),
      );
      if (Object.keys(extras).length > 0) {
        const base = meta ? JSON.parse(meta) : {};
        meta = JSON.stringify({ ...base, ...extras });
      }
    }
    if (meta) data.metadata = meta;

    try {
      const created = await prisma.customer.create({ data, select: CUSTOMER_IDENTITY_SELECT });
      return { customer: created, created: true, matchedBy: 'created' };
    } catch (err) {
      if (err?.code === 'P2002') {
        const existing = (await findByIdentity())
          || (realPhone ? await findCustomerByPhone(prisma, realPhone, companyId) : null);
        if (existing) {
          const linked = await patchChannelIdentity(prisma, existing, ctx);
          return { customer: linked, created: false, matchedBy: 'race' };
        }
      }
      throw err;
    }
  });
}

function phoneFields(phone) {
  const canonical = toCanonicalE164(phone);
  return {
    phone: phone || null,
    phoneNormalized: canonical || null,
  };
}

function buildPhoneWhere(phone, companyId) {
  const canonical = toCanonicalE164(phone);
  if (!canonical) return null;
  return {
    companyId,
    OR: [{ phoneNormalized: canonical }, { phone: { in: getPhoneVariants(phone) } }],
  };
}

async function findCustomerByPhone(prisma, phone, companyId) {
  const where = buildPhoneWhere(phone, companyId);
  if (!where) return null;
  return prisma.customer.findFirst({ where });
}

// ── Per-key async mutex ──────────────────────────────────────────────
// يمنع سباق (race) check-then-create لنفس الرقم في نفس الشركة.
// آمن لأن الـ backend بيشتغل كعملية واحدة (PM2 single instance).
const keyLocks = new Map();

function acquireKeyLock(key) {
  const prev = keyLocks.get(key) || Promise.resolve();
  let release;
  const current = new Promise((r) => (release = r));
  keyLocks.set(key, current);
  return { gate: prev, release, current };
}

async function withKeyLock(key, fn) {
  const { gate, release, current } = acquireKeyLock(key);
  // A lock wait must never hang an inbound webhook (some callers hold an open
  // transaction while resolving). After the timeout we proceed without the
  // lock — the unique constraints plus the P2002 fallback still prevent dupes.
  const timeoutMs = Number(process.env.CUSTOMER_IDENTITY_LOCK_TIMEOUT_MS || 5000) || 5000;
  let timer;
  await Promise.race([
    gate,
    new Promise((resolve) => {
      timer = setTimeout(resolve, timeoutMs);
      if (timer && typeof timer.unref === "function") timer.unref();
    }),
  ]).finally(() => clearTimeout(timer));
  try {
    return await fn();
  } finally {
    release();
    // لو مفيش مُتصل تاني مسجّل (حطّ current جديد) نحذف المفتاح من الخريطة
    if (keyLocks.get(key) === current) {
      keyLocks.delete(key);
    }
  }
}

/**
 * ينشئ عميلاً برقم موبايل بشرط ألا يتكرر الرقم في نفس الشركة.
 * - بيبحث الأول بالرقم (بكل صيغه: phoneNormalized + variants) → لو موجود بيرجّع الموجود.
 * - لو مش موجود بيعمل create ومعاه phoneNormalized canonical.
 * - لو حصل سباق وضرب الـ unique constraint الجديد (P2002) بيرجّع اللي اتّعمل الأول.
 * - لو phone فاضي/null → create عادي (مفيش dedupe ممكن).
 * - `data` لا تشمل companyId/phoneNormalized (بيتضافوا تلقائيًا).
 */
async function createCustomerByPhone(prisma, { companyId, phone, data = {} }) {
  const canonical = toCanonicalE164(phone);
  const where = buildPhoneWhere(phone, companyId);

  if (!where) {
    // مفيش رقم صالح → create عادي (مع P2002 fallback على أي unique تاني زي facebookId)
    try {
      const createData = { ...data };
      if (companyId && !createData.company) {
        createData.company = { connect: { id: companyId } };
        delete createData.companyId;
      }
      if (createData.lastName === null || createData.lastName === undefined) {
        createData.lastName = '';
      }
      return await prisma.customer.create({ data: createData });
    } catch (err) {
      if (err?.code === 'P2002') {
        const effectivePhone = phone || data.phone;
        const phoneWhere = effectivePhone ? buildPhoneWhere(effectivePhone, companyId) : null;
        let fallbackWhere = null;
        let isEmailFallback = false;
        if (phoneWhere) {
          fallbackWhere = phoneWhere;
        } else if (data.email) {
          fallbackWhere = { companyId, email: data.email };
          isEmailFallback = true;
        } else if (data.facebookId) {
          fallbackWhere = { companyId, facebookId: data.facebookId };
        } else if (data.whatsappId) {
          fallbackWhere = { companyId, whatsappId: data.whatsappId };
        }

        if (fallbackWhere) {
          const existing = await prisma.customer.findFirst({ where: fallbackWhere });
          if (existing) {
            if (isEmailFallback) {
              const incomingCanonical = toCanonicalE164(effectivePhone);
              const existingCanonical = toCanonicalE164(existing.phoneNormalized || existing.phone);
              // Email fallback must NEVER reuse customer with different phone
              if (existing.phone || existing.phoneNormalized) {
                if (!incomingCanonical || existingCanonical !== incomingCanonical) {
                  throw err;
                }
              }
            }
            return existing;
          }
        }
      }
      throw err;
    }
  }

  const lockKey = `customer:${companyId}:${canonical}`;
  return withKeyLock(lockKey, async () => {
    let customer = await prisma.customer.findFirst({ where });
    if (customer) return customer;

    const createData = {
      ...data,
      phone: phone || null,
      phoneNormalized: data.phoneNormalized || canonical,
    };
    if (companyId && !createData.company) {
      createData.company = { connect: { id: companyId } };
      delete createData.companyId;
    }
    if (createData.lastName === null || createData.lastName === undefined) {
      createData.lastName = '';
    }
    try {
      return await prisma.customer.create({ data: createData });
    } catch (err) {
      if (err?.code === 'P2002') {
        const found = await prisma.customer.findFirst({ where });
        if (found) return found;
      }
      throw err;
    }
  });
}

/**
 * لفّاف آمن: بيحاول create، ولو ضرب الـ unique constraint (P2002) بسبب سباق
 * (عميل بنفس الرقم اتُعمِل في نفس اللحظة من فلو تاني) بيرجّع اللي اتعمل الأول
 * بدل ما يرمي 500 ويكسر الفلو (طلب/فورم/تسجيل).
 */
async function safeCreateCustomer(prisma, createArgs, fallbackWhere) {
  let normalizedArgs = createArgs;
  if (createArgs && createArgs.data) {
    const d = { ...createArgs.data };
    if (d.companyId && !d.company) {
      d.company = { connect: { id: d.companyId } };
      delete d.companyId;
    }
    if (d.lastName === null || d.lastName === undefined) {
      d.lastName = '';
    }
    normalizedArgs = { ...createArgs, data: d };
  }

  try {
    return await prisma.customer.create(normalizedArgs);
  } catch (err) {
    if (err?.code === 'P2002' && fallbackWhere) {
      const existing = await prisma.customer.findFirst({ where: fallbackWhere });
      if (existing) {
        if (fallbackWhere.email) {
          const incomingPhone = normalizedArgs?.data?.phone || normalizedArgs?.data?.phoneNormalized;
          const incomingCanonical = toCanonicalE164(incomingPhone);
          const existingCanonical = toCanonicalE164(existing.phoneNormalized || existing.phone);
          if (existing.phone || existing.phoneNormalized) {
            if (!incomingCanonical || existingCanonical !== incomingCanonical) {
              throw err;
            }
          }
        }
        return existing;
      }
    }
    throw err;
  }
}

module.exports = {
  phoneFields,
  buildPhoneWhere,
  findCustomerByPhone,
  createCustomerByPhone,
  safeCreateCustomer,
  withKeyLock,
  resolveChannelCustomer,
  isPlaceholderName,
  isRealPhone,
  sanitizeDisplayName,
  externalIdCandidates,
  CHANNEL_IDENTITY_FIELDS,
  CUSTOMER_IDENTITY_SELECT,
};
