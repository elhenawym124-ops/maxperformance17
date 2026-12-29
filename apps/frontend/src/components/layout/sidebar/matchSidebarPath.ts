import { findAiSection } from "../../../config/superAdminAiSections";

const normalizeSidebarPath = (value: string) => {
  const [rawPathname = "/", rawSearch = ""] = value.split("?");
  const pathname = rawPathname.replace(/\/+$/, "") || "/";
  const search = rawSearch ? `?${rawSearch}` : "";

  return { pathname, search };
};

const AGENCY_ROOT = "/agency";

/**
 * الوكالة كلها بتعيش على /agency مع ?tab=، ما عدا صفحة العميل اللي ليها مسار
 * مستقل. التوحيد هنا بيخلّي عنصر «العملاء» هو النشط في صفحة العميل، ولوحة
 * التحكم ما تنوّرش على كل مسار تحتها.
 */
const normalizeAgencyRoute = (route: { pathname: string; search: string }) => {
  if (
    route.pathname === `${AGENCY_ROOT}/clients` ||
    route.pathname.startsWith(`${AGENCY_ROOT}/clients/`)
  ) {
    return { pathname: AGENCY_ROOT, search: "?tab=clients" };
  }
  if (!route.search) {
    const legacyTab = /^\/agency\/([^/]+)$/.exec(route.pathname);
    if (legacyTab?.[1]) {
      return { pathname: AGENCY_ROOT, search: `?tab=${legacyTab[1]}` };
    }
  }
  return route;
};

const pathSegments = (value: string) =>
  normalizeSidebarPath(value).pathname.split("/").filter(Boolean);

/**
 * Last-resort match for a page that has no menu entry of its own (hidden or
 * unlisted, e.g. /admin/education/exams): the section whose items share the
 * longest path prefix with it, counting at least two segments so a bare
 * /admin never decides. Returns "" when nothing is close enough.
 */
export const findClosestSidebarSectionId = (
  sections: Array<{ id: string; visibleItems: Array<{ to: string }> }>,
  currentPath: string,
): string => {
  const current = pathSegments(currentPath);
  let bestId = "";
  let bestDepth = 1;
  for (const section of sections) {
    for (const item of section.visibleItems) {
      const target = pathSegments(item.to);
      let depth = 0;
      while (depth < current.length && depth < target.length && current[depth] === target[depth]) {
        depth += 1;
      }
      if (depth > bestDepth) {
        bestDepth = depth;
        bestId = section.id;
      }
    }
  }
  return bestId;
};

export const isSidebarPathActive = (
  currentPath: string,
  targetPath: string,
): boolean => {
  const current = normalizeAgencyRoute(normalizeSidebarPath(currentPath));
  const target = normalizeSidebarPath(targetPath);

  // Every page of a platform AI section lights up the section's one menu entry.
  if (findAiSection(current.pathname, current.search)?.section.tabs[0].path === targetPath) {
    return true;
  }

  const taskStandalonePages = [
    "/tasks/projects",
    "/tasks/categories",
    "/tasks/integrations",
  ];

  if (
    target.pathname === "/tasks" &&
    current.pathname.startsWith("/tasks/") &&
    current.pathname !== "/tasks"
  ) {
    return !taskStandalonePages.some(
      (path) =>
        current.pathname === path || current.pathname.startsWith(`${path}/`),
    );
  }

  const baseDashboardPaths = [
    "/",
    "/settings",
    "/settings/store",
    "/hr",
    "/admin/booking",
    "/admin/education",
    "/manufacturing",
    "/accounting",
    "/my-work"
  ];

  if (target.pathname === "/settings" && current.pathname.startsWith("/settings/store")) {
    return false;
  }

  const isBaseDashboard = baseDashboardPaths.includes(target.pathname);

  // لوحة تحكم الوكالة: بتتفعّل على الجذر أو على تاب overview بس — مش على كل
  // /agency/* (كانت بتنوّر مع «العملاء» في نفس الوقت).
  if (target.pathname === AGENCY_ROOT && !target.search) {
    return (
      current.pathname === AGENCY_ROOT &&
      (current.search === "" || current.search === "?tab=overview")
    );
  }

  // رابط بيفتح تاب معيّن (?tab=) مايتفعّلش بالبادئة، وإلا أي مسار أعمق
  // تحت /agency كان بينوّر كل تابات الوكالة مرة واحدة.
  if (
    !isBaseDashboard &&
    !target.search &&
    current.pathname.startsWith(target.pathname + "/")
  ) {
    return true;
  }

  if (current.pathname !== target.pathname) {
    return false;
  }

  if (!target.search) {
    return true;
  }

  return current.search === target.search;
};
