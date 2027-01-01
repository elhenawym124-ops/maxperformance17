'use strict';

const { getSharedPrismaClient } = require('../sharedDatabase');
const { rejectReasonLabel } = require('./policy');

const PUSH_TYPE = 'preparation_request';
const QUEUE_PERMISSIONS = ['orders.preparation.view', 'orders.preparation.manage'];
const MANAGER_ROLES = ['OWNER', 'COMPANY_ADMIN', 'MANAGER'];

const quietly = (work) => {
  Promise.resolve().then(work).catch((error) => {
    console.warn('⚠️ [PREP-REQUEST] notice failed:', error.message);
  });
};

/** Open screens refresh themselves from this. It carries no customer data. */
const emit = (request, order) => {
  const io = require('../socketService').getIO?.();
  io?.to(`company_${request.companyId}`).emit('preparation:request', {
    id: request.id,
    orderId: request.orderId,
    orderNumber: order?.orderNumber || null,
    type: request.type,
    status: request.status,
    requestedBy: request.requestedBy || null,
    rejectReason: rejectReasonLabel(request.type, request.rejectCode),
  });
};

const memberIds = async (companyId, allows) => {
  const { getUserPermissions, hasPermission } = require('../permissionService');
  const members = await getSharedPrismaClient().userCompany.findMany({
    where: { companyId, isActive: true },
    select: { userId: true, role: true, roleRef: { select: { key: true } } },
  });
  const keep = await Promise.all(members.map(async (member) => {
    const role = member.roleRef?.key || member.role;
    if (role === 'OWNER' || MANAGER_ROLES.includes(role)) return true;
    return allows ? hasPermission(await getUserPermissions(member.userId, companyId), allows) : false;
  }));
  return members.filter((_, i) => keep[i]).map((member) => member.userId);
};

const push = async (userIds, { request, title, body, url }) => {
  const { sendBrowserPushToUser } = require('../browserPushService');
  for (const userId of userIds) {
    await sendBrowserPushToUser({
      companyId: request.companyId,
      userId,
      typeId: PUSH_TYPE,
      title,
      body,
      url,
      tag: `preparation-request-${request.id}`,
      requireInteraction: true,
      data: { source: PUSH_TYPE, requestId: request.id, orderId: request.orderId, typeId: PUSH_TYPE },
    }).catch((error) => console.warn('⚠️ [PREP-REQUEST] push failed:', error.message));
  }
};

const titleOf = (request, order) =>
  `${request.type === 'CANCEL' ? 'طلب إلغاء' : 'طلب تعديل'} على أوردر #${order?.orderNumber || ''}`;
const QUEUE_URL = '/orders/preparation?requests=pending';

const created = ({ request, order, isNew = true }) => quietly(async () => {
  emit(request, order);
  if (!isNew) return;
  const people = (await memberIds(request.companyId, QUEUE_PERMISSIONS)).filter((id) => id !== request.requestedBy);
  await push(people, {
    request,
    title: titleOf(request, order),
    body: 'الأوردر واقف لحد ما التجهيز يرد',
    url: QUEUE_URL,
  });
});

const decided = ({ request, order }) => quietly(async () => {
  emit(request, order);
  if (request.status !== 'REJECTED') return;
  // Whoever asked has to speak to the customer. When the customer asked, a manager has to.
  const people = request.requestedBy ? [request.requestedBy] : await memberIds(request.companyId, null);
  await push(people, {
    request,
    title: `${titleOf(request, order)} اترفض`,
    body: rejectReasonLabel(request.type, request.rejectCode) || '',
    url: `/orders/${encodeURIComponent(order?.orderNumber || request.orderId)}`,
  });
});

const overdue = async ({ request, order }) => {
  await push(await memberIds(request.companyId, null), {
    request,
    title: `${titleOf(request, order)} من غير رد`,
    body: 'عدّى 10 دقايق والأوردر واقف',
    url: QUEUE_URL,
  });
};

/** Whoever may confirm or edit orders. Used when a customer wants something other than a cancel. */
const tellOrderStaff = ({ order, title, body }) => quietly(async () => {
  await push(await memberIds(order.companyId, ['orders.status.change', 'orders.edit']), {
    request: { id: `customer-${order.id}`, companyId: order.companyId, orderId: order.id },
    title,
    body,
    url: `/orders/${encodeURIComponent(order.orderNumber || order.id)}`,
  });
});

module.exports = { created, decided, overdue, tellOrderStaff, memberIds, PUSH_TYPE };
