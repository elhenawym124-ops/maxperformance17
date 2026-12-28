import { filterAssignedApps, resolveRoleLanding } from "../roleLanding";
import { canOpenCompanyDashboard } from "../routeAccess";
import { resolvePostAuthDestination } from "../postAuthRouting";

const APPS = ["store-basic", "hr-pro", "accounting", "unified-inbox", "procurement-pro", "inventory-pro", "manufacturing"];
const staff = (role: string, permissions: string[] = [], extra: Record<string, unknown> = {}) => ({
  id: "u1",
  role,
  permissions,
  settings: null,
  company: { id: "c1", activeApps: APPS },
  ...extra,
});

describe("resolveRoleLanding", () => {
  it.each(["OWNER", "COMPANY_ADMIN", "MANAGER", "TEAM_LEADER"])("%s starts on the company dashboard", (role) => {
    expect(resolveRoleLanding(staff(role))).toBe("/company-dashboard");
  });

  it("starts an employee on their own page only when they have an employee record and HR is active", () => {
    expect(resolveRoleLanding(staff("AGENT", ["orders.view"], { hasEmployeeProfile: true }))).toBe("/my-dashboard");
    expect(resolveRoleLanding(staff("AGENT", ["orders.view"]))).toBe("/apps");
    expect(
      resolveRoleLanding(staff("AGENT", [], { hasEmployeeProfile: true, company: { activeApps: ["store-basic"] } })),
    ).toBe("/apps");
  });

  // The permission sets are the presets offered on the roles page.
  it.each([
    ["محاسب_مالي", ["dashboard.view", "accounting.view", "accounting.reports.view", "reports.view"], "/accounting"],
    ["مشتريات", ["dashboard.view", "procurement.view", "inventory.view", "products.view"], "/procurement/dashboard"],
    ["مخازن", ["dashboard.view", "inventory.view", "inventory.manage", "products.view", "orders.view"], "/inventory"],
    ["خدمة_عملاء", ["dashboard.view", "orders.view", "inbox.view", "inbox.send", "whatsapp.reply"], "/unified-inbox"],
    ["موارد_بشرية", ["dashboard.view", "hr.employees", "hr.attendance", "hr.payroll"], "/hr/dashboard"],
    ["تصنيع", ["dashboard.view", "manufacturing.view"], "/manufacturing"],
    ["مدير_عام", ["dashboard.view", "dashboard.view.all", "accounting.view"], "/company-dashboard"],
    ["بدون", [], "/apps"],
  ])("custom role %s starts on %s work", (role, permissions, expected) => {
    expect(resolveRoleLanding(staff(role as string, permissions as string[]))).toBe(expected);
  });

  it("skips a page whose app is inactive or not assigned to the employee", () => {
    const permissions = ["accounting.view", "orders.view"];
    expect(resolveRoleLanding(staff("X", permissions, { company: { activeApps: ["store-basic"] } }))).toBe("/orders");
    expect(resolveRoleLanding(staff("X", permissions, { settings: { assignedApps: ["store-basic"] } }))).toBe("/orders");
  });
});

describe("company dashboard access", () => {
  it("lets a custom role in with dashboard.view, and never lands one there without it", () => {
    expect(canOpenCompanyDashboard(staff("محاسب", ["dashboard.view"]))).toBe(true);
    expect(canOpenCompanyDashboard(staff("محاسب"))).toBe(false);
    expect(canOpenCompanyDashboard(staff("AGENT"))).toBe(true);
    expect(canOpenCompanyDashboard({ role: "MERCHANT", permissions: ["dashboard.view"] })).toBe(false);
    expect(
      resolvePostAuthDestination(staff("محاسب", [], { settings: { defaultPage: "/company-dashboard" } })),
    ).toBe("/apps");
  });
});

describe("filterAssignedApps", () => {
  const slug = (app: string) => app;
  it("keeps assigned apps for staff and everything for the owner or an empty assignment", () => {
    const settings = JSON.stringify({ assignedApps: ["HR-Pro"] });
    expect(filterAssignedApps(staff("AGENT", [], { settings }), APPS, slug)).toEqual(["hr-pro"]);
    expect(filterAssignedApps(staff("OWNER", [], { settings }), APPS, slug)).toEqual(APPS);
    expect(filterAssignedApps(staff("AGENT", [], { settings: { assignedApps: [] } }), APPS, slug)).toEqual(APPS);
  });
});
