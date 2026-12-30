// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { companyAccess } from "../companyAccess";

describe("companyAccess", () => {
  it("gives the owner and the admin everything", () => {
    for (const role of ["SUPER_ADMIN", "OWNER", "COMPANY_ADMIN"]) {
      expect(companyAccess({ role })).toEqual({ canControlApps: true, canDesignStore: true, canManageTracking: true, canViewProductCost: true });
    }
  });

  it("keeps apps, theme and cost from ordinary staff", () => {
    expect(companyAccess({ role: "AGENT", permissions: ["products.view", "products.edit", "settings.view"] }))
      .toEqual({ canControlApps: false, canDesignStore: false, canManageTracking: false, canViewProductCost: false });
  });

  it("follows the permissions of a custom role", () => {
    expect(companyAccess({ role: "x", permissions: ["settings.manage"] })).toMatchObject({ canControlApps: true, canDesignStore: true });
    expect(companyAccess({ role: "x", permissions: ["storefront.theme"] })).toMatchObject({ canControlApps: false, canDesignStore: true });
    for (const key of ["products.cost.view", "procurement.view", "inventory.manage"]) {
      expect(companyAccess({ role: "x", permissions: [key] }).canViewProductCost).toBe(true);
    }
  });

  it("leaves pixels to managers and the marketing team", () => {
    expect(companyAccess({ role: "MANAGER" }).canManageTracking).toBe(true);
    expect(companyAccess({ role: "x", permissions: ["marketing.campaigns"] })).toMatchObject({ canManageTracking: true, canControlApps: false });
    expect(companyAccess({ role: "x", permissions: ["facebook.ads"] }).canManageTracking).toBe(true);
  });

  it("shows the cost but not the app controls to a manager, and lets visitors reach the buttons", () => {
    expect(companyAccess({ role: "MANAGER" })).toMatchObject({ canControlApps: false, canViewProductCost: true });
    expect(companyAccess(null).canControlApps).toBe(true);
  });
});
