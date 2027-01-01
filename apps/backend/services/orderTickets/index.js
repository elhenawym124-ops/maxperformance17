'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const people = require('./people');
const notify = require('./notify');
const follow = require('./follow');
const {
  KINDS, WAITING_FOR, AFTER_ANSWER_HOURS, OPEN_STATUSES, SOURCES, inHours, isOpen, fail, cleanText,
} = require('./policy');

const PAGE_SIZE = 30;
const MAX_DUE_DAYS = 60;
const ORDER_FIELDS = {
  id: true, orderNumber: true, status: true, customStatusCode: true, total: true, currency: true, createdAt: true,
  customerName: true, customerPhone: true, trackingNumber: true, turboTrackingNumber: true,
};
const WITH_ORDER = { order: { select: ORDER_FIELDS } };

const load = async (prisma, companyId, id) => {
  const ticket = await prisma.orderTicket.findFirst({ where: { id: String(id), companyId }, include: WITH_ORDER });
  if (!ticket) throw fail('التيكت مش موجود', 404);
  return ticket;
};

const findOrder = async (prisma, companyId, ref) => {
  const key = cleanText(ref, 100);
  const order = key && await prisma.order.findFirst({
    where: { companyId, OR: [{ id: key }, { orderNumber: key }] },
    select: { id: true, orderNumber: true, assignedTo: true, conversationId: true },
  });
  if (order) return order;
  const guest = key && await prisma.guestOrder.findFirst({
    where: { companyId, OR: [{ id: key }, { orderNumber: key }] }, select: { id: true },
  });
  throw fail(guest ? 'الطلب ده لسه ما اتسجلش كأوردر كامل' : 'الطلب مش موجود', 404);
};

/** One writer at a time in a company: two tickets must not take one number, nor one problem two tickets. */
const inCompany = (prisma, companyId, work) => prisma.$transaction(async (tx) => {
  await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId} FOR NO KEY UPDATE`;
  return work(tx);
}, { maxWait: 10000, timeout: 20000 });

const addEvent = (tx, ticket, type, actor, { text = null, data } = {}) => tx.orderTicketEvent.create({
  data: {
    companyId: ticket.companyId, ticketId: ticket.id, type, text, ...(data ? { data } : {}),
    actorId: actor.id || null, actorName: actor.name || null,
  },
});

/** Opens a ticket. The same problem on the same order goes to the ticket that is already open. */
const create = async ({ prisma = getSharedPrismaClient(), companyId, actor, input }) => {
  const kind = String(input?.kind || '').toUpperCase();
  if (!KINDS[kind]) throw fail('اختار نوع المشكلة');
  const note = cleanText(input.note);
  const source = SOURCES.includes(input.source) ? input.source : 'STAFF';
  const order = await findOrder(prisma, companyId, input.orderRef);

  const chatId = cleanText(input.conversationId, 100) || order.conversationId;
  const chat = chatId && await prisma.conversation.findFirst({ where: { id: chatId, companyId }, select: { id: true } });
  const conversationId = chat?.id || null;

  let owner = null;
  if (input.assignedTo) {
    owner = await people.staffMember(prisma, companyId, input.assignedTo);
    if (!owner) throw fail('الموظف ده مش شغال في الشركة');
  } else {
    owner = await people.ownerFor(prisma, { companyId, order, conversationId });
  }

  const { id, existed } = await inCompany(prisma, companyId, async (tx) => {
    const open = await tx.orderTicket.findFirst({
      where: { companyId, orderId: order.id, kind, status: { in: OPEN_STATUSES } }, select: { id: true, companyId: true },
    });
    if (open) {
      if (note) await addEvent(tx, open, 'NOTE', actor, { text: note });
      return { id: open.id, existed: true };
    }
    const last = await tx.orderTicket.findFirst({
      where: { companyId }, orderBy: { number: 'desc' }, select: { number: true },
    });
    const ticket = await tx.orderTicket.create({
      data: {
        companyId, orderId: order.id, number: (last?.number || 0) + 1, kind, note, source, conversationId,
        assignedTo: owner?.id || null, assignedToName: owner?.name || null, dueAt: inHours(KINDS[kind].hours),
        createdBy: actor.id, createdByName: actor.name,
      },
    });
    await addEvent(tx, ticket, 'CREATED', actor, { text: note, data: { source } });
    return { id: ticket.id, existed: false };
  });

  const ticket = await load(prisma, companyId, id);
  notify.changed(ticket);
  if (!existed) notify.assigned(ticket, actor.id);
  return { ticket, existed };
};

const VIEWS = {
  mine: (userId) => ({ status: { in: OPEN_STATUSES }, assignedTo: userId }),
  late: () => ({ status: { in: OPEN_STATUSES }, dueAt: { lt: new Date() } }),
  waiting: () => ({ status: 'WAITING' }),
  open: () => ({ status: { in: OPEN_STATUSES } }),
  solved: () => ({ status: 'SOLVED' }),
};

const searchWhere = (query) => {
  const text = cleanText(query, 60)?.replace(/^#/, '');
  if (!text) return {};
  const contains = { contains: text, mode: 'insensitive' };
  const inOrder = { order: { OR: [{ orderNumber: contains }, { customerName: contains }, { customerPhone: { contains: text } }] } };
  return /^\d{1,7}$/.test(text) ? { OR: [{ number: Number(text) }, inOrder] } : inOrder;
};

const list = async ({ prisma = getSharedPrismaClient(), companyId, userId, view = 'mine', kind, q, page = 1 }) => {
  const name = VIEWS[view] ? view : 'mine';
  const type = KINDS[String(kind || '').toUpperCase()] ? { kind: String(kind).toUpperCase() } : {};
  const skip = (Math.min(Math.max(Number.parseInt(page, 10) || 1, 1), 1000) - 1) * PAGE_SIZE;
  const count = (key) => prisma.orderTicket.count({ where: { companyId, ...VIEWS[key](userId) } });
  const [rows, mine, late, waiting, open] = await Promise.all([
    prisma.orderTicket.findMany({
      where: { companyId, AND: [VIEWS[name](userId), type, searchWhere(q)] },
      include: WITH_ORDER,
      orderBy: name === 'solved' ? [{ solvedAt: 'desc' }, { id: 'desc' }] : [{ dueAt: 'asc' }, { id: 'asc' }],
      skip,
      take: PAGE_SIZE + 1,
    }),
    count('mine'), count('late'), count('waiting'), count('open'),
  ]);
  return { tickets: rows.slice(0, PAGE_SIZE), hasMore: rows.length > PAGE_SIZE, counts: { mine, late, waiting, open } };
};

/** The tickets of one order, the open ones first. */
const ofOrder = async ({ prisma = getSharedPrismaClient(), companyId, orderRef }) => {
  const order = await findOrder(prisma, companyId, orderRef);
  const rows = await prisma.orderTicket.findMany({
    where: { companyId, orderId: order.id }, include: WITH_ORDER, orderBy: { createdAt: 'desc' }, take: 20,
  });
  return [...rows.filter(isOpen), ...rows.filter((ticket) => !isOpen(ticket))];
};

/** Each link with where that work stands now. */
const linksOf = async (prisma, ticket) => {
  const links = await prisma.orderTicketLink.findMany({ where: { ticketId: ticket.id }, orderBy: { createdAt: 'asc' } });
  const ids = (kind) => links.filter((link) => link.kind === kind).map((link) => link.targetId);
  const { companyId } = ticket;
  const [returns, orders, carrier] = await Promise.all([
    ids('RETURN').length ? prisma.returnRequest.findMany({
      where: { companyId, id: { in: ids('RETURN') } }, select: { id: true, isReviewed: true },
    }) : [],
    ids('EXCHANGE').length ? prisma.order.findMany({
      where: { companyId, id: { in: ids('EXCHANGE') } }, select: { id: true, status: true, orderNumber: true },
    }) : [],
    ids('CARRIER').length ? prisma.carrierTicket.findMany({
      where: { companyId, externalId: { in: ids('CARRIER') } }, select: { externalId: true, providerKey: true, status: true },
    }) : [],
  ]);
  return links.flatMap((link) => {
    const target = link.kind === 'CARRIER'
      ? carrier.find((row) => row.externalId === link.targetId && row.providerKey === link.provider)
      : [...returns, ...orders].find((row) => row.id === link.targetId);
    // A deleted return or order leaves its event in the log, not a dead link.
    return target ? [{
      id: link.id, kind: link.kind, targetId: link.targetId, provider: link.provider,
      label: target.orderNumber || link.label,
      // The returns page works with reviewed or not; the row's own status is not kept up to date.
      state: link.kind === 'RETURN' ? (target.isReviewed ? 'REVIEWED' : 'PENDING') : target.status,
    }] : [];
  });
};

const detail = async ({ prisma = getSharedPrismaClient(), companyId, id }) => {
  const first = await load(prisma, companyId, id);
  const added = isOpen(first) ? await follow.linkFound(prisma, [first]) : 0;
  const ticket = added ? await load(prisma, companyId, id) : first;
  const [events, links] = await Promise.all([
    prisma.orderTicketEvent.findMany({ where: { ticketId: ticket.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] }),
    linksOf(prisma, ticket),
  ]);
  return { ticket, events, links };
};

/** Changes a ticket that is still in the state it was read in, and writes the event with it. */
const change = async (prisma, ticket, { data, type, text, eventData, actor }) => {
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.orderTicket.updateMany({
      where: { id: ticket.id, companyId: ticket.companyId, status: ticket.status }, data,
    });
    if (!count) throw fail('التيكت اتغيّر من حد تاني، حدّث الصفحة', 409);
    await addEvent(tx, ticket, type, actor, { text, data: eventData });
  });
  const fresh = await load(prisma, ticket.companyId, ticket.id);
  notify.changed(fresh);
  return fresh;
};

const loadOpen = async (prisma, companyId, id) => {
  const ticket = await load(prisma, companyId, id);
  if (!isOpen(ticket)) throw fail('التيكت مقفول، افتحه تاني الأول', 409);
  return ticket;
};

const addNote = async ({ prisma = getSharedPrismaClient(), companyId, id, actor, text }) => {
  const note = cleanText(text);
  if (!note) throw fail('اكتب الملاحظة');
  const ticket = await load(prisma, companyId, id);
  // The first word of whoever holds it means the work started.
  const starts = ticket.status === 'NEW' && ticket.assignedTo === actor.id;
  return change(prisma, ticket, { data: starts ? { status: 'WORKING' } : { status: ticket.status }, type: 'NOTE', text: note, actor });
};

const setStatus = async ({ prisma = getSharedPrismaClient(), companyId, id, actor, status, waitingFor }) => {
  const ticket = await loadOpen(prisma, companyId, id);
  if (status === 'WAITING') {
    const who = WAITING_FOR[waitingFor];
    if (!who) throw fail('اختار مستني مين');
    return change(prisma, ticket, {
      data: {
        status: 'WAITING', waitingFor, waitingSince: new Date(), dueAt: inHours(who.hours), overdueNotifiedAt: null,
      },
      type: 'STATUS', eventData: { status: 'WAITING', waitingFor }, actor,
    });
  }
  if (status !== 'WORKING') throw fail('الحالة دي مش معروفة');
  if (ticket.status === 'WORKING') return ticket;
  return change(prisma, ticket, {
    data: {
      status: 'WORKING', waitingFor: null, waitingSince: null,
      ...(ticket.status === 'WAITING' ? { dueAt: inHours(AFTER_ANSWER_HOURS), overdueNotifiedAt: null } : {}),
    },
    type: 'STATUS', eventData: { status: 'WORKING' }, actor,
  });
};

const assign = async ({ prisma = getSharedPrismaClient(), companyId, id, actor, userId }) => {
  const ticket = await loadOpen(prisma, companyId, id);
  const person = await people.staffMember(prisma, companyId, userId);
  if (!person) throw fail('الموظف ده مش شغال في الشركة');
  if (ticket.assignedTo === person.id) return ticket;
  const fresh = await change(prisma, ticket, {
    data: { assignedTo: person.id, assignedToName: person.name },
    type: 'ASSIGNED', text: person.name, eventData: { from: ticket.assignedTo, to: person.id }, actor,
  });
  notify.assigned(fresh, actor.id);
  return fresh;
};

const setDue = async ({ prisma = getSharedPrismaClient(), companyId, id, actor, dueAt }) => {
  const ticket = await loadOpen(prisma, companyId, id);
  const date = new Date(dueAt);
  const days = (date.getTime() - Date.now()) / (24 * 60 * 60 * 1000);
  if (!(days > 0 && days <= MAX_DUE_DAYS)) throw fail('اختار ميعاد جاي');
  return change(prisma, ticket, {
    data: { dueAt: date, overdueNotifiedAt: null }, type: 'DUE', eventData: { dueAt: date.toISOString() }, actor,
  });
};

const solve = async ({ prisma = getSharedPrismaClient(), companyId, id, actor, resolution }) => {
  const ticket = await loadOpen(prisma, companyId, id);
  const text = cleanText(resolution);
  return change(prisma, ticket, {
    data: {
      status: 'SOLVED', waitingFor: null, waitingSince: null, resolution: text,
      solvedAt: new Date(), solvedBy: actor.id, solvedByName: actor.name,
    },
    type: 'SOLVED', text, actor,
  });
};

const reopen = async ({ prisma = getSharedPrismaClient(), companyId, id, actor }) => {
  const ticket = await load(prisma, companyId, id);
  if (isOpen(ticket)) return ticket;
  await inCompany(prisma, companyId, async (tx) => {
    const other = await tx.orderTicket.findFirst({
      where: { companyId, orderId: ticket.orderId, kind: ticket.kind, status: { in: OPEN_STATUSES } }, select: { number: true },
    });
    if (other) throw fail(`فيه تيكت مفتوح لنفس المشكلة رقم ${other.number}`, 409);
    const { count } = await tx.orderTicket.updateMany({
      where: { id: ticket.id, companyId, status: 'SOLVED' },
      data: {
        status: 'WORKING', resolution: null, solvedAt: null, solvedBy: null, solvedByName: null,
        dueAt: inHours(KINDS[ticket.kind]?.hours || 24), overdueNotifiedAt: null,
      },
    });
    if (count) await addEvent(tx, ticket, 'REOPENED', actor);
  });
  const fresh = await load(prisma, companyId, id);
  notify.changed(fresh);
  notify.assigned(fresh, actor.id);
  return fresh;
};

const staff = ({ prisma = getSharedPrismaClient(), companyId }) => people.staff(prisma, companyId);

module.exports = { create, list, ofOrder, detail, addNote, setStatus, assign, setDue, solve, reopen, staff, load };
