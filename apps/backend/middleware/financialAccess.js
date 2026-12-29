/**
 * Company revenue, profit and the like are for management and for roles granted the
 * financial reports. Everyone else keeps the working part of a report (counts, rates,
 * statuses) with its money figures empty.
 *
 * Put it after authentication and before cacheMiddleware, so the cached copy, which is
 * per user, is already the one this user may see.
 */
const permissionService = require('../services/permissionService');

const MONEY_KEY = new RegExp(
  [
    'revenue', 'profit', 'margin', 'cogs', 'commission', 'aov', '(total|amount)spent', 'lifetimevalue', 'codcollected$',
    'refund(amount|value)', 'totaldiscount', 'avgdiscount',
    '(order|cart|return|products|shipping|lost|restocked|inventory|carrier|conversion|total)value$',
    'lost(shipping|value)', '(avg|delivered|total|lost)shipping(cost)?$', 'shippingreturncost', '^cost$', '^totalcost$',
  ].join('|'),
  'i'
);

const isPlain = (value) => value !== null && typeof value === 'object' && typeof value.toJSON !== 'function';
const isNumeric = (value) =>
  typeof value === 'number' || typeof value === 'bigint' ||
  (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) ||
  // Prisma's Decimal; a Date is not money.
  (value !== null && typeof value === 'object' && !(value instanceof Date) && typeof value.toJSON === 'function');

const withoutMoney = (value, insideMoney = false) => {
  if (Array.isArray(value)) return value.map((item) => withoutMoney(item, insideMoney));
  if (isPlain(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withoutMoney(item, insideMoney || MONEY_KEY.test(key))])
    );
  }
  return insideMoney && isNumeric(value) ? null : value;
};

const mayViewFinancials = async (req) => {
  const user = req.user;
  // The agents' own service token: what an agent may tell whom is decided by its tools.
  if (user?.role === 'AI_SERVICE' || user?.service === true) return true;
  try {
    return await permissionService.canViewCompanyFinancials(user, user?.companyId);
  } catch (error) {
    console.error('[FINANCIAL-ACCESS] Check failed:', error.message);
    return false;
  }
};

const hideFinancials = async (req, res, next) => {
  if (await mayViewFinancials(req)) return next();
  const send = res.json;
  res.json = function json(body) {
    return send.call(this, isPlain(body) && !Array.isArray(body) ? { ...withoutMoney(body), financialsHidden: true } : withoutMoney(body));
  };
  return next();
};

const requireFinancials = async (req, res, next) => {
  if (await mayViewFinancials(req)) return next();
  return res.status(403).json({
    success: false,
    code: 'FINANCIALS_NOT_ALLOWED',
    message: 'هذا التقرير متاح للإدارة ولمن لديه صلاحية التقارير المالية',
  });
};

module.exports = { hideFinancials, requireFinancials, mayViewFinancials, withoutMoney };
