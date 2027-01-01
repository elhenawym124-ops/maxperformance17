'use strict';

/** Mounted under /orders-new/preparation/requests, behind the sign-in and company checks of routes/orders.js. */
const express = require('express');
const { requireDbPermission } = require('../middleware/rbacMiddleware');
const { isMerchantUser } = require('../utils/merchantAccountScope');
const decide = require('../services/preparationRequests/decide');
const batches = require('../services/preparationRequests/batches');
const handover = require('../services/preparationRequests/handover');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const router = express.Router();

const canAnswer = requireDbPermission(['orders.preparation.manage', 'orders.status.change']);

router.use((req, res, next) => {
  req.prepCompanyId = req.user?.effectiveCompanyId || req.user?.companyId;
  if (!req.prepCompanyId || isMerchantUser(req.user)) {
    return res.status(403).json({ success: false, message: 'غير مصرح' });
  }
  req.prepActor = {
    id: req.user.id,
    name: `${req.user.firstName || ''} ${req.user.lastName || ''}`.trim() || req.user.email || 'موظف',
  };
  return next();
});

const answer = (work) => async (req, res) => {
  try {
    res.json({ success: true, data: await work(req) });
  } catch (error) {
    const status = error.statusCode || 500;
    if (status >= 500) console.error('❌ [PREP-REQUEST]', error);
    res.status(status).json({
      success: false,
      ...(error.code ? { code: error.code } : {}),
      message: status < 500 ? error.message : 'تعذر تنفيذ الطلب، جرّب تاني',
    });
  }
};

const base = (req) => ({ companyId: req.prepCompanyId, id: req.params.id, actor: req.prepActor });

router.get('/', answer((req) => decide.list({ companyId: req.prepCompanyId })));

router.get('/order/:orderRef', answer((req) => decide.list({
  companyId: req.prepCompanyId, orderRef: req.params.orderRef,
})));

router.get('/batches', answer((req) => batches.list({ companyId: req.prepCompanyId })));

router.get('/batches/:id', answer((req) => batches.detail({ companyId: req.prepCompanyId, id: req.params.id })));

router.post('/handover', canAnswer, answer((req) => handover.scan({
  companyId: req.prepCompanyId, code: req.body?.code, actor: req.prepActor,
})));

router.post('/cancel', requireDbPermission('orders.status.change'), answer((req) => decide.cancelHere({
  companyId: req.prepCompanyId, orderRef: req.body?.orderNumber, reason: req.body?.reason, actor: req.prepActor,
})));

router.post('/:id/approve', canAnswer, answer((req) => decide.approve({ ...base(req), version: req.body?.version })));

router.post('/:id/reject', canAnswer, answer((req) => decide.reject({
  ...base(req), version: req.body?.version, code: req.body?.code, note: req.body?.note,
})));

router.post('/:id/waybill-done', canAnswer, answer((req) => decide.waybillDone(base(req))));

// Whoever asked may take it back; anyone who may answer may too.
router.post('/:id/withdraw', async (req, res, next) => {
  const mine = await getSharedPrismaClient().orderPreparationRequest.findFirst({
    where: { id: req.params.id, companyId: req.prepCompanyId, requestedBy: req.user.id }, select: { id: true },
  }).catch(() => null);
  return mine ? next() : canAnswer(req, res, next);
}, answer((req) => decide.withdraw(base(req))));

module.exports = router;
