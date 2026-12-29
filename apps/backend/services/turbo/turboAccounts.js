/**
 * Several Turbo accounts for one company.
 *
 * An account is a ShippingCompany row. The feature is off until a second account is added:
 * from then on each account row carries `settings.turboAccount` ('primary' for the one the
 * company started with, 'extra' for the others) and one of them `settings.isDefaultAccount`.
 *
 * Company.turbo* always mirrors the default account, so code that only knows the company keeps
 * working on the default. Code that touches an existing shipment must ask here which account
 * shipped it. With a single account every function falls back to exactly what ran before.
 */

const PROVIDER_KEY = 'TURBO';

/** How orders are shipped, not who ships them: always the same on every account. */
const SHARED_SETTING_KEYS = Object.freeze([
  'autoCreateShipments',
  'shipmentCreateTrigger',
  'aiAreaResolverEnabled',
  'aiAreaResolverOnCreate',
]);

const parseJson = (raw) => {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const toClientCode = (value) => {
  const digits = parseInt(String(value ?? '').replace(/\D/g, ''), 10);
  return Number.isFinite(digits) && digits > 0 ? digits : null;
};

const accountRole = (row) => parseJson(row?.settings).turboAccount || null;
const isAccountRow = (row) => row?.providerKey === PROVIDER_KEY && Boolean(accountRole(row));

const toAccount = (row) => {
  const settings = parseJson(row.settings);
  return {
    id: row.id,
    name: row.name,
    isActive: row.isActive !== false,
    isPrimary: settings.turboAccount === 'primary',
    isDefault: settings.isDefaultAccount === true,
    apiKey: row.apiKey || settings.apiKey || null,
    mainClientCode: toClientCode(settings.mainClientCode || settings.clientCode || settings.customerId),
    senderNumber: settings.senderNumber || settings.phone || settings.senderPhone || null,
    row,
  };
};

const SINGLE = Object.freeze({ multi: false, accounts: [], defaultAccount: null, primaryAccount: null });

async function loadTurboAccounts(prisma, companyId) {
  if (!companyId || typeof prisma?.shippingCompany?.findMany !== 'function') return SINGLE;
  const rows = await prisma.shippingCompany.findMany({
    where: { companyId, providerKey: PROVIDER_KEY },
    orderBy: { createdAt: 'asc' },
  });
  const accounts = (Array.isArray(rows) ? rows : []).filter(isAccountRow).map(toAccount);
  if (!accounts.some((account) => !account.isPrimary)) return SINGLE;
  const primaryAccount = accounts.find((account) => account.isPrimary) || accounts[0];
  return {
    multi: true,
    accounts,
    primaryAccount,
    defaultAccount: accounts.find((account) => account.isDefault) || primaryAccount,
  };
}

/** The Turbo row that decides automatic shipping. `legacyQuery` runs when there is one account. */
async function findDefaultTurboCarrier(prisma, companyId, legacyQuery) {
  const { multi, defaultAccount } = await loadTurboAccounts(prisma, companyId);
  if (!multi) return prisma.shippingCompany.findFirst(legacyQuery);
  return defaultAccount.isActive ? defaultAccount.row : null;
}

/**
 * Account id for Turbo orders that have no shipment row. An order that names no account
 * was shipped before the second one was added.
 */
async function unmarkedOrderCarrierIds(prisma, companyId, legacyQuery) {
  const { multi, accounts, primaryAccount } = await loadTurboAccounts(prisma, companyId);
  if (!multi) {
    const row = await prisma.shippingCompany.findFirst(legacyQuery);
    return () => row?.id || null;
  }
  return (order) => {
    const markedId = parseJson(order?.turboMetadata).turboAccountId;
    return (accounts.find((account) => account.id === markedId) || primaryAccount).id;
  };
}

const cleanCodes = (codes) => [
  ...new Set((Array.isArray(codes) ? codes : [codes]).map((code) => String(code ?? '').trim()).filter(Boolean)),
];

/** Which account shipped this order or parcel. */
async function pickShippedAccount(prisma, companyId, state, { order = null, shipment = null, codes = [] }) {
  const byId = (id) => state.accounts.find((account) => account.id === id) || null;

  if (shipment?.shippingCompanyId) return byId(shipment.shippingCompanyId) || state.primaryAccount;

  const wanted = cleanCodes([
    shipment?.trackingNumber,
    shipment?.externalShipmentId,
    order?.turboTrackingNumber,
    order?.turboShipmentId,
    ...cleanCodes(codes),
  ]);
  if (!order && wanted.length === 0) return state.defaultAccount;
  const isGuest = order?.tableType === 'GuestOrder';
  if (typeof prisma.shipment?.findMany === 'function' && (wanted.length > 0 || (order?.id && !isGuest))) {
    const rows = await prisma.shipment.findMany({
      where: {
        companyId,
        carrierType: PROVIDER_KEY,
        OR: [
          ...(order?.id && !isGuest ? [{ orderId: order.id }] : []),
          ...(wanted.length > 0
            ? [{ trackingNumber: { in: wanted } }, { externalShipmentId: { in: wanted } }]
            : []),
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { shippingCompanyId: true, trackingNumber: true, externalShipmentId: true },
    });
    const candidates = Array.isArray(rows) ? rows : [];
    const named = candidates.find(
      (row) => wanted.includes(row.trackingNumber) || wanted.includes(row.externalShipmentId),
    );
    const account = byId((named || candidates[0])?.shippingCompanyId);
    if (account) return account;
  }

  // Guest orders have no shipment rows: the account is kept in their Turbo metadata.
  let metadata = order?.turboMetadata;
  if (!metadata && wanted.length > 0 && typeof prisma.guestOrder?.findFirst === 'function') {
    const guest = await prisma.guestOrder.findFirst({
      where: {
        companyId,
        OR: [{ turboTrackingNumber: { in: wanted } }, { turboShipmentId: { in: wanted } }, { orderNumber: { in: wanted } }],
      },
      select: { turboMetadata: true },
    });
    metadata = guest?.turboMetadata;
  }
  return byId(parseJson(metadata).turboAccountId) || state.primaryAccount;
}

function openTurboService(account, { companyId, apiKey = null, TurboService = null }) {
  const Service = TurboService || require('../turboService');
  // The default account is the company's own configuration: same call as with one account.
  if (!account || account.isDefault) return new Service(apiKey, companyId);
  return new Service(account.apiKey, companyId, account);
}

/** Turbo client for work on something already shipped (track, cancel, edit, label, messages). */
async function turboServiceForShipped(prisma, { companyId, apiKey = null, TurboService = null, ...ref }) {
  const state = await loadTurboAccounts(prisma, companyId);
  const account = state.multi ? await pickShippedAccount(prisma, companyId, state, ref) : null;
  return openTurboService(account, { companyId, apiKey, TurboService });
}

/** Id of the account holding an order's parcel, null with a single account. */
async function shippedTurboAccountId(prisma, companyId, order) {
  const state = await loadTurboAccounts(prisma, companyId);
  return state.multi ? (await pickShippedAccount(prisma, companyId, state, { order })).id : null;
}

/**
 * Account for a new shipment: the chosen one, else the default. Null means the company's own
 * configuration decides, as with a single account (also when Turbo itself is switched off).
 */
async function resolveAccountForNewShipment(prisma, companyId, accountId = null) {
  const { multi, accounts, defaultAccount } = await loadTurboAccounts(prisma, companyId);
  if (!multi) return null;
  const account = accountId ? accounts.find((item) => item.id === accountId) : defaultAccount;
  if (account?.isActive && account.apiKey) return account;
  if (!accountId) return null;
  throw fail(400, 'حساب تربو المختار متوقف أو غير موجود');
}

/** One client per account, the default first. A stopped account stays: it may still hold parcels. */
async function listTurboServices(prisma, { companyId, apiKey = null, TurboService = null }) {
  const { multi, accounts } = await loadTurboAccounts(prisma, companyId);
  if (!multi) return [{ account: null, service: openTurboService(null, { companyId, apiKey, TurboService }) }];
  return [...accounts]
    .filter((account) => account.apiKey)
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault))
    .map((account) => ({ account, service: openTurboService(account, { companyId, apiKey, TurboService }) }));
}

/** Turbo client for a ticket: the account whose ticket it is. */
async function turboServiceForTicket(prisma, { ticketId, ...options }) {
  const services = await listTurboServices(prisma, options);
  if (services.length > 1) {
    for (const { service } of services) {
      const found = await service.getTicket(ticketId).catch(() => null);
      if (found?.success && found.ticket) return service;
    }
  }
  return services[0].service;
}

/**
 * Waybills an account must not ask Turbo about, because another account holds them. Asking would
 * spend its request quota and mark them as checked without an answer. `accountId` null = the default.
 */
async function codesHeldByOtherAccounts(prisma, companyId, accountId, codes) {
  const { multi, accounts, defaultAccount, primaryAccount } = await loadTurboAccounts(prisma, companyId);
  if (!multi || codes.length === 0) return new Set();
  const known = new Set(accounts.map((account) => account.id));
  const holder = new Map();
  const [shipments, guests] = await Promise.all([
    prisma.shipment.findMany({
      where: {
        companyId,
        carrierType: PROVIDER_KEY,
        OR: [{ trackingNumber: { in: codes } }, { externalShipmentId: { in: codes } }],
      },
      select: { shippingCompanyId: true, trackingNumber: true, externalShipmentId: true },
    }),
    prisma.guestOrder.findMany({
      where: { companyId, turboShipmentId: { in: codes } },
      select: { turboShipmentId: true, turboMetadata: true },
    }),
  ]);
  for (const guest of guests) holder.set(guest.turboShipmentId, parseJson(guest.turboMetadata).turboAccountId);
  for (const row of shipments) {
    for (const code of [row.trackingNumber, row.externalShipmentId]) if (code) holder.set(code, row.shippingCompanyId);
  }
  const mine = accountId || defaultAccount.id;
  return new Set(
    codes.filter((code) => (known.has(holder.get(code)) ? holder.get(code) : primaryAccount.id) !== mine),
  );
}

/** Current statuses from every account, as one list shaped like fetchAllStatuses. */
async function fetchTurboStatuses(prisma, { from, to, ...options }) {
  const services = await listTurboServices(prisma, options);
  if (services.length === 1) {
    const { service } = services[0];
    return from || to ? service.fetchAllStatuses(from, to) : service.fetchAllStatuses();
  }

  const shipments = [];
  let firstError = null;
  let answered = 0;
  for (const { account, service } of services) {
    try {
      const result = await service.fetchAllStatuses(from, to);
      if (result?.success && Array.isArray(result.shipments)) {
        answered += 1;
        // An order moved between accounts has the same invoice number on both, so only the
        // waybill code says which parcel a status belongs to.
        shipments.push(...result.shipments.map((item) => ({ ...item, invoiceNumber: null })));
      } else {
        firstError = firstError || result?.error || null;
      }
    } catch (error) {
      firstError = firstError || error.message;
      console.warn(`⚠️ [TURBO-ACCOUNTS] statuses failed for account ${account?.id}:`, error.message);
    }
  }
  return { success: answered > 0, shipments, error: firstError };
}

/**
 * A cancelled parcel on one account must not touch the order after it moved to another:
 * both parcels carry the same order number.
 */
async function isSupersededAccountEvent(prisma, order, codes) {
  const incoming = cleanCodes(codes);
  const current = cleanCodes([order?.turboTrackingNumber, order?.turboShipmentId]);
  if (!order?.id || incoming.length === 0 || current.length === 0) return false;
  if (incoming.some((code) => current.includes(code))) return false;
  const { multi } = await loadTurboAccounts(prisma, order.companyId);
  if (!multi || typeof prisma.shipment?.findFirst !== 'function') return false;
  const old = await prisma.shipment.findFirst({
    where: {
      companyId: order.companyId,
      orderId: order.id,
      carrierType: PROVIDER_KEY,
      status: { in: ['CANCELLED', 'cancelled'] },
      OR: [{ trackingNumber: { in: incoming } }, { externalShipmentId: { in: incoming } }],
    },
    select: { id: true },
  });
  return Boolean(old);
}

// ── Managing the accounts ────────────────────────────────────────────────

const fail = (statusCode, message) => Object.assign(new Error(message), { statusCode });

const pickShared = (settings) =>
  Object.fromEntries(SHARED_SETTING_KEYS.filter((key) => settings[key] !== undefined).map((key) => [key, settings[key]]));

const COMPANY_FIELDS = { turboApiKey: true, turboMainClientCode: true, turboSenderNumber: true };

/** Older stores kept the client code only on the company: copy it down before the mirror moves. */
const identityFromCompany = (row, company) => {
  const settings = parseJson(row.settings);
  const apiKey = company.turboApiKey || row.apiKey || settings.apiKey;
  return {
    apiKey,
    settings: {
      ...settings,
      apiKey,
      mainClientCode: company.turboMainClientCode || settings.mainClientCode || null,
      senderNumber: company.turboSenderNumber || settings.senderNumber || null,
    },
  };
};

const lockCompany = async (tx, companyId) => {
  if (typeof tx.$executeRaw === 'function') {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`turbo-accounts:${companyId}`}))`;
  }
};

const newSlug = () => `turbo-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function addTurboAccount(prisma, companyId, { name, apiKey, mainClientCode, senderNumber }) {
  const key = String(apiKey || '').trim();
  const clientCode = toClientCode(mainClientCode);
  const accountName = String(name || '').trim();
  if (!accountName) throw fail(400, 'اسم الحساب مطلوب');
  if (!key) throw fail(400, 'مفتاح الـ API مطلوب');
  if (!clientCode) throw fail(400, 'كود العميل مطلوب');

  return prisma.$transaction(async (tx) => {
    await lockCompany(tx, companyId);
    const company = await tx.company.findUnique({ where: { id: companyId }, select: COMPANY_FIELDS });
    const rows = await tx.shippingCompany.findMany({
      where: { companyId, providerKey: PROVIDER_KEY },
      orderBy: { createdAt: 'asc' },
    });
    if (!company?.turboApiKey) throw fail(400, 'اربط حساب تربو الأول قبل إضافة حساب تاني');

    let members = rows.filter(isAccountRow);
    if (!members.some((row) => accountRole(row) === 'extra')) {
      const hasCompanyKey = (row) => row.apiKey === company.turboApiKey;
      const primary =
        members[0] ||
        rows.find((row) => row.isActive && hasCompanyKey(row)) || rows.find(hasCompanyKey) || rows.find((row) => row.isActive);
      if (!primary) throw fail(400, 'اربط حساب تربو الأول قبل إضافة حساب تاني');
      const identity = identityFromCompany(primary, company);
      const updated = await tx.shippingCompany.update({
        where: { id: primary.id },
        data: {
          apiKey: identity.apiKey,
          settings: JSON.stringify({ ...identity.settings, turboAccount: 'primary', isDefaultAccount: true }),
        },
      });
      members = [updated];
    }

    const accounts = members.map(toAccount);
    if (accounts.some((account) => account.apiKey === key && account.mainClientCode === clientCode)) {
      throw fail(409, 'الحساب ده مضاف قبل كده');
    }
    const current = accounts.find((account) => account.isDefault) || accounts[0];

    return tx.shippingCompany.create({
      data: {
        companyId,
        name: accountName,
        slug: newSlug(),
        phone: current.row.phone,
        website: current.row.website,
        providerKey: PROVIDER_KEY,
        integrationMode: 'LIVE',
        apiKey: key,
        isActive: true,
        settings: JSON.stringify({
          ...pickShared(parseJson(current.row.settings)),
          providerKey: PROVIDER_KEY,
          integrationMode: 'LIVE',
          apiKey: key,
          mainClientCode: clientCode,
          senderNumber: String(senderNumber || '').trim() || null,
          turboAccount: 'extra',
          isDefaultAccount: false,
        }),
      },
    });
  });
}

async function setDefaultTurboAccount(prisma, companyId, accountId) {
  return prisma.$transaction(async (tx) => {
    await lockCompany(tx, companyId);
    const state = await loadTurboAccounts(tx, companyId);
    const target = state.accounts.find((account) => account.id === accountId);
    if (!target) throw fail(404, 'حساب تربو غير موجود');
    if (!target.isActive) throw fail(400, 'فعّل الحساب الأول قبل ما تخليه الافتراضي');
    if (target.isDefault) return target.row;

    const company = await tx.company.findUnique({ where: { id: companyId }, select: COMPANY_FIELDS });
    const previous = state.defaultAccount;
    const identity = identityFromCompany(previous.row, company || {});
    await tx.shippingCompany.update({
      where: { id: previous.id },
      data: { apiKey: identity.apiKey, settings: JSON.stringify({ ...identity.settings, isDefaultAccount: false }) },
    });
    const shared = pickShared(parseJson(previous.row.settings));
    const row = await tx.shippingCompany.update({
      where: { id: target.id },
      data: { settings: JSON.stringify({ ...parseJson(target.row.settings), ...shared, isDefaultAccount: true }) },
    });
    await tx.company.update({
      where: { id: companyId },
      data: {
        turboApiKey: target.apiKey,
        turboMainClientCode: target.mainClientCode,
        turboSenderNumber: target.senderNumber ? String(target.senderNumber) : null,
        turboEnabled: true,
        ...(shared.autoCreateShipments !== undefined ? { turboAutoCreate: Boolean(shared.autoCreateShipments) } : {}),
      },
    });
    return row;
  });
}

/** The edit form replaces the settings, so what makes the row an account is put back on it. */
function keepAccountMark(incomingSettings, storedSettings) {
  const { turboAccount, isDefaultAccount } = parseJson(storedSettings);
  if (!turboAccount) return incomingSettings;
  return JSON.stringify({ ...parseJson(incomingSettings), turboAccount, isDefaultAccount: isDefaultAccount === true });
}

/** What a screen needs to know about an account row. */
const describeAccount = (row) =>
  isAccountRow(row)
    ? { turboAccount: accountRole(row), isDefaultAccount: parseJson(row.settings).isDefaultAccount === true }
    : {};

/** Keep the shipping rules identical on the other accounts after one of them was saved. */
async function shareTurboSettings(prisma, companyId, savedRow) {
  const { multi, accounts } = await loadTurboAccounts(prisma, companyId);
  if (!multi) return;
  const shared = pickShared(parseJson(savedRow.settings));
  for (const account of accounts) {
    if (account.id === savedRow.id) continue;
    const settings = parseJson(account.row.settings);
    if (Object.keys(shared).every((key) => settings[key] === shared[key])) continue;
    await prisma.shippingCompany.update({
      where: { id: account.id },
      data: { settings: JSON.stringify({ ...settings, ...shared }) },
    });
  }
}

module.exports = {
  addTurboAccount,
  codesHeldByOtherAccounts,
  describeAccount,
  fetchTurboStatuses,
  findDefaultTurboCarrier,
  isAccountRow,
  isSupersededAccountEvent,
  keepAccountMark,
  listTurboServices,
  loadTurboAccounts,
  openTurboService,
  resolveAccountForNewShipment,
  setDefaultTurboAccount,
  shareTurboSettings,
  shippedTurboAccountId,
  turboServiceForShipped,
  turboServiceForTicket,
  unmarkedOrderCarrierIds,
};
