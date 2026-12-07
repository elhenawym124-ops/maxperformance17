/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, beforeEach } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import routeSeoData from "../public-routes.json";
import {
  applyDynamicPublicSeo,
  applyPublicRouteSeo,
  buildCanonicalUrl,
  getPrivateAppTitle,
  isPrivateAppRoute,
  PRIVATE_APP_PREFIXES,
  ROUTE_SEO,
} from "../publicRouteSeo";

describe("publicRouteSeo & Dashboard Hardening", () => {
  beforeEach(() => {
    // Reset document head and title before each test
    document.title = "Default Title";
    document.head.innerHTML = `
      <link rel="canonical" href="https://maxp.online/" />
      <meta name="robots" content="index, follow" />
    `;
    // Mock apex host
    Object.defineProperty(window, "location", {
      value: { hostname: "maxp.online" },
      writable: true,
    });
  });

  describe("isPrivateAppRoute", () => {
    it("identifies private merchant and admin routes correctly", () => {
      expect(isPrivateAppRoute("/dashboard")).toBe(true);
      expect(isPrivateAppRoute("/dashboard/overview")).toBe(true);
      expect(isPrivateAppRoute("/orders")).toBe(true);
      expect(isPrivateAppRoute("/orders/12345")).toBe(true);
      expect(isPrivateAppRoute("/products")).toBe(true);
      expect(isPrivateAppRoute("/super-admin")).toBe(true);
      expect(isPrivateAppRoute("/super-admin/users")).toBe(true);
      expect(isPrivateAppRoute("/admin")).toBe(true);
      expect(isPrivateAppRoute("/pos")).toBe(true);
      expect(isPrivateAppRoute("/procurement")).toBe(true);
      expect(isPrivateAppRoute("/wholesale")).toBe(true);
      expect(isPrivateAppRoute("/ai-agents")).toBe(true);
      expect(isPrivateAppRoute("/agency")).toBe(true);
      expect(isPrivateAppRoute("/developer/themes")).toBe(true);
      expect(isPrivateAppRoute("/developer/submit")).toBe(true);
      expect(isPrivateAppRoute("/developer/payouts")).toBe(true);
      expect(isPrivateAppRoute("/developer/settings")).toBe(true);
      expect(isPrivateAppRoute("/partner-dashboard")).toBe(true);
      expect(isPrivateAppRoute("/moderator-dashboard")).toBe(true);
      expect(isPrivateAppRoute("/my-dashboard")).toBe(true);
      expect(isPrivateAppRoute("/wallet")).toBe(true);
      expect(isPrivateAppRoute("/settings")).toBe(true);
    });

    it("does not classify public marketing routes as private", () => {
      expect(isPrivateAppRoute("/")).toBe(false);
      expect(isPrivateAppRoute("/for-merchants")).toBe(false);
      expect(isPrivateAppRoute("/lp/ai-inbox")).toBe(false);
      expect(isPrivateAppRoute("/register/merchant")).toBe(false);
      expect(isPrivateAppRoute("/faq")).toBe(false);
      expect(isPrivateAppRoute("/privacy")).toBe(false);
      expect(isPrivateAppRoute("/terms")).toBe(false);
      expect(isPrivateAppRoute("/portal")).toBe(false);
      expect(isPrivateAppRoute("/portal/course/cmuzmwaxs07r2juml2v04xon5")).toBe(false);
      expect(isPrivateAppRoute("/developer")).toBe(false);
      expect(isPrivateAppRoute("/developer/docs")).toBe(false);
    });
  });

  describe("getPrivateAppTitle", () => {
    it("returns intuitive tab titles for each private area", () => {
      expect(getPrivateAppTitle("/dashboard")).toBe("لوحة التحكم | MaxP");
      expect(getPrivateAppTitle("/orders")).toBe("إدارة الطلبات | MaxP");
      expect(getPrivateAppTitle("/orders/details/42")).toBe("إدارة الطلبات | MaxP");
      expect(getPrivateAppTitle("/products")).toBe("إدارة المنتجات | MaxP");
      expect(getPrivateAppTitle("/super-admin")).toBe("لوحة تحكم السوبر أدمن | MaxP");
      expect(getPrivateAppTitle("/admin")).toBe("لوحة الإدارة | MaxP");
      expect(getPrivateAppTitle("/pos")).toBe("نظام نقاط البيع (POS) | MaxP");
      expect(getPrivateAppTitle("/settings")).toBe("إعدادات المتجر | MaxP");
    });
  });

  describe("applyPublicRouteSeo on Private Routes", () => {
    it("enforces noindex, nofollow, updates title, and removes canonical link on /dashboard", () => {
      applyPublicRouteSeo("/dashboard");

      expect(document.title).toBe("لوحة التحكم | MaxP");

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute("content")).toBe("noindex, nofollow");

      const canonicalLink = document.head.querySelector('link[rel="canonical"]');
      expect(canonicalLink).toBeNull();
    });

    it("enforces noindex, nofollow, updates title, and removes canonical link on /super-admin", () => {
      applyPublicRouteSeo("/super-admin");

      expect(document.title).toBe("لوحة تحكم السوبر أدمن | MaxP");

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute("content")).toBe("noindex, nofollow");

      const canonicalLink = document.head.querySelector('link[rel="canonical"]');
      expect(canonicalLink).toBeNull();
    });

    it("enforces noindex, nofollow on deep private routes like /orders/123", () => {
      applyPublicRouteSeo("/orders/123");

      expect(document.title).toBe("إدارة الطلبات | MaxP");

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute("content")).toBe("noindex, nofollow");

      const canonicalLink = document.head.querySelector('link[rel="canonical"]');
      expect(canonicalLink).toBeNull();
    });

    it("handles trailing slashes, query params, and hash fragments correctly", () => {
      applyPublicRouteSeo("/super-admin/?tab=users#active");

      expect(document.title).toBe("لوحة تحكم السوبر أدمن | MaxP");

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute("content")).toBe("noindex, nofollow");

      const canonicalLink = document.head.querySelector('link[rel="canonical"]');
      expect(canonicalLink).toBeNull();
    });
  });

  describe("applyPublicRouteSeo on Public Routes", () => {
    it("restores canonical and sets index, follow when navigating from private to public", () => {
      // First visit private route
      applyPublicRouteSeo("/dashboard");
      expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");

      // Navigate to public marketing route
      applyPublicRouteSeo("/for-merchants");
      expect(document.title).toContain("Max P للتجارة الإلكترونية");

      const robotsMeta = document.head.querySelector('meta[name="robots"]');
      expect(robotsMeta?.getAttribute("content")).toBe("index, follow");

      const canonicalLink = document.head.querySelector('link[rel="canonical"]');
      expect(canonicalLink?.getAttribute("href")).toBe("https://maxp.online/for-merchants");

      // Navigate to another private route
      applyPublicRouteSeo("/products");
      expect(document.title).toBe("إدارة المنتجات | MaxP");
      expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
    });
  });

  describe("Host Isolation", () => {
    it("is a no-op on non-apex tenant hostnames (e.g. swan.maxp.online)", () => {
      Object.defineProperty(window, "location", {
        value: { hostname: "swan.maxp.online" },
        writable: true,
      });

      const originalTitle = document.title;
      applyPublicRouteSeo("/dashboard");

      // Should not touch title or head
      expect(document.title).toBe(originalTitle);
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("index, follow");

      applyDynamicPublicSeo({
        title: "النظام الطبي | متجر تطبيقات MaxP",
        canonicalPath: "/marketplace/medical-system",
      });
      expect(document.title).toBe(originalTitle);
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://maxp.online/");
    });
  });

  describe("Marketplace Detail Dynamic SEO", () => {
    it("canonicalizes /marketplace/apps/:slug alias to /marketplace/:slug", () => {
      expect(buildCanonicalUrl("/marketplace/apps/medical-system")).toBe(
        "https://maxp.online/marketplace/medical-system",
      );
      expect(buildCanonicalUrl("/marketplace/medical-system")).toBe(
        "https://maxp.online/marketplace/medical-system",
      );
    });

    it("applies self-canonical, title, description, and OG tags for dynamic marketplace items", () => {
      applyDynamicPublicSeo({
        title: "النظام الطبي | متجر تطبيقات MaxP",
        description: "نظام متكامل لإدارة المنشآت الطبية والعيادات.",
        canonicalPath: "/marketplace/medical-system",
        ogType: "product",
      });

      expect(document.title).toBe("النظام الطبي | متجر تطبيقات MaxP");
      expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
        "https://maxp.online/marketplace/medical-system",
      );
      expect(document.head.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
        "نظام متكامل لإدارة المنشآت الطبية والعيادات.",
      );
      expect(document.head.querySelector('meta[property="og:url"]')?.getAttribute("content")).toBe(
        "https://maxp.online/marketplace/medical-system",
      );
      expect(document.head.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe(
        "النظام الطبي | متجر تطبيقات MaxP",
      );
      expect(document.head.querySelector('meta[property="og:type"]')?.getAttribute("content")).toBe("product");
    });

    it("marks missing dynamic items as noindex, nofollow and removes canonical", () => {
      applyDynamicPublicSeo({
        title: "التطبيق غير موجود | MaxP",
        noindex: true,
      });

      expect(document.title).toBe("التطبيق غير موجود | MaxP");
      expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
      expect(document.head.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
    });
  });

  describe("Removed /pricing and /plans public SEO routes (PRICING-PUBLIC-URL-1)", () => {
    it("excludes /pricing and /plans from public-routes.json and ROUTE_SEO", () => {
      const paths = (routeSeoData.routes || []).map((r: { path: string }) => r.path);
      expect(paths).not.toContain("/pricing");
      expect(paths).not.toContain("/plans");
      expect(ROUTE_SEO["/pricing"]).toBeUndefined();
      expect(ROUTE_SEO["/plans"]).toBeUndefined();
    });

    it("excludes /pricing and /plans from generated sitemap.xml and .seo.html shells", () => {
      const frontendRoot = path.resolve(__dirname, "../../..");
      const indexTemplatePath = path.join(frontendRoot, "index.html");
      const scriptPath = path.join(frontendRoot, "scripts/prerender-public-routes.mjs");
      const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-pricing-seo-"));

      try {
        fs.writeFileSync(
          path.join(tmpDist, "index.html"),
          fs.readFileSync(indexTemplatePath, "utf8"),
          "utf8",
        );

        execFileSync(process.execPath, [scriptPath, tmpDist], {
          cwd: frontendRoot,
          encoding: "utf8",
        });

        const sitemap = fs.readFileSync(path.join(tmpDist, "sitemap.xml"), "utf8");
        expect(sitemap).not.toContain("https://maxp.online/pricing");
        expect(sitemap).not.toContain("https://maxp.online/plans");
        expect(fs.existsSync(path.join(tmpDist, "pricing.seo.html"))).toBe(false);
        expect(fs.existsSync(path.join(tmpDist, "plans.seo.html"))).toBe(false);
      } finally {
        fs.rmSync(tmpDist, { recursive: true, force: true });
      }
    }, 30_000);
  });

  describe("Canonicalized /lp/mg alias to /lp/mg-agency (DUP-LP-MG-1)", () => {
    it("marks /lp/mg with canonicalPath=/lp/mg-agency and sitemap.include=false while keeping /lp/mg-agency canonical", () => {
      const routes = (routeSeoData.routes || []) as Array<{
        path: string;
        canonicalPath?: string;
        sitemap?: { include?: boolean };
      }>;
      const mg = routes.find((r) => r.path === "/lp/mg");
      const mgAgency = routes.find((r) => r.path === "/lp/mg-agency");

      expect(mg).toBeDefined();
      expect(mg?.canonicalPath).toBe("/lp/mg-agency");
      expect(mg?.sitemap?.include).toBe(false);

      expect(mgAgency).toBeDefined();
      expect(mgAgency?.canonicalPath).toBeUndefined();
      expect(mgAgency?.sitemap?.include).not.toBe(false);
    });

    it("excludes /lp/mg from generated sitemap.xml and points lp/mg.seo.html canonical to /lp/mg-agency", () => {
      const frontendRoot = path.resolve(__dirname, "../../..");
      const indexTemplatePath = path.join(frontendRoot, "index.html");
      const scriptPath = path.join(frontendRoot, "scripts/prerender-public-routes.mjs");
      const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-dup-lp-mg-seo-"));

      try {
        fs.writeFileSync(
          path.join(tmpDist, "index.html"),
          fs.readFileSync(indexTemplatePath, "utf8"),
          "utf8",
        );

        execFileSync(process.execPath, [scriptPath, tmpDist], {
          cwd: frontendRoot,
          encoding: "utf8",
        });

        const sitemap = fs.readFileSync(path.join(tmpDist, "sitemap.xml"), "utf8");
        expect(sitemap).not.toContain("<loc>https://maxp.online/lp/mg</loc>");
        const agencyMatches = sitemap.match(/<loc>https:\/\/maxp\.online\/lp\/mg-agency<\/loc>/g) || [];
        expect(agencyMatches).toHaveLength(1);

        const mgHtml = fs.readFileSync(path.join(tmpDist, "lp", "mg.seo.html"), "utf8");
        expect(mgHtml).toContain('<link rel="canonical" href="https://maxp.online/lp/mg-agency" />');
      } finally {
        fs.rmSync(tmpDist, { recursive: true, force: true });
      }
    }, 30_000);
  });
});
