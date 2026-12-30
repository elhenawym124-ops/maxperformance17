/**
 * What a product costs the company is for management and for roles granted the cost, the
 * purchases or the stock. Everyone else gets products without it, and cannot change it:
 * their form does not know the cost, so whatever it sends back would wipe the real one.
 *
 * Put these after authentication.
 */
const permissionService = require('../services/permissionService');

// A merchant only ever gets the products linked to them, with their own price as the cost.
const COST_ROLES = ['OWNER', 'COMPANY_ADMIN', 'MANAGER', 'SUPER_ADMIN', 'AI_SERVICE', 'MERCHANT'];
const COST_PERMISSIONS = ['products.cost.view', 'procurement.view', 'inventory.manage'];
const COST_KEYS = new Set(['cost', 'costPrice']);

const canViewProductCost = (user) =>
  COST_ROLES.includes(user?.role) || user?.service === true ||
  permissionService.hasPermission(user?.userPermissions, COST_PERMISSIONS);

const isPlain = (value) => value !== null && typeof value === 'object' && typeof value.toJSON !== 'function';
const isProduct = (value) => 'sku' in value || 'price' in value;

const withoutCost = (value, dropFrom = () => true) => {
  if (Array.isArray(value)) return value.map((item) => withoutCost(item, dropFrom));
  if (!isPlain(value)) return value;
  const drop = dropFrom(value);
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !(drop && COST_KEYS.has(key)))
      .map(([key, item]) => [key, withoutCost(item, dropFrom)])
  );
};

const hideCostFrom = (dropFrom) => (req, res, next) => {
  if (canViewProductCost(req.user)) return next();
  if (['PUT', 'PATCH'].includes(req.method) && req.body) req.body = withoutCost(req.body, dropFrom);
  const send = res.json;
  res.json = function json(body) {
    return send.call(this, withoutCost(body, dropFrom));
  };
  return next();
};

/** For routers about products: every cost in the answer is a product's. */
const hideProductCost = hideCostFrom();
/** For routers where a cost can also be a shipment's: only products lose it. */
const hideCostOfProducts = hideCostFrom(isProduct);

module.exports = { canViewProductCost, hideProductCost, hideCostOfProducts, withoutCost };
