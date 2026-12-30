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

// The ads pages save their tracking ids through the store settings too.
const TRACKING_KEY = /^(facebook|pixel|capi|clarity|event(Dedup|Match)|gdprCompliant$|hashUserData$|last(Pixel|Capi))/;
const PAYMENT_KEY = /payment|wallet|gateway/i;

const canSaveStoreSettings = (req, res, next) => {
  const keys = Object.keys(req.body || {});
  if (keys.length && keys.every((key) => TRACKING_KEY.test(key))) return next();
  return (keys.some((key) => PAYMENT_KEY.test(key)) ? canControlApps : canDesignStore)(req, res, next);
};

module.exports = { canControlApps, canDesignStore, canManageOffers, canChangeAppSettings, canSaveStoreSettings };
