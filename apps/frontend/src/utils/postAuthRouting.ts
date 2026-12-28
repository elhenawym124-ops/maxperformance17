/**
 * Single source of truth for "where does the user land after login / register".
 *
 * Precedence:
 *   1. session resume path (state.from — freshest intent, validated)
 *   2. saved default page (user.settings; localStorage only when settings are unknown)
 *   3. last page before logout — portal and system roles only, company staff
 *      always start on their role's page
 *   4. role-based page (see roleLanding.ts)
 */

import { canOpenCompanyDashboard, isPathAllowedForUser, isCompanyRole } from "./routeAccess";
import {
  parseUserSettings,
  readActiveAppSlugs,
  resolveRoleLanding,
  type RoleLandingUser,
} from "./roleLanding";
import {
  isMerchantPrivatePathAllowed,
  isAffiliatePrivatePathAllowed,
} from "./merchantAccess";
import { isDeveloperPortalPath } from "./developerAccess";

export interface PostAuthUser extends RoleLandingUser {
  id?: string;
  companyId?: string | null;
  company?: { id?: string | null; activeApps?: unknown[] } | null;
}

const SYSTEM_ROLES = new Set(["SUPER_ADMIN"]);

// تطبيقات المتجر/الأوردرات — الشركة اللي مفيهاش ولا واحد فيهم (زي مراكز التعليم)
// ما ينفعش تهبط على /orders بعد الدخول.
const ORDER_CORE_APP_SLUGS = [
  "order-core",
  "store",
  "store-basic",
  "store-pro",
  "ecommerce-basic",
  "ecommerce-pro",
  "pos-pro",
  "cafe-restaurant-pro",
];

const ORDER_SURFACE_PREFIXES = [
  "/orders",
  "/incomplete-orders",
  "/shipments",
  "/returns",
  "/preparation",
];

const isOrderSurfacePath = (path: string): boolean =>
  ORDER_SURFACE_PREFIXES.some(
    (prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`),
  );

/** الشركة مفيهاش بيانات تطبيقات → ما نمنعش (fail-open). */
const canLandOnOrderSurface = (user?: PostAuthUser | null): boolean => {
  const slugs = readActiveAppSlugs(user);
  if (slugs.length === 0) return true;
  return slugs.some((slug) => ORDER_CORE_APP_SLUGS.includes(slug));
};

const isSystemUserRole = (role?: string | null): boolean =>
  Boolean(role && SYSTEM_ROLES.has(role));

const readDefaultPage = (settings: unknown): string | null => {
  const page = parseUserSettings(settings)["defaultPage"];
  return typeof page === "string" && isAllowedPostAuthPath(page) ? page : null;
};

/** Paths that are public / auth / checkout and must never be a post-auth landing. */
const NON_APP_PATH_PREFIXES = [
  "/auth/",
  "/developer/login",
  "/developer/register",
  "/register/",
  "/affiliate-register",
  "/payment/",
  "/checkout/",
  "/apply/",
  "/for-merchants",
  "/lp/",
  "/theme-demo/",
  "/store",
  "/cafe-demo",
  "/book/",
  "/company-links/",
  "/i/",
  "/portal-connect",
  "/client-portal/login",
  "/test-public",
];

export const isAllowedPostAuthPath = (path: string | null | undefined): boolean => {
  if (!path || !path.startsWith("/")) return false;
  if (path === "/" || path === "/i") return false;
  if (NON_APP_PATH_PREFIXES.some((p) => path === p || path.startsWith(p))) {
    return false;
  }
  return true;
};

const getDefaultPageKey = (user?: PostAuthUser | null): string => {
  const companyId = user?.companyId || user?.company?.id;
  const suffix = [user?.id, companyId].filter(Boolean).join(":");
  return suffix ? `maxp_defaultPage:${suffix}` : "maxp_defaultPage";
};

export const saveDefaultPagePreference = (
  user: PostAuthUser | null | undefined,
  page: string | null,
): void => {
  if (page && !isAllowedPostAuthPath(page)) return;
  try {
    const key = getDefaultPageKey(user);
    if (page) localStorage.setItem(key, page);
    else localStorage.removeItem(key);
    // Remove legacy un-scoped key if present
    localStorage.removeItem("maxp-default-page");
  } catch {
    // storage unavailable
  }
};

export const getDefaultPagePreference = (
  user?: PostAuthUser | null,
): string | null => {
  try {
    const key = getDefaultPageKey(user);
    const stored = localStorage.getItem(key);
    if (stored && isAllowedPostAuthPath(stored)) return stored;
    const legacy = localStorage.getItem("maxp-default-page");
    if (legacy && isAllowedPostAuthPath(legacy)) return legacy;
    return null;
  } catch {
    return null;
  }
};

const getLastPathKey = (user?: PostAuthUser | null): string => {
  const companyId = user?.companyId || user?.company?.id;
  const suffix = [user?.id, companyId].filter(Boolean).join(":");
  return suffix ? `maxp_lastPath:${suffix}` : "maxp_lastPath";
};

export const saveLastPath = (
  user: PostAuthUser | null | undefined,
  pathname: string,
): void => {
  if (!user?.id || isCompanyRole(user.role) || !isAllowedPostAuthPath(pathname)) return;
  // System roles (SUPER_ADMIN) must only resume their own dashboard surface,
  // never company pages like /apps that are technically allowed but not the
  // intended landing after login.
  if (isSystemUserRole(user?.role) && !pathname.startsWith("/super-admin/")) {
    return;
  }
  if (user?.role === "SHIPPING_CLIENT" && !pathname.startsWith("/client-portal/shipping")) {
    return;
  }
  if (user?.role === "THEME_DEVELOPER" && !isDeveloperPortalPath(pathname)) {
    return;
  }
  try {
    localStorage.setItem(getLastPathKey(user), pathname);
  } catch {
    // storage unavailable — ignore
  }
};

export const getLastPath = (user?: PostAuthUser | null): string | null => {
  if (!user?.id) return null;
  try {
    return localStorage.getItem(getLastPathKey(user));
  } catch {
    return null;
  }
};

const isResumePathAllowed = (
  path: string,
  user?: PostAuthUser | null,
): boolean => {
  if (!isAllowedPostAuthPath(path)) return false;
  // System roles (SUPER_ADMIN) may only resume their own dashboard surface.
  if (isSystemUserRole(user?.role) && !path.startsWith("/super-admin/")) {
    return false;
  }
  if (!isPathAllowedForUser(path, user)) return false;
  if (/^\/company-dashboard(?:[?#]|$)/.test(path) && !canOpenCompanyDashboard(user)) return false;

  // شركة من غير تطبيقات متجر/أوردرات (زي مركز تعليمي) ما تهبطش على صفحة الأوردرات (403)
  if (isOrderSurfacePath(path) && !canLandOnOrderSurface(user)) return false;

  // Merchant / affiliate / shipping client shells must stay inside their allowed surface.
  if (user?.role === "MERCHANT" && !isMerchantPrivatePathAllowed(path)) {
    return false;
  }
  if (user?.role === "AFFILIATE" && !isAffiliatePrivatePathAllowed(path)) {
    return false;
  }
  if (user?.role === "SHIPPING_CLIENT" && !path.startsWith("/client-portal/shipping")) {
    return false;
  }
  if (user?.role === "THEME_DEVELOPER" && !isDeveloperPortalPath(path)) {
    return false;
  }
  return true;
};

export const resolvePostAuthDestination = (
  user?: PostAuthUser | null,
  stateFromPath?: string | null,
): string => {
  // 1) Session resume (freshest intent — redirected from a protected page).
  if (stateFromPath && isResumePathAllowed(stateFromPath, user)) {
    return stateFromPath;
  }

  // 2) Saved default landing page (user's configured preference).
  const defaultPage =
    user?.settings === undefined
      ? getDefaultPagePreference(user)
      : readDefaultPage(user?.settings);
  if (defaultPage && isResumePathAllowed(defaultPage, user)) return defaultPage;

  // 3) Last page before logout (portal and system roles).
  const lastPath = isCompanyRole(user?.role) ? null : getLastPath(user);
  if (lastPath && isResumePathAllowed(lastPath, user)) {
    return lastPath;
  }

  // 4) Role-based fallback.
  if (user?.role === "THEME_DEVELOPER") return "/developer/themes";
  if (user?.role === "SHIPPING_CLIENT") return "/client-portal/shipping";
  if (user?.role === "MERCHANT") return "/merchant-portal";
  if (user?.role === "AFFILIATE") return "/affiliates/dashboard";
  if (isSystemUserRole(user?.role)) {
    try {
      const saved = localStorage.getItem("superAdmin_lastPath");
      if (saved?.startsWith("/super-admin/")) return saved;
    } catch {
      // ignore
    }
    return "/super-admin/dashboard";
  }
  if (user && isCompanyRole(user.role)) return resolveRoleLanding(user);
  return "/marketplace";
};

/** Backward-compatible wrapper used by existing callers. */
export const getPostAuthDestination = (
  user?: PostAuthUser | null,
): string => resolvePostAuthDestination(user);
