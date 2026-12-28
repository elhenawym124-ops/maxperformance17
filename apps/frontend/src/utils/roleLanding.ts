/**
 * The page each kind of employee starts on after login.
 *
 * Built-in roles are matched by name; custom company roles by what their
 * permissions let them work on. A page is only offered when its app is active
 * for the company and allowed for this employee.
 */

import { normalizeRole, type RouteAccessUser } from "./routeAccess";

type AppEntry = string | { slug?: unknown; app?: { slug?: unknown } } | null;

export interface RoleLandingUser extends RouteAccessUser {
  company?: { activeApps?: unknown[] } | null;
  activeApps?: unknown[];
  settings?: string | Record<string, unknown> | null;
  /** True when the user has an employee record in the current company. */
  hasEmployeeProfile?: boolean;
}

export const parseUserSettings = (settings: unknown): Record<string, unknown> => {
  if (!settings) return {};
  try {
    const parsed = typeof settings === "string" ? JSON.parse(settings) : settings;
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

export const readActiveAppSlugs = (user?: RoleLandingUser | null): string[] => {
  const list = [user?.company?.activeApps, user?.activeApps].find(
    (value): value is unknown[] => Array.isArray(value) && value.length > 0,
  );
  return (list ?? [])
    .map((entry) => {
      if (typeof entry === "string") return entry;
      const record = entry as Exclude<AppEntry, string>;
      return record?.slug || record?.app?.slug;
    })
    .filter((slug): slug is string => typeof slug === "string" && slug.trim().length > 0)
    .map((slug) => slug.trim().toLowerCase());
};

/** Keeps the apps assigned to this employee; an empty assignment means all of them. */
export const filterAssignedApps = <T>(
  user: RoleLandingUser | null | undefined,
  apps: T[],
  getSlug: (app: T) => string,
): T[] => {
  if (["OWNER", "SUPER_ADMIN"].includes(normalizeRole(user?.role))) return apps;
  const assigned = parseUserSettings(user?.settings)["assignedApps"];
  if (!Array.isArray(assigned) || assigned.length === 0) return apps;
  const allowed = new Set(assigned.map((slug) => String(slug).trim().toLowerCase()));
  return apps.filter((app) => allowed.has(getSlug(app).trim().toLowerCase()));
};

const HR_APPS = ["hr-basic", "hr-core", "hr-pro", "hr-attendance-pro", "hr-payroll"];
const STORE_APPS = ["order-core", "store", "store-basic", "store-pro", "ecommerce-basic", "ecommerce-pro"];
const INBOX_PERMISSIONS = ["inbox.view", "inbox.send", "whatsapp.reply"];

interface WorkLanding {
  path: string;
  permissions: string[];
  apps: string[];
}

/** Most specialised work first: an accountant may also read orders, not the reverse. */
const WORK_LANDINGS: WorkLanding[] = [
  { path: "/accounting", permissions: ["accounting.view"], apps: ["accounting", "accounting-app"] },
  { path: "/hr/dashboard", permissions: ["hr.employees"], apps: HR_APPS },
  { path: "/procurement/dashboard", permissions: ["procurement.view"], apps: ["procurement-pro"] },
  { path: "/manufacturing", permissions: ["manufacturing.view"], apps: ["manufacturing", "manufacturing-app", "cat-app-manufacturing"] },
  { path: "/admin/education/dashboard", permissions: ["education.view"], apps: ["education-app"] },
  { path: "/inventory", permissions: ["inventory.manage"], apps: ["inventory-pro"] },
  { path: "/unified-inbox", permissions: INBOX_PERMISSIONS, apps: ["unified-inbox"] },
  { path: "/whatsapp", permissions: INBOX_PERMISSIONS, apps: ["whatsapp-business", "whatsapp-cloud-api"] },
  { path: "/facebook-inbox", permissions: INBOX_PERMISSIONS, apps: ["facebook-pages-connect"] },
  { path: "/instagram-inbox", permissions: INBOX_PERMISSIONS, apps: ["instagram-business"] },
  { path: "/orders", permissions: ["orders.view"], apps: STORE_APPS },
  { path: "/products", permissions: ["products.view"], apps: STORE_APPS },
];

const MANAGEMENT_ROLES = ["OWNER", "COMPANY_ADMIN", "MANAGER", "TEAM_LEADER"];
const SELF_SERVICE_ROLES = ["AGENT", "EMPLOYEE"];

export const resolveRoleLanding = (user: RoleLandingUser): string => {
  const role = normalizeRole(user.role);
  if (MANAGEMENT_ROLES.includes(role)) return "/company-dashboard";

  const activeApps = readActiveAppSlugs(user);
  if (SELF_SERVICE_ROLES.includes(role)) {
    const hasSelfService =
      user.hasEmployeeProfile === true && activeApps.some((slug) => HR_APPS.includes(slug));
    return hasSelfService ? "/my-dashboard" : "/apps";
  }

  const permissions = user.permissions ?? [];
  if (permissions.includes("dashboard.view.all")) return "/company-dashboard";

  const visibleApps = filterAssignedApps(user, activeApps, (slug) => slug);
  const work = WORK_LANDINGS.find(
    (landing) =>
      landing.permissions.some((key) => permissions.includes(key)) &&
      landing.apps.some((slug) => visibleApps.includes(slug)),
  );
  return work?.path ?? "/apps";
};
