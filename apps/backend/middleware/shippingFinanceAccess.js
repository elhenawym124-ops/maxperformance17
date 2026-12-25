/**
 * Who may move money or change prices in the shipping company app.
 * Custom roles pass when they hold the matching permission.
 */
const verifyToken = require('../utils/verifyToken');

const allow = (roles, permission) => (req, res, next) =>
  verifyToken.requireRole(roles, permission)(req, res, next);

const manageShippingMoney = allow(['COMPANY_ADMIN', 'OWNER', 'MANAGER', 'ACCOUNTANT'], 'courier.settlement.manage');
const manageShippingPricing = allow(['COMPANY_ADMIN', 'OWNER', 'MANAGER'], 'courier.settings.manage');
const manageCarrierSettings = allow(
  ['COMPANY_ADMIN', 'OWNER', 'MANAGER'],
  ['settings.shipping', 'settings.manage', 'courier.settings.manage'],
);

module.exports = { manageShippingMoney, manageShippingPricing, manageCarrierSettings };
