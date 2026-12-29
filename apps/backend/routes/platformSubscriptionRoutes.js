const express = require('express');
const router = express.Router();
const platformSubscriptionController = require('../controller/platformSubscriptionController');
const verifyToken = require("../utils/verifyToken");
const { requireDbPermission } = require("../middleware/rbacMiddleware");

// settings.billing is the plan and subscription permission; only the owner has it by default.
const canManagePlan = requireDbPermission('settings.billing');
// Company admins must be able to pay too: a company created by MaxP staff has an admin and no owner.
const canPay = requireDbPermission(['settings.billing', 'finance.payments']);

const basicSubscriptionCheck = async (req, res, next) => {
  next();
};

// جميع الـ routes محمية بـ authentication
router.use(verifyToken.authenticateToken);

// Bundle activation — before subscription check so new users can activate
router.post('/messaging-checkout', canPay, platformSubscriptionController.messagingCheckout);
router.post('/messaging-upgrade', canPay, platformSubscriptionController.messagingUpgrade);
router.post('/lp-activate', canPay, platformSubscriptionController.lpActivate);
router.post('/lp-checkout', canPay, platformSubscriptionController.lpCheckout);

router.use(basicSubscriptionCheck);

// Get current subscription
router.get('/', platformSubscriptionController.getSubscription);

// Cancel subscription
router.post('/cancel', canManagePlan, platformSubscriptionController.cancelSubscription);

// Get billing history
router.get('/billing-history', platformSubscriptionController.getBillingHistory);

module.exports = router;
