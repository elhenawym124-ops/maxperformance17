/**
 * How an order was confirmed: by the customer from the WhatsApp message, by a
 * member of staff, or passed on without the customer confirming.
 *
 * Stored in orders.confirmationSource since RECORDED_SINCE. For older orders it
 * is worked out from who confirmed them (see classifyConfirmation).
 */
const { computeEffectiveOrderStatus } = require('../utils/orderEffectiveStatus');

const CUSTOMER_WHATSAPP = 'CUSTOMER_WHATSAPP';
const EMPLOYEE = 'EMPLOYEE';
const UNCONFIRMED = 'UNCONFIRMED';
const ONLINE_PAYMENT = 'ONLINE_PAYMENT';
const AI_AGENT = 'AI_AGENT';
// Never stored: staff had a single button then, so "confirmed" and "passed on" look the same.
const EMPLOYEE_LEGACY = 'EMPLOYEE_LEGACY';

const SOURCE_KEYS = [CUSTOMER_WHATSAPP, EMPLOYEE, UNCONFIRMED, ONLINE_PAYMENT, AI_AGENT, EMPLOYEE_LEGACY];

const RECORDED_SINCE = new Date('2027-01-02T00:00:00Z');

const WHATSAPP_ACTOR = 'SYSTEM_WHATSAPP';
const PAYMENT_ACTORS = ['KASHIER_WEBHOOK', 'KASHIER_VERIFY', 'CRON', 'SYSTEM_COD_DEPOSIT'];
const AI_SERVICE_ACTOR = 'ai-service';

// Nobody has dealt with these yet.
const WAITING_STATUSES = ['PENDING', 'DRAFT', 'SCHEDULED', 'WOO_TAGHEZ', 'ON_HOLD'];
const CANCELLED_STATUSES = ['CANCELLED', 'PENDING_CANCELLATION'];
const IGNORED_STATUSES = ['TRASH', 'DUPLICATE_ORDER'];
// A late press on the WhatsApp button still counts until the parcel leaves.
const BEFORE_SHIPPING_STATUSES = [
  'CONFIRMED', 'PROCESSING', 'READY_FOR_PROCESSING', 'PENDING_PREPARATION', 'PREPARING', 'QUALITY_CHECK',
  'PACKAGED', 'READY', 'READY_TO_SHIP', 'ON_HOLD_PREP', 'STOCK_SHORTAGE', 'NOT_SHIPPED',
];

const upper = (value) => String(value || '').trim().toUpperCase();

const parseJson = (value) => {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value) || {};
  } catch (_) {
    return {};
  }
};

/** A user id, as opposed to SYSTEM_*, a payment gateway or the AI service. */
const isPerson = (actor) =>
  /^[a-z0-9-]{16,}$/i.test(String(actor || '')) && !PAYMENT_ACTORS.includes(actor);

/** The choice sent by a screen. Anything else a client sends is ignored. */
const normalizeRequestedSource = (value) =>
  [EMPLOYEE, UNCONFIRMED].includes(upper(value)) ? upper(value) : null;

const sourceOfActor = (actor, aiActorId = null) => {
  if (!actor) return null;
  if (actor === WHATSAPP_ACTOR) return CUSTOMER_WHATSAPP;
  if (PAYMENT_ACTORS.includes(actor)) return ONLINE_PAYMENT;
  if (actor === AI_SERVICE_ACTOR || actor === aiActorId) return AI_AGENT;
  return isPerson(actor) ? EMPLOYEE : null;
};

/**
 * What to store when an order becomes CONFIRMED.
 * The first real confirmation wins; only "passed on" can be replaced later.
 */
const nextConfirmationSource = ({ order = {}, actor, requested = null, aiActorId = null }) => {
  const stored = order.confirmationSource || null;
  if (stored && stored !== UNCONFIRMED) return stored;

  const earlier = stored ? null : sourceOfActor(order.confirmedBy, aiActorId);
  if (earlier && earlier !== EMPLOYEE) return earlier;

  const incoming = sourceOfActor(actor, aiActorId) || UNCONFIRMED;
  if (incoming !== EMPLOYEE) return incoming;
  if (requested) return requested;
  // Put back to CONFIRMED from a later stage (the warehouse does this): that is not a new
  // confirmation, and for older orders it stays unknown.
  if (!isWaiting(order)) {
    const current = classifyConfirmation(order, { aiActorId });
    return current === EMPLOYEE_LEGACY ? null : current || EMPLOYEE;
  }
  return EMPLOYEE;
};

/** The same, looking up whether the person is really the company's AI agent. */
const resolveConfirmationSource = async (prisma, { order, companyId, actor, requested }) =>
  nextConfirmationSource({
    order,
    actor,
    requested: normalizeRequestedSource(requested),
    aiActorId: isPerson(actor) ? await findAiActorId(prisma, companyId || order?.companyId) : null,
  });

const findAiActorId = async (prisma, companyId) => {
  if (!companyId || !prisma?.user?.findUnique) return null;
  const { bridgeEmailFor } = require('./aiBridgeIdentity');
  const user = await prisma.user
    .findUnique({ where: { email: bridgeEmailFor(companyId) }, select: { id: true } })
    .catch(() => null);
  return user?.id || null;
};

const isWaiting = (order) =>
  WAITING_STATUSES.includes(upper(order.status)) &&
  (Boolean(order.customStatusCode) || WAITING_STATUSES.includes(computeEffectiveOrderStatus(order)));

/**
 * The source of an order, or null when nobody has confirmed it or passed it on.
 * @param {string[]} earlierActors everyone who ever moved it to CONFIRMED
 */
const classifyConfirmation = (order, { earlierActors = [], aiActorId = null } = {}) => {
  if (order.confirmationSource) return order.confirmationSource;
  // Cashier sales are handed over on the spot: nothing to confirm.
  if (order.sourceType === 'pos') return null;
  const status = upper(order.status);
  // Put back to waiting: whatever confirmed it before no longer counts.
  if (isWaiting(order) || IGNORED_STATUSES.includes(status)) return null;

  const found = [order.confirmedBy, ...earlierActors].map((actor) => sourceOfActor(actor, aiActorId));
  for (const source of [CUSTOMER_WHATSAPP, ONLINE_PAYMENT, AI_AGENT]) {
    if (found.includes(source)) return source;
  }
  const isOld = Boolean(order.createdAt) && new Date(order.createdAt) < RECORDED_SINCE;
  if (found.includes(EMPLOYEE)) return isOld ? EMPLOYEE_LEGACY : EMPLOYEE;

  // Staff orders used to be created already confirmed, with no name on the confirmation.
  if (isOld && (isPerson(order.createdBy) || (order.confirmedAt && !order.confirmedBy))) return EMPLOYEE_LEGACY;
  return CANCELLED_STATUSES.includes(status) ? null : UNCONFIRMED;
};

/** Money received before shipping: such a parcel is rarely refused, so it is compared on its own. */
const isPaidBeforeShipping = (order) => {
  const meta = parseJson(order.metadata);
  return Boolean(meta.kashierConfirmedAt || meta.codDepositConfirmedAt || upper(meta.walletPaymentProof?.status) === 'VERIFIED');
};

// The same rules as classifyConfirmation, as Prisma conditions. NULL never matches NOT or notIn in SQL,
// so every "is not" below also names the empty case.
const AUTOMATIC_ACTORS = { [CUSTOMER_WHATSAPP]: [WHATSAPP_ACTOR], [ONLINE_PAYMENT]: PAYMENT_ACTORS, [AI_AGENT]: [AI_SERVICE_ACTOR] };
const ALL_AUTOMATIC_ACTORS = Object.values(AUTOMATIC_ACTORS).flat();

const confirmedRow = (changedBy) => ({
  status: 'CONFIRMED',
  OR: [{ oldStatus: null }, { oldStatus: { not: 'CONFIRMED' } }],
  ...changedBy,
});
const byActors = (actors) => ({
  OR: [{ confirmedBy: { in: actors } }, { statusHistory: { some: confirmedRow({ changedBy: { in: actors } }) } }],
});
const notByActors = (actors) => ({
  AND: [
    { OR: [{ confirmedBy: null }, { confirmedBy: { notIn: actors } }] },
    { statusHistory: { none: confirmedRow({ changedBy: { in: actors } }) } },
  ],
});
const staffActor = (field) => ({
  [field]: { not: null },
  NOT: [{ [field]: { startsWith: 'SYSTEM' } }, { [field]: { in: ALL_AUTOMATIC_ACTORS } }],
});
const BY_STAFF = { OR: [staffActor('confirmedBy'), { statusHistory: { some: confirmedRow(staffActor('changedBy')) } }] };
const NOT_BY_STAFF = {
  AND: [
    { OR: [{ confirmedBy: null }, { confirmedBy: { startsWith: 'SYSTEM' } }] },
    { statusHistory: { none: confirmedRow(staffActor('changedBy')) } },
  ],
};
const NOT_A_CASHIER_SALE = { OR: [{ sourceType: null }, { sourceType: { not: 'pos' } }] };
const NO_LONGER_WAITING = {
  OR: [
    { status: { notIn: [...WAITING_STATUSES, ...IGNORED_STATUSES] } },
    { status: { in: WAITING_STATUSES }, customStatusCode: null, metadata: { contains: '"preparationStatus"' } },
  ],
};
// Entered by staff already confirmed, or confirmed with no name kept.
const UNNAMED_STAFF = { OR: [{ createdBy: { not: null } }, { confirmedAt: { not: null }, confirmedBy: null }] };

const buildOneSourceCondition = (key) => {
  const notStored = (...conditions) => ({
    OR: [
      ...(key === EMPLOYEE_LEGACY ? [] : [{ confirmationSource: key }]),
      { confirmationSource: null, AND: [NOT_A_CASHIER_SALE, NO_LONGER_WAITING, ...conditions] },
    ],
  });
  const old = { createdAt: { lt: RECORDED_SINCE } };
  const recent = { createdAt: { gte: RECORDED_SINCE } };
  const notAutomatic = notByActors(ALL_AUTOMATIC_ACTORS);

  switch (key) {
    case CUSTOMER_WHATSAPP:
      return notStored(byActors(AUTOMATIC_ACTORS[key]));
    case ONLINE_PAYMENT:
      return notStored(byActors(AUTOMATIC_ACTORS[key]), notByActors([WHATSAPP_ACTOR]));
    case AI_AGENT:
      return notStored(byActors(AUTOMATIC_ACTORS[key]), notByActors([WHATSAPP_ACTOR, ...PAYMENT_ACTORS]));
    case EMPLOYEE:
      return notStored(recent, notAutomatic, BY_STAFF);
    case EMPLOYEE_LEGACY:
      return notStored(old, notAutomatic, { OR: [BY_STAFF, UNNAMED_STAFF] });
    default: // UNCONFIRMED
      return notStored(
        { status: { notIn: CANCELLED_STATUSES } },
        notAutomatic,
        NOT_BY_STAFF,
        { OR: [recent, { createdBy: null, OR: [{ confirmedAt: null }, { confirmedBy: { not: null } }] }] },
      );
  }
};

/** Prisma condition for the orders list filter, from a comma separated list. Null when there is nothing to filter. */
const buildConfirmationSourceWhere = (value) => {
  const keys = String(value || '').split(',').map(upper).filter((key) => SOURCE_KEYS.includes(key));
  if (keys.length === 0) return null;
  const conditions = keys.map(buildOneSourceCondition);
  return conditions.length === 1 ? conditions[0] : { OR: conditions };
};

/**
 * The customer pressed "confirm" after staff had already passed the order on.
 * @returns {Promise<boolean>} whether it was recorded
 */
const recordLateCustomerConfirmation = async (prisma, order) => {
  const status = upper(order?.status);
  if (!order?.id || !BEFORE_SHIPPING_STATUSES.includes(status)) return false;
  if (classifyConfirmation(order) !== UNCONFIRMED) return false;

  // The condition is repeated in the write, so a parallel change is never overwritten.
  const { count } = await prisma.order.updateMany({
    where: {
      id: order.id,
      companyId: order.companyId,
      OR: [{ confirmationSource: null }, { confirmationSource: UNCONFIRMED }],
    },
    data: {
      confirmationSource: CUSTOMER_WHATSAPP,
      ...(order.confirmedAt ? {} : { confirmedAt: new Date(), confirmedBy: WHATSAPP_ACTOR }),
    },
  });
  if (!count) return false;

  await prisma.orderStatusHistory.create({
    data: {
      orderId: order.id,
      status,
      oldStatus: status,
      reason: 'العميل أكد الطلب عبر الواتساب بعد تمريره',
      userName: 'WhatsApp Bot',
      changedBy: WHATSAPP_ACTOR,
    },
  });
  return true;
};

const percent = (part, total) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0);
const money = (value) => Math.round(value * 100) / 100;

/** Adds orders up per source. The caller says what happened to each parcel, so both reports always agree. */
const createConfirmationBreakdown = ({ actorsByOrder = new Map(), aiActorId = null } = {}) => {
  const rows = new Map();
  const summary = { awaitingConfirmation: 0, cancelledBeforeConfirmation: 0 };

  const rowOf = (key) => {
    if (!rows.has(key)) {
      rows.set(key, {
        key, totalOrders: 0, cancelledBeforeShipping: 0, awaitingShipping: 0,
        totalShipped: 0, delivered: 0, returned: 0, inTransit: 0, codCollected: 0, lostShipping: 0,
      });
    }
    return rows.get(key);
  };

  return {
    /** @param {{ outcome: 'delivered'|'returned'|'inTransit'|'notShipped', total?: number, shippingCost?: number }} parcel */
    add(order, { outcome, total = 0, shippingCost = 0 }) {
      const status = upper(order.status);
      if (IGNORED_STATUSES.includes(status) || order.sourceType === 'pos') return;

      const source = classifyConfirmation(order, { earlierActors: actorsByOrder.get(order.id), aiActorId });
      const key = source && isPaidBeforeShipping(order) ? ONLINE_PAYMENT : source;

      if (outcome === 'notShipped') {
        const cancelled = CANCELLED_STATUSES.includes(status);
        if (!key) {
          summary[cancelled ? 'cancelledBeforeConfirmation' : 'awaitingConfirmation'] += 1;
          return;
        }
        const row = rowOf(key);
        row.totalOrders += 1;
        row[cancelled ? 'cancelledBeforeShipping' : 'awaitingShipping'] += 1;
        return;
      }

      // Shipped without anyone confirming it, even if its status was later changed back.
      const row = rowOf(key || UNCONFIRMED);
      row.totalOrders += 1;
      row.totalShipped += 1;
      row[outcome] += 1;
      if (outcome === 'delivered') row.codCollected += total;
      if (outcome === 'returned') row.lostShipping += shippingCost;
    },

    result() {
      const confirmationSources = SOURCE_KEYS.filter((key) => rows.has(key)).map((key) => {
        const row = rows.get(key);
        const finished = row.delivered + row.returned;
        return {
          ...row,
          deliveryRate: percent(row.delivered, finished),
          returnRate: percent(row.returned, finished),
          codCollected: money(row.codCollected),
          lostShipping: money(row.lostShipping),
        };
      });
      return { confirmationSources, confirmationSummary: summary };
    },
  };
};

/** Who moved each older order to CONFIRMED: orders.confirmedBy keeps only the last one. */
const loadEarlierActors = async (prisma, { companyId, start, end }) => {
  const rows = await prisma.orderStatusHistory.findMany({
    where: {
      status: 'CONFIRMED',
      changedBy: { not: null },
      order: { companyId, createdAt: { gte: start, lte: end }, confirmationSource: null },
    },
    select: { orderId: true, oldStatus: true, changedBy: true },
  });
  const actorsByOrder = new Map();
  for (const row of rows) {
    if (upper(row.oldStatus) === 'CONFIRMED') continue;
    if (!actorsByOrder.has(row.orderId)) actorsByOrder.set(row.orderId, []);
    actorsByOrder.get(row.orderId).push(row.changedBy);
  }
  return actorsByOrder;
};

module.exports = {
  CUSTOMER_WHATSAPP,
  EMPLOYEE,
  UNCONFIRMED,
  ONLINE_PAYMENT,
  AI_AGENT,
  EMPLOYEE_LEGACY,
  RECORDED_SINCE,
  isWaiting,
  normalizeRequestedSource,
  nextConfirmationSource,
  resolveConfirmationSource,
  findAiActorId,
  classifyConfirmation,
  buildConfirmationSourceWhere,
  recordLateCustomerConfirmation,
  createConfirmationBreakdown,
  loadEarlierActors,
};
