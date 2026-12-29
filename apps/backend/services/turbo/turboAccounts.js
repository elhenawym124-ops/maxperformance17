/**
 * Which Turbo account answers for an order or a parcel. The accounts themselves (what they are,
 * the default one, adding and switching) are in services/shipping/carrierAccounts.js.
 *
 * Company.turbo* always mirrors the default account, so code that only knows the company keeps
 * working on the default. Code that touches an existing shipment must ask here which account
 * shipped it. With a single account every function falls back to exactly what ran before.
 */
const {
  findDefaultCarrier,
  loadCarrierAccounts,
  parseJson,
  resolveNewShipmentAccount,
} = require('../shipping/carrierAccounts');

const PROVIDER_KEY = 'TURBO';

const loadTurboAccounts = (prisma, companyId) => loadCarrierAccounts(prisma, companyId, PROVIDER_KEY);

/** The Turbo row that decides automatic shipping. `legacyQuery` runs when there is one account. */
const findDefaultTurboCarrier = (prisma, companyId, legacyQuery) =>
  findDefaultCarrier(prisma, companyId, PROVIDER_KEY, legacyQuery);

const resolveAccountForNewShipment = (prisma, companyId, accountId = null) =>
  resolveNewShipmentAccount(prisma, companyId, PROVIDER_KEY, accountId);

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

module.exports = {
  codesHeldByOtherAccounts,
  fetchTurboStatuses,
  findDefaultTurboCarrier,
  isSupersededAccountEvent,
  listTurboServices,
  loadTurboAccounts,
  openTurboService,
  resolveAccountForNewShipment,
  shippedTurboAccountId,
  turboServiceForShipped,
  turboServiceForTicket,
  unmarkedOrderCarrierIds,
};
