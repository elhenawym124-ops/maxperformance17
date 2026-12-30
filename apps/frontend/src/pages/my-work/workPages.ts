/** The pages that show the work of several companies together, in the order the app lists them. */
const PAGES = [
  { to: "/unified-inbox", apps: ["unified-inbox", "whatsapp-business"] },
  { to: "/facebook-inbox", apps: ["facebook-pages-connect", "facebook-ads-pro", "crm-lite", "crm-basic"] },
  { to: "/instagram-inbox", apps: ["instagram-business"] },
  { to: "/whatsapp", apps: ["whatsapp-business", "whatsapp-cloud-api"] },
  { to: "/unified-comments", apps: ["facebook-pages-connect", "facebook-ads-pro", "crm-lite", "crm-basic"] },
  { to: "/orders", apps: [] },
  { to: "/tasks", apps: ["business-tools", "tasks", "tasks-management", "projects"] },
  { to: "/admin/agent-approvals", apps: [] },
] as const;

export type WorkPagePath = (typeof PAGES)[number]["to"];

/** A page is open when one of the companies has its app, whichever company is open. */
export const workPages = (companies: Array<{ activeApps?: string[] }> = []): Array<{ to: WorkPagePath; open: boolean }> => {
  const active = new Set(companies.flatMap(({ activeApps }) => activeApps ?? []).map((slug) => String(slug).trim().toLowerCase()));
  return PAGES.map(({ to, apps }) => ({ to, open: !apps.length || apps.some((slug) => active.has(slug)) }));
};
