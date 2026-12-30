/**
 * Installing, removing and configuring the company's apps, and changing what its store
 * looks like or how it takes payment, are for the owner, the admin and roles granted the
 * settings. Put these after authentication.
 */
const { requireRole } = require('../utils/verifyToken');
const permissionService = require('../services/permissionService');
const { getSharedPrismaClient } = require('../services/sharedDatabase');

const ADMINS = ['OWNER', 'COMPANY_ADMIN', 'AI_SERVICE'];

const canControlApps = requireRole(ADMINS, 'settings.manage');
const canDesignStore = requireRole(ADMINS, ['settings.manage', 'storefront.theme']);
// Offers follow the coupons.
const canManageOffers = requireRole([...ADMINS, 'MANAGER'], ['marketing.coupons', 'settings.manage']);

// Apps whose settings have a permission of their own.
const APP_SETTINGS_PERMISSION = { 'internal-courier-fleet': 'courier.settings.manage' };

const canChangeAppSettings = async (req, res, next) => {
  const held = Object.entries(APP_SETTINGS_PERMISSION)
    .filter(([, permission]) => permissionService.hasPermission(req.user?.userPermissions, permission))
    .map(([slug]) => slug);
  if (!held.length || !req.user?.companyId) return canControlApps(req, res, next);
  try {
    const own = await getSharedPrismaClient().companyApp.findFirst({
      where: { id: req.params.id, companyId: req.user.companyId, app: { slug: { in: held } } },
      select: { id: true },
    });
    return own ? next() : canControlApps(req, res, next);
  } catch (error) {
    return next(error);
  }
};

// Ads pixels and visit tracking are the marketing team's work.
const canManageTracking = requireRole([...ADMINS, 'MANAGER'], ['marketing.campaigns', 'facebook.ads', 'settings.manage']);

// One request can save several kinds of settings; each kind needs its own right.
const TRACKING_KEY = /^(facebook|pixel|capi|tiktok|snap(Pixel|Track)|gtm|google(Ads|Analytics)|clarity|event(Dedup|Match)|gdprCompliant$|hashUserData$|last(Pixel|Capi))/;
const PAYMENT_KEY = /payment|wallet|gateway/i;
const OFFERS_KEY = 'hideUtilityBar'; // set on the free shipping page

const canSaveStoreSettings = (req, res, next) => {
  const keys = Object.keys(req.body || {});
  const rest = keys.filter((key) => !TRACKING_KEY.test(key) && key !== OFFERS_KEY);
  const checks = [];
  if (keys.some((key) => TRACKING_KEY.test(key))) checks.push(canManageTracking);
  if (keys.includes(OFFERS_KEY)) checks.push(canManageOffers);
  if (rest.length || !keys.length) checks.push(rest.some((key) => PAYMENT_KEY.test(key)) ? canControlApps : canDesignStore);
  const run = (index) => (index === checks.length ? next() : checks[index](req, res, () => run(index + 1)));
  return run(0);
};

module.exports = {
  canControlApps, canDesignStore, canManageOffers, canManageTracking, canChangeAppSettings, canSaveStoreSettings,
};
