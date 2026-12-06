type DeveloperRedirectInput = {
  isAuthenticated: boolean;
  isLoading: boolean;
  isPublicRoute: boolean;
  pathname: string;
  role?: string | null;
};

const DEVELOPER_ALLOWED_PRIVATE_PREFIXES = [
  "/developer",
  "/theme-developer",
  "/themes",
  "/profile",
];

export const isDeveloperRole = (role?: string | null): boolean =>
  role === "THEME_DEVELOPER";

export const isDeveloperPortalPath = (pathname: string): boolean => {
  const clean = (pathname || "/").split("?")[0]?.split("#")[0] || "/";
  return DEVELOPER_ALLOWED_PRIVATE_PREFIXES.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`),
  );
};

export const shouldRedirectDeveloperToPortal = ({
  isAuthenticated,
  isLoading,
  isPublicRoute,
  pathname,
  role,
}: DeveloperRedirectInput): boolean =>
  !isLoading &&
  isAuthenticated &&
  isDeveloperRole(role) &&
  !isPublicRoute &&
  !isDeveloperPortalPath(pathname);
