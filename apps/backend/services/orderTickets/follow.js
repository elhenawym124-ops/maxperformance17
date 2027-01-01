'use strict';

/**
 * Keeps a ticket in step with the work done elsewhere. It only reads the returns, exchange orders, carrier tickets
 * and chats: none of them knows about order tickets.
 */
const { getSharedPrismaClient } = require('../sharedDatabase');
const notify = require('./notify');
const { OPEN_STATUSES, AFTER_ANSWER_HOURS, inHours } = require('./policy');

const SYSTEM = 'النظام';
const SWEEP_LIMIT = 500;
const upper = (value) => String(value || '').toUpperCase();
const codesOf = (order) => [order.orderNumber, order.turboTrackingNumber, order.trackingNumber].filter(Boolean);

const isExchangeOf = (row) => {
  try {
    const made = JSON.parse(row.metadata);
    // Some forms send the number of the first order without its id.
    return made?.originalOrderId
      ? made.originalOrderId === row.originalId : made?.originalOrderNumber === row.originalNumber;
  } catch {
    return false;
  }
};

/** Exchange orders made for these tickets' orders after the ticket was opened. Same customer, so an index serves it. */
const exchangesOf = async (prisma, ids) => {
  const rows = await prisma.$queryRawUnsafe(
    `SELECT t."id" AS "ticketId", t."orderId" AS "originalId", original."orderNumber" AS "originalNumber", o."id", o."orderNumber", o."metadata"
     FROM "order_tickets" t
     JOIN "orders" original ON original."id" = t."orderId"
     JOIN "orders" o ON o."customerId" = original."customerId" AND o."companyId" = t."companyId"
     WHERE t."id" = ANY($1::text[]) AND o."id" <> t."orderId" AND o."createdAt" >= t."createdAt"
       AND (strpos(o."metadata", t."orderId") > 0 OR strpos(o."metadata", original."orderNumber") > 0)`,
    ids,
  );
  return rows.filter(isExchangeOf);
};

/** Making an exchange also writes a row among the returns. It is the exchange, not a second thing. */
const isExchangeRow = (row) => row.returnType?.code === 'EXCHANGE' || String(row.adminNotes || '').includes('"type":"exchange"');

/** Writes down the return, exchange or carrier ticket that appeared for these tickets. Returns how many were new. */
const linkFound = async (prisma, tickets) => {
  if (!tickets.length) return 0;
  const orderIds = tickets.map((ticket) => ticket.orderId);
  const oldest = new Date(Math.min(...tickets.map((ticket) => ticket.createdAt.getTime())));
  const [known, returns, exchanges, carrier] = await Promise.all([
    prisma.orderTicketLink.findMany({ where: { ticketId: { in: tickets.map((ticket) => ticket.id) } } }),
    prisma.returnRequest.findMany({
      where: { orderId: { in: orderIds } },
      select: { id: true, orderId: true, companyId: true, createdAt: true, adminNotes: true, returnType: { select: { code: true } } },
    }),
    exchangesOf(prisma, tickets.map((ticket) => ticket.id)),
    prisma.carrierTicket.findMany({
      where: {
        companyId: { in: [...new Set(tickets.map((ticket) => ticket.companyId))] },
        createdAt: { gte: oldest },
        OR: [{ orderId: { in: orderIds } }, { code: { in: tickets.flatMap((ticket) => codesOf(ticket.order)) } }],
      },
      select: { companyId: true, providerKey: true, externalId: true, orderId: true, code: true, createdAt: true },
    }),
  ]);
  const seen = new Set(known.map((link) => `${link.ticketId}|${link.kind}|${link.targetId}`));
  let added = 0;
  for (const ticket of tickets) {
    const codes = codesOf(ticket.order);
    const found = [
      ...returns.filter((row) => row.orderId === ticket.orderId && row.companyId === ticket.companyId && !isExchangeRow(row))
        .map((row) => ({ kind: 'RETURN', targetId: row.id })),
      ...exchanges.filter((row) => row.ticketId === ticket.id)
        .map((row) => ({ kind: 'EXCHANGE', targetId: row.id, label: row.orderNumber })),
      ...carrier.filter((row) => row.companyId === ticket.companyId && row.createdAt >= ticket.createdAt
        && (row.orderId === ticket.orderId || codes.includes(row.code)))
        .map((row) => ({ kind: 'CARRIER', targetId: row.externalId, label: row.externalId, provider: row.providerKey })),
    ].filter((link) => !seen.has(`${ticket.id}|${link.kind}|${link.targetId}`));
    if (!found.length) continue;
    const { count } = await prisma.orderTicketLink.createMany({
      data: found.map((link) => ({ ...link, companyId: ticket.companyId, ticketId: ticket.id })),
      skipDuplicates: true,
    });
    if (!count) continue;
    added += count;
    await prisma.orderTicketEvent.createMany({
      data: found.map((link) => ({
        companyId: ticket.companyId, ticketId: ticket.id, type: 'LINK', text: link.label || null,
        data: { kind: link.kind, targetId: link.targetId }, actorName: SYSTEM,
      })),
    });
    // Something was started for it, so somebody is on it. A return that was there before the ticket says nothing.
    const startedNow = found.some((link) => link.kind !== 'RETURN'
      || returns.some((row) => row.id === link.targetId && row.createdAt >= ticket.createdAt));
    if (startedNow) {
      const { count: started } = await prisma.orderTicket.updateMany({
        where: { id: ticket.id, status: 'NEW' }, data: { status: 'WORKING' },
      });
      if (started) ticket.status = 'WORKING';
    }
    notify.changed(ticket);
  }
  return added;
};

/** Two server processes run the sweep: only the one that changes the row writes the event. */
const move = async (prisma, ticket, data, event) => {
  const { count } = await prisma.orderTicket.updateMany({
    where: { id: ticket.id, status: ticket.status, updatedAt: ticket.updatedAt }, data,
  });
  if (!count) return false;
  await prisma.orderTicketEvent.create({
    data: { companyId: ticket.companyId, ticketId: ticket.id, actorName: SYSTEM, ...event },
  });
  Object.assign(ticket, data);
  notify.changed(ticket);
  return true;
};

const solve = (prisma, ticket, text, now) => move(prisma, ticket, {
  status: 'SOLVED', waitingFor: null, waitingSince: null, solvedAt: new Date(now), solvedByName: SYSTEM, resolution: text,
}, { type: 'SOLVED', text });

const wake = async (prisma, ticket, text, now) => {
  const moved = await move(prisma, ticket, {
    status: 'WORKING', waitingFor: null, waitingSince: null,
    dueAt: inHours(AFTER_ANSWER_HOURS, now), overdueNotifiedAt: null,
  }, { type: 'STATUS', text, data: { status: 'WORKING' } });
  if (moved) await notify.answered(ticket, text);
  return moved;
};

/**
 * Why each of these tickets is finished, by ticket id. Only what happened after the ticket was opened counts.
 * A return never closes one: nothing in the returns says the customer got the money, so a person does.
 */
const finished = async (prisma, tickets) => {
  const reasons = new Map();
  const ids = (kinds) => tickets.filter((ticket) => kinds.includes(ticket.kind));

  const swaps = ids(['EXCHANGE', 'DAMAGED']);
  const links = swaps.length ? await prisma.orderTicketLink.findMany({
    where: { kind: 'EXCHANGE', ticketId: { in: swaps.map((ticket) => ticket.id) } },
  }) : [];
  if (links.length) {
    const delivered = new Set((await prisma.order.findMany({
      where: { id: { in: links.map((link) => link.targetId) }, status: 'DELIVERED' }, select: { id: true },
    })).map((order) => order.id));
    for (const link of links) {
      if (delivered.has(link.targetId)) reasons.set(link.ticketId, 'البديل اتسلّم للعميل');
    }
  }

  const late = ids(['LATE']).filter((ticket) => upper(ticket.order.status) === 'DELIVERED');
  if (late.length) {
    const moves = await prisma.orderStatusHistory.findMany({
      where: { orderId: { in: late.map((ticket) => ticket.orderId) }, status: { in: ['DELIVERED', 'delivered'] } },
      select: { orderId: true, oldStatus: true, createdAt: true },
    });
    for (const ticket of late) {
      // A row that repeats the status is a note, not a delivery.
      if (moves.some((row) => row.orderId === ticket.orderId && upper(row.oldStatus) !== 'DELIVERED'
        && row.createdAt > ticket.createdAt)) reasons.set(ticket.id, 'الطلب اتسلّم للعميل');
    }
  }
  return reasons;
};

/** The answer each waiting ticket got since it started waiting, by ticket id. */
const answers = async (prisma, tickets) => {
  const texts = new Map();
  const waiting = tickets.filter((ticket) => ticket.status === 'WAITING' && ticket.waitingSince);

  const onCustomer = waiting.filter((ticket) => ticket.waitingFor === 'CUSTOMER' && ticket.conversationId);
  if (onCustomer.length) {
    const chats = await prisma.conversation.findMany({
      where: { id: { in: onCustomer.map((ticket) => ticket.conversationId) }, lastMessageIsFromCustomer: true },
      select: { id: true, companyId: true, lastMessageAt: true },
    });
    for (const ticket of onCustomer) {
      if (chats.some((chat) => chat.id === ticket.conversationId && chat.companyId === ticket.companyId
        && chat.lastMessageAt > ticket.waitingSince)) texts.set(ticket.id, 'العميل رد');
    }
  }

  const onCarrier = waiting.filter((ticket) => ticket.waitingFor === 'CARRIER');
  if (onCarrier.length) {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT DISTINCT t."id"
       FROM "order_tickets" t
       JOIN "order_ticket_links" l ON l."ticketId" = t."id" AND l."kind" = 'CARRIER'
       JOIN "carrier_tickets" c ON c."companyId" = t."companyId" AND c."providerKey" = l."provider" AND c."externalId" = l."targetId"
       JOIN "carrier_ticket_messages" m ON m."ticketId" = c."id"
       WHERE t."id" = ANY($1::text[]) AND m."direction" = 'INBOUND' AND m."createdAt" > t."waitingSince"`,
      onCarrier.map((ticket) => ticket.id),
    );
    rows.forEach((row) => texts.set(row.id, 'شركة الشحن ردت'));
  }
  return texts;
};

const tellOverdue = async (prisma, tickets, now) => {
  let told = 0;
  for (const ticket of tickets) {
    if (ticket.overdueNotifiedAt || ticket.dueAt.getTime() > now) continue;
    const { count } = await prisma.orderTicket.updateMany({
      where: { id: ticket.id, status: { in: OPEN_STATUSES }, overdueNotifiedAt: null, dueAt: ticket.dueAt },
      data: { overdueNotifiedAt: new Date(now) },
    });
    if (!count) continue;
    await notify.overdue(ticket);
    told += 1;
  }
  return told;
};

const sweep = async ({ prisma = getSharedPrismaClient(), now = Date.now() } = {}) => {
  const result = { open: 0, linked: 0, solved: 0, answered: 0, overdue: 0 };
  let cursor;
  for (;;) {
    const tickets = await prisma.orderTicket.findMany({
      where: { status: { in: OPEN_STATUSES } },
      include: {
        order: { select: { orderNumber: true, status: true, turboTrackingNumber: true, trackingNumber: true } },
      },
      orderBy: { id: 'asc' },
      take: SWEEP_LIMIT,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!tickets.length) return result;
    result.open += tickets.length;
    const added = await linkFound(prisma, tickets);
    result.linked += added;
    // Linking can touch a row; the next steps compare the time it was last changed.
    const fresh = added ? new Map((await prisma.orderTicket.findMany({
      where: { id: { in: tickets.map((ticket) => ticket.id) } }, select: { id: true, updatedAt: true },
    })).map((row) => [row.id, row.updatedAt])) : null;
    if (fresh) tickets.forEach((ticket) => { ticket.updatedAt = fresh.get(ticket.id) || ticket.updatedAt; });

    const done = await finished(prisma, tickets);
    for (const ticket of tickets) {
      if (done.has(ticket.id) && await solve(prisma, ticket, done.get(ticket.id), now)) result.solved += 1;
    }
    const replies = await answers(prisma, tickets);
    for (const ticket of tickets) {
      if (replies.has(ticket.id) && await wake(prisma, ticket, replies.get(ticket.id), now)) result.answered += 1;
    }
    result.overdue += await tellOverdue(prisma, tickets.filter((ticket) => OPEN_STATUSES.includes(ticket.status)), now);
    if (tickets.length < SWEEP_LIMIT) return result;
    cursor = tickets[tickets.length - 1].id;
  }
};

module.exports = { linkFound, sweep };
