'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const people = require('./people');
const { KINDS } = require('./policy');

const TYPE = 'order_ticket';
const urlOf = (ticket) => `/orders/tickets?id=${encodeURIComponent(ticket.id)}`;
const titleOf = (ticket) => `${KINDS[ticket.kind]?.label || 'مشكلة'} · أوردر #${ticket.order?.orderNumber || ''}`;

const quietly = (work) => Promise.resolve().then(work).catch((error) => {
  console.warn('⚠️ [ORDER-TICKET] notice failed:', error.message);
});

/** Open screens refresh themselves from this. It carries no customer data. */
const changed = (ticket) => {
  try {
    const io = require('../socketService').getIO?.();
    io?.to(`company_${ticket.companyId}`).emit('order:ticket', {
      id: ticket.id, orderId: ticket.orderId, orderNumber: ticket.order?.orderNumber || null, status: ticket.status,
    });
  } catch (error) {
    console.warn('⚠️ [ORDER-TICKET] live refresh failed:', error.message);
  }
};

/** The bell and the phone of each person. */
const tell = async (userIds, ticket, { title = titleOf(ticket), body }) => {
  const prisma = getSharedPrismaClient();
  const { sendBrowserPushToUser } = require('../browserPushService');
  const socketService = require('../socketService');
  const url = urlOf(ticket);
  for (const userId of new Set(userIds.filter(Boolean))) {
    await quietly(async () => {
      const row = await prisma.notification.create({
        data: {
          companyId: ticket.companyId, userId, type: TYPE, title, message: body,
          data: { url, ticketId: ticket.id, orderId: ticket.orderId },
        },
      });
      socketService.sendToUser?.(userId, 'notification:new', row);
    });
    await quietly(() => sendBrowserPushToUser({
      companyId: ticket.companyId, userId, typeId: TYPE, title, body, url,
      tag: `order-ticket-${ticket.id}`,
      data: { source: TYPE, typeId: TYPE, ticketId: ticket.id, orderId: ticket.orderId },
    }));
  }
};

/** A ticket was given to somebody. Nobody is told about what they did themselves. */
const assigned = (ticket, actorId) => quietly(async () => {
  if (!ticket.assignedTo || ticket.assignedTo === actorId) return;
  await tell([ticket.assignedTo], ticket, { body: ticket.note || 'تيكت جديد عليك' });
});

/** The answer the ticket waited for arrived. */
const answered = (ticket, body) => quietly(() => tell([ticket.assignedTo], ticket, { body }));

/** The time passed: whoever holds it and the managers. */
const overdue = (ticket) => quietly(async () => {
  const managers = await people.managers(getSharedPrismaClient(), ticket.companyId);
  await tell([ticket.assignedTo, ...managers.map((person) => person.id)], ticket, {
    body: `ميعاد التيكت عدّى${ticket.assignedToName ? ` · المسؤول ${ticket.assignedToName}` : ''}`,
  });
});

module.exports = { changed, assigned, answered, overdue };
