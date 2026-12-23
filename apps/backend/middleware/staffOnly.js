// authenticateToken also accepts people outside the company team, and requireCompanyAccess lets them
// through because they have no membership row. Staff routers must refuse them explicitly.
const OUTSIDE_ROLES = new Set(['CUSTOMER', 'COURIER', 'STUDENT', 'SHIPPING_CLIENT', 'MERCHANT', 'AFFILIATE', 'THEME_DEVELOPER']);

// The API each outside role's own pages call. "GET /x/:id" is that route only, "/x" is everything under it.
// Under a listed prefix, the router itself decides what the role may do.
const LEARNER = [
  'GET /academy/student/me', 'POST /academy/lessons/:id/complete', 'POST /academy/lessons/:id/submit-quiz',
  'POST /academy/lessons/:id/submit-exercise',
];
const ACCOUNT = [
  'GET /auth/me', 'PUT /auth/me', 'PUT /auth/change-password', 'POST /auth/logout-all', 'GET /auth/companies',
  'POST /auth/switch-company/:id', 'POST /auth/set-default-company/:id',
  'GET /companies/current', 'GET /user/settings', 'PUT /user/settings',
  'POST /user/image-gallery/upload', 'DELETE /user/image-gallery/:id', // profile picture
];
// Merchants and affiliates work inside the dashboard layout, with its header, notifications and profile page.
const DASHBOARD = [
  ...ACCOUNT, '/notifications', '/user-api-keys', 'GET /settings/sidebar', 'GET /wallet/balance',
  'GET /companies/:id', // answers them with the name and currency only
];
const OUTSIDE_ROUTES = {
  CUSTOMER: [
    ...LEARNER, '/public/customers', '/wholesale-portal', 'GET /companies/current',
    'GET /wallet/my-wallet', 'GET /wallet/my-transactions', 'POST /wallet/use-balance',
  ],
  STUDENT: LEARNER,
  COURIER: ['/courier-portal', 'GET /couriers/runs', 'GET /couriers/runs/:id', 'PATCH /couriers/runs/:id/shipments/:id'],
  SHIPPING_CLIENT: [...ACCOUNT, '/shipping-client'],
  THEME_DEVELOPER: [...ACCOUNT, '/theme-developer', 'POST /marketplace/themes/:slug/reviews'],
  AFFILIATE: [
    ...DASHBOARD, '/affiliates',
    // The manual order page.
    '/orders-new', '/orders-v2', '/orders-enhanced', 'GET /products', 'GET /products/:id', 'GET /products/categories',
    'GET /products/:id/variants', 'GET /shipping-zones', 'GET /shipping-zones/active', 'GET /shipping-zones/find-price',
    'POST /coupons/validate', 'POST /customer-blocklist/check',
  ],
  MERCHANT: [
    ...DASHBOARD, '/merchant-portal', '/orders-new', '/orders-v2', 'POST /orders-export/package', '/products', '/warehouses',
    'GET /inventory', 'GET /inventory/alerts', 'GET /inventory/movements', 'GET /inventory/product/:id',
    'GET /inventory/reorder-points', 'POST /inventory/products', 'POST /inventory/update-stock', 'POST /inventory/transfer',
    // Lists the shared orders page loads.
    'GET /order-status', 'GET /order-workflow/allowed-transitions', 'GET /analytics/status-summary',
    'GET /turbo/governments', 'GET /turbo/areas/:id',
  ],
};

const toPattern = (route) => {
  const [method, path] = route.includes(' ') ? route.split(' ') : ['[A-Z]+', `${route}(/.*)?`];
  return new RegExp(`^${method} ${path.replace(/:\w+/g, '[^/]+')}$`);
};
const OUTSIDE_PATTERNS = Object.fromEntries(Object.entries(OUTSIDE_ROUTES).map(([role, routes]) => [role, routes.map(toPattern)]));

// A scoped API key carries its owner's role in baseRole.
const outsideRole = (user) => [user?.role, user?.baseRole].find((role) => OUTSIDE_ROLES.has(role));

/**
 * Refuses outside roles, except on the routes `isAllowed(req)` says they really use.
 * Place it right after the check that sets the company the handlers read.
 */
const staffOnly = (isAllowed = () => false) => (req, res, next) => {
  const role = outsideRole(req.user);
  if (!role || isAllowed(req, role)) return next();
  return res.status(403).json({
    success: false,
    code: 'STAFF_ONLY',
    message: 'هذا المسار متاح لفريق عمل الشركة فقط',
  });
};

/** Runs inside authenticateToken and requireCompanyAccess, so a new router is closed to outsiders by default. */
const outsidersOnTheirRoutes = staffOnly((req, role) => {
  const path = `${req.baseUrl || ''}${req.path || ''}`.replace(/^\/api(\/v1)?(?=\/)/, '').replace(/(.)\/+$/, '$1');
  return OUTSIDE_PATTERNS[role].some((pattern) => pattern.test(`${req.method} ${path}`));
});

module.exports = { staffOnly, outsidersOnTheirRoutes, outsideRole };
