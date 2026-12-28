import { isPortalOrRegistrationPath } from "../config/portals";

const RESERVED_PLATFORM_SUBDOMAINS = new Set([
  "www",
  "app",
  "admin",
  "api",
  "dashboard",
  "dev",
  "developer",
  "developers",
  "partner",
  "partners",
  "staging",
  "mail",
]);

const DEVELOPER_PORTAL_SUBDOMAINS = new Set([
  "developer",
  "developers",
  "partner",
  "partners",
]);

export const isDeveloperPortalHost = (hostnameInput: string): boolean => {
  const hostname = normalizeHostname(hostnameInput);
  if (!hostname || IPV4_HOSTNAME_PATTERN.test(hostname) || isCustomDomain(hostname)) {
    return false;
  }

  const parts = hostname.split(".");
  const firstSegment = parts[0] ?? "";
  if (hostname.endsWith(".localhost") || hostname.endsWith(".lvh.me")) {
    return parts.length >= 2 && DEVELOPER_PORTAL_SUBDOMAINS.has(firstSegment);
  }

  return parts.length >= 3 && DEVELOPER_PORTAL_SUBDOMAINS.has(firstSegment);
};

const PLATFORM_BASE_DOMAINS = [
  "maxp.online",
  "mokhtarelhenawy.online",
  "localhost",
  "127.0.0.1",
  "lvh.me",
];

const normalizeHostname = (hostname: string): string =>
  String(hostname || "").trim().toLowerCase();

const normalizePathname = (pathname: string): string => {
  const normalized = String(pathname || "").trim();
  if (!normalized) {
    return "/";
  }

  return normalized.startsWith("/") ? normalized : `/${normalized}`;
};

const ADMIN_PRODUCT_PATH_PATTERN =
  /\/products\/(?:new|trash|reviews|import-|settings\/upsell)/;
const ADMIN_PRODUCT_EDIT_PATTERN = /\/products\/[^/]+\/edit$/;
const IPV4_HOSTNAME_PATTERN = /^\d+(?:\.\d+){3}$/;

export const isCustomDomain = (hostnameInput: string): boolean => {
  const hostname = normalizeHostname(hostnameInput);
  if (!hostname || IPV4_HOSTNAME_PATTERN.test(hostname)) {
    return false;
  }

  const isPlatform = PLATFORM_BASE_DOMAINS.some(
    (base) => hostname === base || hostname.endsWith(`.${base}`),
  );

  return !isPlatform;
};

const isStorefrontHost = (hostname: string): boolean => {
  if (!hostname || IPV4_HOSTNAME_PATTERN.test(hostname)) {
    return false;
  }

  if (hostname.endsWith(".localhost")) {
    return true;
  }

  // Any verified custom domain (e.g. hawazin.shop, www.hawazin.shop) is dedicated
  // entirely to the merchant's customer-facing storefront.
  if (isCustomDomain(hostname)) {
    return true;
  }

  if (PLATFORM_BASE_DOMAINS.includes(hostname)) {
    return false;
  }

  const parts = hostname.split(".");
  const firstSegment = parts[0] ?? "";
  return parts.length >= 3 && !RESERVED_PLATFORM_SUBDOMAINS.has(firstSegment);
};

export const isPlatformOnlyPath = (pathnameInput: string): boolean => {
  const pathname = normalizePathname(pathnameInput);

  // Portals, customer registration, affiliate registration, and agency proposals
  // MUST execute inside the platform shell even when hosted on tenant subdomains
  // (*.maxp.online) or custom domains.
  if (
    pathname === "/account" ||
    pathname.startsWith("/account/") ||
    pathname.startsWith("/auth/customer-register") ||
    isPortalOrRegistrationPath(pathname)
  ) {
    return true;
  }

  // Dedicated platform checkout route in App.tsx — must stay on the platform
  // shell even on tenant subdomains or with storefront preview params.
  if (
    pathname === "/checkout/messaging" ||
    pathname.startsWith("/checkout/messaging/")
  ) {
    return true;
  }

  return false;
};

export const shouldBootstrapStorefront = (
  hostnameInput: string,
  pathnameInput: string,
  searchInput: string = "",
): boolean => {
  const hostname = normalizeHostname(hostnameInput);
  const pathname = normalizePathname(pathnameInput);
  const isLocalhost = hostname === "localhost" || hostname === "127.0.0.1";
  const hasStorefrontPreviewParam =
    searchInput.includes("previewTheme=") ||
    searchInput.includes("storefrontSubdomain=");

  if (isPlatformOnlyPath(pathname)) {
    return false;
  }

  // Exclude admin product paths — these are NOT storefront routes
  if (
    ADMIN_PRODUCT_PATH_PATTERN.test(pathname) ||
    ADMIN_PRODUCT_EDIT_PATTERN.test(pathname)
  ) {
    return false;
  }

  // Storefront detection on pure localhost is driven solely by subdomain
  // (tenant.localhost) or explicit preview query params (?previewTheme=...).
  // Admin routes such as /products/…, /settings/store/… or /cart MUST NOT
  // bootstrap the storefront rendering engine on localhost without preview query.
  if (isLocalhost && !hasStorefrontPreviewParam) {
    return false;
  }

  if (hasStorefrontPreviewParam) {
    return true;
  }

  return isStorefrontHost(hostname);
};
