import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("Marketplace Detail SEO Prerender & Nginx 404 Guard", () => {
  const frontendRoot = path.resolve(__dirname, "../../..");
  const repoRoot = path.resolve(frontendRoot, "../..");
  const catalogDir = path.join(repoRoot, "apps/backend/catalog/marketplace");
  const indexTemplatePath = path.join(frontendRoot, "index.html");
  const scriptPath = path.join(frontendRoot, "scripts/prerender-public-routes.mjs");
  const nginxConfPath = path.join(repoRoot, "nginx_configs/maxp.online.conf");

  it("generates self-canonical .seo.html shells for all active public catalog apps and bundles", () => {
    const apps = JSON.parse(fs.readFileSync(path.join(catalogDir, "apps.json"), "utf8"));
    const bundles = JSON.parse(fs.readFileSync(path.join(catalogDir, "bundles.json"), "utf8"));
    const activePublicApps = apps.filter(
      (a: { isActive?: boolean; isPublic?: boolean; slug?: string }) =>
        a.isActive !== false && a.isPublic !== false && a.slug,
    );
    const activeBundles = bundles.filter(
      (b: { isActive?: boolean; slug?: string }) => b.isActive !== false && b.slug,
    );

    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-seo-dist-"));
    try {
      const indexHtml = fs.readFileSync(indexTemplatePath, "utf8");
      fs.writeFileSync(path.join(tmpDist, "index.html"), indexHtml, "utf8");

      const stdout = execFileSync(process.execPath, [scriptPath, tmpDist], {
        cwd: frontendRoot,
        encoding: "utf8",
      }).replace(/\\/g, "/");

      expect(stdout).toContain("marketplace/medical-system.seo.html");
      expect(stdout).toContain("marketplace/bundle/financial-pricing-suite.seo.html");

      for (const app of activePublicApps) {
        const shellPath = path.join(tmpDist, `marketplace/${app.slug}.seo.html`);
        expect(fs.existsSync(shellPath)).toBe(true);
      }
      for (const bundle of activeBundles) {
        const shellPath = path.join(tmpDist, `marketplace/bundle/${bundle.slug}.seo.html`);
        expect(fs.existsSync(shellPath)).toBe(true);
      }

      const medicalShell = fs.readFileSync(
        path.join(tmpDist, "marketplace/medical-system.seo.html"),
        "utf8",
      );
      expect(medicalShell).not.toBe(indexHtml);
      expect(medicalShell).toContain(
        '<link rel="canonical" href="https://maxp.online/marketplace/medical-system" />',
      );
      expect(medicalShell).toContain("<title>النظام الطبي | متجر تطبيقات MaxP</title>");
      expect(medicalShell).not.toContain(
        "<title>MaxP — منصة إدارة التواصل والتجارة الإلكترونية</title>",
      );

      const bundleShell = fs.readFileSync(
        path.join(tmpDist, "marketplace/bundle/financial-pricing-suite.seo.html"),
        "utf8",
      );
      expect(bundleShell).toContain(
        '<link rel="canonical" href="https://maxp.online/marketplace/bundle/financial-pricing-suite" />',
      );
      expect(bundleShell).toContain(
        "<title>حزمة التحليل والتسعير المالي | باقات MaxP</title>",
      );

      const aliasShell = fs.readFileSync(
        path.join(tmpDist, "marketplace/apps/medical-system.seo.html"),
        "utf8",
      );
      expect(aliasShell).toContain(
        '<link rel="canonical" href="https://maxp.online/marketplace/medical-system" />',
      );

      const marketplaceRootShell = fs.readFileSync(
        path.join(tmpDist, "marketplace.seo.html"),
        "utf8",
      );
      expect(marketplaceRootShell).toContain("متجر التطبيقات");

      const sitemap = fs.readFileSync(path.join(tmpDist, "sitemap.xml"), "utf8");
      expect(sitemap).toContain("https://maxp.online/marketplace/medical-system");
      expect(sitemap).toContain(
        "https://maxp.online/marketplace/bundle/financial-pricing-suite",
      );
      expect(sitemap).not.toContain("https://maxp.online/marketplace/apps/medical-system");
    } finally {
      fs.rmSync(tmpDist, { recursive: true, force: true });
    }
  }, 30_000);

  it("removes /marketplace wildcard from nginx $spa_allowed while keeping explicit sub-pages", () => {
    const conf = fs.readFileSync(nginxConfPath, "utf8");
    const mapMatch = conf.match(/map \$uri \$spa_allowed \{([\s\S]*?)\}/);
    expect(mapMatch).not.toBeNull();
    const mapBody = mapMatch?.[1] || "";

    expect(mapBody).not.toMatch(/\|marketplace\|/);
    expect(mapBody).toContain("|marketplace-hub|");
    expect(mapBody).toContain("~^/marketplace/?$ 1;");
    expect(mapBody).toContain(
      "~^/marketplace/(agents|bundles|compare|downloads|history|logs|themes|v2|wallet|project-break-even-calculator)/?$ 1;",
    );
  });
});
