import { describe, test, expect } from "vitest";
import {
  shouldBootstrapStorefront,
  isDeveloperPortalHost,
  isPlatformOnlyPath,
} from "../requestTarget";

describe("shouldBootstrapStorefront", () => {
  test("keeps storefront routing for subdomain shop pages", () => {
    expect(
      shouldBootstrapStorefront("demo-store.lvh.me", "/store/product/123"),
    ).toBe(true);
    expect(shouldBootstrapStorefront("demo-store.lvh.me", "/product/123")).toBe(
      true,
    );
    expect(shouldBootstrapStorefront("swan.maxp.online", "/")).toBe(true);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/products/123")).toBe(
      true,
    );
  });

  test("sends public affiliate and merchant registration routes to the admin/public shell even on subdomains", () => {
    expect(
      shouldBootstrapStorefront("demo-store.lvh.me", "/register/merchant"),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront("demo-store.lvh.me", "/affiliate-register"),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "demo-store.mokhtarelhenawy.online",
        "/affiliate-register",
      ),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "swan.maxp.online",
        "/dental-portal/login",
      ),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "swan.maxp.online",
        "/dental-portal",
      ),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "h2m.maxp.online",
        "/proposal/codetreps-growth-os",
      ),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "h2m.maxp.online",
        "/agency/proposal/codetreps-growth-os",
      ),
    ).toBe(false);
    expect(
      shouldBootstrapStorefront(
        "h2m.maxp.online",
        "/agency/client-portal/sample-token",
      ),
    ).toBe(false);
  });

  test("isolates all portal routes away from storefront bootstrap on tenant subdomains", () => {
    const portalRoutes = [
      "/parent/login",
      "/parent/dashboard",
      "/teacher/schedule",
      "/doctor/dashboard",
      "/patient/appointments",
      "/courier-portal",
      "/wholesale-portal",
      "/client-portal",
      "/account/orders",
      "/portal/production/abc-token",
      "/academy/portal",
      "/auth/customer-register",
    ];

    for (const route of portalRoutes) {
      expect(shouldBootstrapStorefront("swan.maxp.online", route)).toBe(false);
    }

    expect(shouldBootstrapStorefront("swan.maxp.online", "/i")).toBe(false);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/i/swan")).toBe(false);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/portal-connect")).toBe(false);
  });

  test("does not treat localhost admin pages as storefront requests", () => {
    expect(
      shouldBootstrapStorefront("127.0.0.1", "/register/merchant"),
    ).toBe(false);
    expect(shouldBootstrapStorefront("localhost", "/dashboard")).toBe(false);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/products/new")).toBe(
      false,
    );
  });

  test("correctly recognizes custom domains as tenant storefronts", () => {
    expect(shouldBootstrapStorefront("hawazin.shop", "/")).toBe(true);
    expect(shouldBootstrapStorefront("www.hawazin.shop", "/")).toBe(true);
    expect(shouldBootstrapStorefront("hawazin.shop", "/shop")).toBe(true);
    expect(shouldBootstrapStorefront("hawazin.shop", "/product/p123")).toBe(true);
    expect(shouldBootstrapStorefront("maxp.online", "/")).toBe(false);
    expect(shouldBootstrapStorefront("app.maxp.online", "/")).toBe(false);
    expect(shouldBootstrapStorefront("admin.maxp.online", "/")).toBe(false);
  });

  test("never bootstraps storefront for storefront prefixes on platform apex or reserved subdomains", () => {
    const apexPaths = [
      "/",
      "/dashboard",
      "/products",
      "/store-settings",
      "/checkout",
      "/checkout/messaging",
      "/checkout/messaging/",
      "/shop",
      "/shop/page/x",
      "/store",
      "/store/foo",
      "/collections/x",
      "/cart",
    ];

    for (const path of apexPaths) {
      expect(shouldBootstrapStorefront("maxp.online", path)).toBe(false);
      expect(shouldBootstrapStorefront("app.maxp.online", path)).toBe(false);
      expect(shouldBootstrapStorefront("www.maxp.online", path)).toBe(false);
    }
  });

  test("keeps storefront routing on tenants and custom domains while keeping /checkout/messaging on platform shell", () => {
    expect(shouldBootstrapStorefront("swan.maxp.online", "/")).toBe(true);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/shop")).toBe(true);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/checkout")).toBe(true);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/products/123")).toBe(true);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/checkout/messaging")).toBe(false);

    expect(shouldBootstrapStorefront("hawazin.shop", "/checkout")).toBe(true);
    expect(shouldBootstrapStorefront("hawazin.shop", "/shop")).toBe(true);
    expect(shouldBootstrapStorefront("hawazin.shop", "/checkout/messaging")).toBe(false);

    expect(shouldBootstrapStorefront("swan.localhost", "/shop")).toBe(true);
    expect(
      shouldBootstrapStorefront("maxp.online", "/shop", "?previewTheme=1"),
    ).toBe(true);
    expect(
      shouldBootstrapStorefront("localhost", "/shop", "?storefrontSubdomain=swan"),
    ).toBe(true);
    expect(
      shouldBootstrapStorefront("maxp.online", "/checkout/messaging", "?previewTheme=1"),
    ).toBe(false);
  });

  test("isolates standalone developer portal paths and dedicated developer subdomains", () => {
    expect(shouldBootstrapStorefront("swan.maxp.online", "/developer")).toBe(false);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/developer/login")).toBe(false);
    expect(shouldBootstrapStorefront("swan.maxp.online", "/theme-developer")).toBe(false);
    expect(shouldBootstrapStorefront("developers.maxp.online", "/")).toBe(false);
    expect(shouldBootstrapStorefront("partners.maxp.online", "/")).toBe(false);

    expect(isDeveloperPortalHost("developers.maxp.online")).toBe(true);
    expect(isDeveloperPortalHost("partners.maxp.online")).toBe(true);
    expect(isDeveloperPortalHost("developer.localhost")).toBe(true);
    expect(isDeveloperPortalHost("swan.maxp.online")).toBe(false);
    expect(isDeveloperPortalHost("maxp.online")).toBe(false);
  });
});

describe("isPlatformOnlyPath", () => {
  test.each([
    "/account",
    "/account/profile",
    "/auth/customer-register",
    "/checkout/messaging",
  ])("returns true for platform path %s", (pathname) => {
    expect(isPlatformOnlyPath(pathname)).toBe(true);
  });

  test.each([
    "/",
    "/shop",
    "/product/x",
    "/checkout",
    "/accounting-guide",
  ])("returns false for storefront path %s", (pathname) => {
    expect(isPlatformOnlyPath(pathname)).toBe(false);
  });
});
