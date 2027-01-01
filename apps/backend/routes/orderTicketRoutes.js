'use strict';

/** Mounted under /orders-new/tickets, behind the sign-in, company and orders.view checks of routes/orders.js. */
const express = require('express');
const { isMerchantUser } = require('../utils/merchantAccountScope');
const { getUserPermissions, hasPermission } = require('../services/permissionService');
const { getSharedPrismaClient } = require('../services/sharedDatabase');
const tickets = require('../services/orderTickets');

const router = express.Router();
const WORK_PERMISSIONS = ['orders.edit', 'orders.status.change'];

router.use((req, res, next) => {
  req.ticketCompanyId = req.user?.effectiveCompanyId || req.user?.companyId;
  if (!req.ticketCompanyId || isMerchantUser(req.user) || req.user.role === 'AFFILIATE') {
    return res.status(403).json({ success: false, message: 'غير مصرح' });
  }
  req.ticketActor = {
    id: req.user.id,
    name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || req.user.email || 'موظف',
  };
  return next();
});

/** Whoever holds or opened the ticket, and whoever may change orders. */
const mayWork = async (req, ticket) => [ticket.assignedTo, ticket.createdBy].includes(req.user.id)
  || hasPermission(await getUserPermissions(req.user.id, req.ticketCompanyId), WORK_PERMISSIONS);

const answer = (work) => async (req, res) => {
  try {
    res.json({ success: true, data: await work(req) });
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) console.error('❌ [ORDER-TICKET]', error);
    res.status(status).json({
      success: false,
      ...(error.code && status < 500 ? { code: error.code } : {}),
      message: status < 500 ? error.message : 'تعذر تنفيذ الطلب، جرّب تاني',
    });
  }
};

const working = (work) => answer(async (req) => {
  const ticket = await tickets.load(getSharedPrismaClient(), req.ticketCompanyId, req.params.id);
  if (!(await mayWork(req, ticket))) {
    throw Object.assign(new Error('التيكت ده مع موظف تاني'), { statusCode: 403 });
  }
  return work({ companyId: req.ticketCompanyId, id: ticket.id, actor: req.ticketActor }, req.body || {});
});

router.get('/', answer((req) => tickets.list({
  companyId: req.ticketCompanyId, userId: req.user.id,
  view: req.query.view, kind: req.query.kind, q: req.query.q, page: req.query.page,
})));

router.get('/staff', answer((req) => tickets.staff({ companyId: req.ticketCompanyId })));

router.get('/order/:orderRef', answer((req) => tickets.ofOrder({
  companyId: req.ticketCompanyId, orderRef: req.params.orderRef,
})));

router.post('/', answer((req) => tickets.create({
  companyId: req.ticketCompanyId, actor: req.ticketActor, input: req.body || {},
})));

router.get('/:id', answer(async (req) => {
  const data = await tickets.detail({ companyId: req.ticketCompanyId, id: req.params.id });
  return { ...data, canWork: await mayWork(req, data.ticket) };
}));

router.post('/:id/note', answer((req) => tickets.addNote({
  companyId: req.ticketCompanyId, id: req.params.id, actor: req.ticketActor, text: req.body?.text,
})));

router.post('/:id/status', working((base, body) => tickets.setStatus({ ...base, status: body.status, waitingFor: body.waitingFor })));
router.post('/:id/assign', working((base, body) => tickets.assign({ ...base, userId: body.userId })));
router.post('/:id/due', working((base, body) => tickets.setDue({ ...base, dueAt: body.dueAt })));
router.post('/:id/solve', working((base, body) => tickets.solve({ ...base, resolution: body.resolution })));
router.post('/:id/reopen', working((base) => tickets.reopen(base)));

module.exports = router;
