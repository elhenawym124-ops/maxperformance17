import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import routeSeoData from "../public-routes.json";
import {
  buildThemePath,
  buildThemeSeo,
  THEME_STORE_DESCRIPTION,
  THEME_STORE_TITLE,
} from "../themeSeo";

const requireCjs = createRequire(import.meta.url);
const frontendRoot = path.resolve(__dirname, "../../..");
const repoRoot = path.resolve(frontendRoot, "../..");
const indexTemplatePath = path.join(frontendRoot, "index.html");
const nginxConfPath = path.join(repoRoot, "nginx_configs/maxp.online.conf");
const backendSeoPath = path.join(repoRoot, "apps/backend/services/publicThemePageSeo.js");
const backendControllerPath = path.join(
  repoRoot,
  "apps/backend/controller/publicThemePageController.js",
);
const catalogServicePath = path.join(
  repoRoot,
  "apps/backend/services/storefrontThemeCatalogService.js",
);
const prereleaseScriptPath = path.join(
  frontendRoot,
  "scripts/prerender-public-routes.mjs",
);

// The backend shell renderer resolves index.html through the same env hook the
// storefront shell uses; must be set before the controller module is required.
process.env.STOREFRONT_INDEX_HTML = indexTemplatePath;

/** Real catalog rows (trimmed to the fields the pages read). */
const THEME_FIXTURE = [
  {
    themeId: "khemet-luxe-eg",
    slug: "khemet-luxe-eg",
    name: "KHEMET LUXE",
    description:
      "قالب أحذية حريمي فاخر موجّه للسوق المصري، بطابع تحريري وصور أكبر ومسارات شراء أنيقة من غير زحمة الكروت التجارية المعتادة.",
    isActive: true,
    isPublic: true,
    preview: { imageUrl: "/assets/themes/khemet-luxe-eg/hero.webp" },
  },
  {
    themeId: "menswear-lumiere",
    slug: "menswear-lumiere",
    name: "Atelier Homme — أزياء رجالي",
    description:
      "قالب أزياء رجالي تحريري: هيرو عريض، مساحات بيضاء، شبكة منتجات هادية، ولوك بوك.",
    isActive: true,
    isPublic: true,
    preview: { imageUrl: "/assets/themes/menswear-lumiere/preview.png" },
  },
  {
    themeId: "no-preview-theme",
    slug: "no-preview-theme",
    name: "No Preview Theme",
    description: "",
    isActive: true,
    isPublic: true,
    preview: {},
  },
  {
    themeId: "hidden-theme",
    slug: "hidden-theme",
    name: "Hidden Theme",
    description: "must never be prerendered",
    isActive: false,
    isPublic: false,
    preview: {},
  },
  {
    themeId: "../etc/passwd",
    slug: "../etc/passwd",
    name: "Traversal",
    description: "path-unsafe id",
    isActive: true,
    isPublic: true,
    preview: {},
  },
];

const PUBLIC_THEMES = THEME_FIXTURE.filter(
  (theme) =>
    theme.isActive !== false &&
    theme.isPublic !== false &&
    /^[a-z0-9][a-z0-9-]*$/i.test(theme.themeId),
);

const normalize = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

describe("theme store SEO — per-theme meta from the public catalog", () => {
  it("builds a distinct, catalog-derived title/description/canonical for every theme", () => {
    for (const theme of PUBLIC_THEMES) {
      const seo = buildThemeSeo(theme);
      expect(seo, theme.themeId).not.toBeNull();
      expect(seo?.title).toBe(`${theme.name} | قوالب متجر MaxP`);
      expect(seo?.title).toContain(theme.name);
      expect(seo?.description).toBe(
        normalize(theme.description) || `${theme.name} — قالب متجر جاهز على MaxP`,
      );
      expect(seo?.canonicalPath).toBe(`/themes/${theme.themeId}`);
      expect(seo?.canonicalPath).not.toBe("/");
      expect(seo?.ogType).toBe("product");
    }

    const khemet = buildThemeSeo(THEME_FIXTURE[0]);
    expect(khemet?.image).toBe("/assets/themes/khemet-luxe-eg/hero.webp");

    const noPreview = buildThemeSeo(THEME_FIXTURE[2]);
    expect(noPreview?.image).toBeUndefined();
    expect(noPreview?.description).toBe(
      "No Preview Theme — قالب متجر جاهز على MaxP",
    );
  });

  it("refuses identity-less rows instead of emitting an empty title", () => {
    expect(buildThemeSeo(null as never)).toBeNull();
    expect(buildThemeSeo({ themeId: "", name: "x" })).toBeNull();
    expect(buildThemeSeo({ themeId: "x", name: "  " })).toBeNull();
  });

  it("encodes the themeId into the canonical path", () => {
    expect(buildThemePath("khemet-luxe-eg")).toBe("/themes/khemet-luxe-eg");
    expect(buildThemePath("a b")).toBe("/themes/a%20b");
    expect(buildThemePath("")).toBe("/themes");
  });

  it("registers /themes as a prerendered, indexable public route distinct from the homepage", () => {
    const routes = routeSeoData.routes as Array<Record<string, unknown>>;
    const home = routes.find((route) => route.path === "/");
    const themes = routes.find((route) => route.path === "/themes");
    expect(themes).toBeTruthy();
    expect(themes?.prerender).not.toBe(false);
    expect(themes?.title).not.toBe(home?.title);
    expect(themes?.description).not.toBe(home?.description);
    expect(themes?.sitemap).toEqual({
      include: true,
      changefreq: "weekly",
      priority: "0.8",
    });
  });
});

describe("prerender-public-routes — theme shells from the catalog", () => {
  const runPrerender = (
    distDir: string,
    env: Record<string, string> = {},
  ): string =>
    (() => {
      const result = spawnSync(
        process.execPath,
        [prereleaseScriptPath, distDir],
        {
          cwd: frontendRoot,
          encoding: "utf8",
          env: { ...process.env, ...env },
        },
      );
      if (result.status !== 0) {
        throw new Error(
          `prerender exited ${result.status}: ${result.stderr || result.stdout}`,
        );
      }
      return `${result.stdout || ""}${result.stderr || ""}`
        .split(path.sep)
        .join("/");
    })();

  const writeDist = (distDir: string) =>
    fs.writeFileSync(
      path.join(distDir, "index.html"),
      fs.readFileSync(indexTemplatePath, "utf8"),
      "utf8",
    );

  it("writes one shell per public theme plus the store listing, skips hidden/unsafe ids, and keeps details out of the sitemap", () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-themes-seo-"));
    const tmpCatalog = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-themes-catalog-"));
    try {
      writeDist(tmpDist);
      const catalogFile = path.join(tmpCatalog, "catalog.json");
      fs.writeFileSync(
        catalogFile,
        JSON.stringify({
          success: true,
          data: [...THEME_FIXTURE, { ...THEME_FIXTURE[0], name: "Duplicate row" }],
        }),
        "utf8",
      );

      const stdout = runPrerender(tmpDist, {
        MAXP_THEMES_CATALOG_FILE: catalogFile,
        MAXP_THEMES_CATALOG_URL: "http://127.0.0.1:9/never",
      });

      for (const theme of PUBLIC_THEMES) {
        expect(stdout).toContain(`themes/${theme.themeId}.seo.html`);
      }

      const listingShell = fs.readFileSync(
        path.join(tmpDist, "themes.seo.html"),
        "utf8",
      );
      expect(listingShell).toContain(`<title>${THEME_STORE_TITLE}</title>`);
      expect(listingShell).toContain(
        '<link rel="canonical" href="https://maxp.online/themes" />',
      );
      expect(listingShell).not.toContain(
        "<title>MaxP — منصة إدارة التواصل والتجارة الإلكترونية</title>",
      );

      for (const theme of PUBLIC_THEMES) {
        const shellPath = path.join(tmpDist, `themes/${theme.themeId}.seo.html`);
        expect(fs.existsSync(shellPath), theme.themeId).toBe(true);
        const shell = fs.readFileSync(shellPath, "utf8");
        expect(shell).toContain(`<title>${theme.name} | قوالب متجر MaxP</title>`);
        expect(shell).toContain(
          `<link rel="canonical" href="https://maxp.online/themes/${theme.themeId}" />`,
        );
        expect(shell).toContain(
          `<meta property="og:url" content="https://maxp.online/themes/${theme.themeId}" />`,
        );
        expect(shell).toContain(`<h1>${theme.name} | قوالب متجر MaxP</h1>`);
        expect(shell).not.toContain(
          "<title>MaxP — منصة إدارة التواصل والتجارة الإلكترونية</title>",
        );
      }

      const menswearShell = fs.readFileSync(
        path.join(tmpDist, "themes/menswear-lumiere.seo.html"),
        "utf8",
      );
      expect(menswearShell).toContain(
        `<meta name="description" content="${THEME_FIXTURE[1].description}" />`,
      );

      const imageShell = fs.readFileSync(
        path.join(tmpDist, "themes/khemet-luxe-eg.seo.html"),
        "utf8",
      );
      expect(imageShell).toContain(
        '<meta property="og:image" content="https://maxp.online/assets/themes/khemet-luxe-eg/hero.webp" />',
      );

      expect(fs.existsSync(path.join(tmpDist, "themes/nope-xyz.seo.html"))).toBe(
        false,
      );
      expect(
        fs.existsSync(path.join(tmpDist, "themes/hidden-theme.seo.html")),
      ).toBe(false);
      expect(fs.existsSync(path.join(tmpDist, "themes/etc"))).toBe(false);

      const sitemap = fs.readFileSync(path.join(tmpDist, "sitemap.xml"), "utf8");
      expect(sitemap).toContain("<loc>https://maxp.online/themes</loc>");
      expect(sitemap).not.toContain("https://maxp.online/themes/khemet-luxe-eg");
    } finally {
      fs.rmSync(tmpDist, { recursive: true, force: true });
      fs.rmSync(tmpCatalog, { recursive: true, force: true });
    }
  }, 60_000);

  it("still ships the store listing when the catalog endpoint is unreachable", () => {
    const tmpDist = fs.mkdtempSync(path.join(os.tmpdir(), "maxp-themes-seo-"));
    try {
      writeDist(tmpDist);
      const stdout = runPrerender(tmpDist, {
        MAXP_THEMES_CATALOG_FILE: "",
        MAXP_THEMES_CATALOG_URL: "http://127.0.0.1:9/never",
      });
      expect(stdout).toContain("theme catalog unavailable");
      expect(fs.existsSync(path.join(tmpDist, "themes.seo.html"))).toBe(true);
      expect(fs.existsSync(path.join(tmpDist, "themes"))).toBe(false);
    } finally {
      fs.rmSync(tmpDist, { recursive: true, force: true });
    }
  }, 60_000);
});

describe("theme store SEO — backend shell agrees with the client", () => {
  const backendSeo = requireCjs(backendSeoPath) as {
    buildThemePageSeo: (theme: unknown, options?: { origin?: string }) => {
      title: string;
      description: string;
      canonicalUrl: string | null;
      noindex: boolean;
    } | null;
    buildThemeStoreSeo: () => { title: string; description: string; canonicalUrl: string };
    buildThemeNotFoundSeo: () => { noindex: boolean; canonicalUrl: string | null };
    injectThemeShellSeo: (
      html: string,
      seo: Record<string, unknown>,
    ) => string;
  };

  it("keeps the listing meta identical to public-routes.json", () => {
    const entry = (routeSeoData.routes as Array<Record<string, unknown>>).find(
      (route) => route.path === "/themes",
    );
    const store = backendSeo.buildThemeStoreSeo();
    expect(store.title).toBe(entry?.title);
    expect(store.description).toBe(entry?.description);
    expect(store.canonicalUrl).toBe("https://maxp.online/themes");
  });

  it("builds the same per-theme title/description/canonical as the client helper", () => {
    for (const theme of PUBLIC_THEMES) {
      const client = buildThemeSeo(theme);
      const server = backendSeo.buildThemePageSeo(theme);
      expect(server).not.toBeNull();
      expect(server?.title).toBe(client?.title);
      expect(server?.description).toBe(client?.description);
      expect(server?.canonicalUrl).toBe(
        `https://maxp.online${client?.canonicalPath}`,
      );
      expect(server?.noindex).toBe(false);
    }
  });

  it("injects theme meta into the raw shell and strips canonical for a 404", () => {
    const indexHtml = fs.readFileSync(indexTemplatePath, "utf8");
    const known = backendSeo.injectThemeShellSeo(
      indexHtml,
      backendSeo.buildThemePageSeo(THEME_FIXTURE[0]) as unknown as Record<
        string,
        unknown
      >,
    );
    expect(known).toContain("<title>KHEMET LUXE | قوالب متجر MaxP</title>");
    expect(known).toContain(
      '<link rel="canonical" href="https://maxp.online/themes/khemet-luxe-eg" />',
    );
    expect(known).toContain("<h1>KHEMET LUXE</h1>");
    expect(known).not.toContain(
      "<title>MaxP — منصة إدارة التواصل والتجارة الإلكترونية</title>",
    );

    const missing = backendSeo.injectThemeShellSeo(
      indexHtml,
      backendSeo.buildThemeNotFoundSeo() as unknown as Record<string, unknown>,
    );
    expect(missing).toContain("<title>القالب غير موجود | MaxP</title>");
    expect(missing).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(missing).not.toContain('rel="canonical"');
  });
});

describe("theme store SEO — backend controller answers a real 404", () => {
  const catalogService = requireCjs(catalogServicePath) as {
    storefrontThemeCatalogService: {
      getCompanyCatalog: (options: unknown) => Promise<unknown>;
    };
  };
  catalogService.storefrontThemeCatalogService.getCompanyCatalog = async () =>
    THEME_FIXTURE;

  const controller = requireCjs(backendControllerPath) as {
    renderThemeDetails: (
      req: Record<string, unknown>,
      res: Record<string, unknown>,
      next: (error?: unknown) => void,
    ) => Promise<unknown>;
    renderThemeStore: (
      req: Record<string, unknown>,
      res: Record<string, unknown>,
      next: (error?: unknown) => void,
    ) => Promise<unknown>;
  };

  const makeRes = () => {
    const headers: Record<string, string> = {};
    let statusCode = 200;
    let body = "";
    const res = {
      set(name: string, value: string) {
        headers[name] = value;
        return res;
      },
      status(code: number) {
        statusCode = code;
        return res;
      },
      send(payload: string) {
        body = payload;
        return res;
      },
      snapshot: () => ({ statusCode, body, headers }),
    };
    return res;
  };

  const makeReq = (themeId: string, host = "maxp.online") => ({
    params: { themeId },
    headers: { accept: "text/html" },
    get: (name: string) => (name.toLowerCase() === "host" ? host : undefined),
  });

  it("renders the theme's own meta for a catalog id", async () => {
    const res = makeRes();
    let nextCalled = false;
    await controller.renderThemeDetails(
      makeReq("khemet-luxe-eg") as never,
      res as never,
      () => {
        nextCalled = true;
      },
    );
    const { statusCode, body } = res.snapshot();
    expect(nextCalled).toBe(false);
    expect(statusCode).toBe(200);
    expect(body).toContain("<title>KHEMET LUXE | قوالب متجر MaxP</title>");
    expect(body).toContain(
      '<link rel="canonical" href="https://maxp.online/themes/khemet-luxe-eg" />',
    );
    expect(body).toContain('<meta property="og:type" content="product" />');
  });

  it("returns 404 + noindex for a themeId that is not in the catalog", async () => {
    const res = makeRes();
    await controller.renderThemeDetails(
      makeReq("nope-xyz") as never,
      res as never,
      () => undefined,
    );
    const { statusCode, body, headers } = res.snapshot();
    expect(statusCode).toBe(404);
    expect(body).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(body).not.toContain('rel="canonical"');
    expect(headers["Cache-Control"]).toBe("no-store");
  });

  it("leaves tenant hosts alone (next) and serves the listing meta on the apex", async () => {
    let tenantNext = false;
    await controller.renderThemeDetails(
      makeReq("khemet-luxe-eg", "swan.maxp.online") as never,
      makeRes() as never,
      () => {
        tenantNext = true;
      },
    );
    expect(tenantNext).toBe(true);

    const res = makeRes();
    await controller.renderThemeStore(makeReq("", "maxp.online") as never, res as never, () =>
      undefined,
    );
    const { statusCode, body } = res.snapshot();
    expect(statusCode).toBe(200);
    expect(body).toContain(`<title>${THEME_STORE_TITLE}</title>`);
    expect(body).toContain(`<meta name="description" content="${THEME_STORE_DESCRIPTION}" />`);
  });
});

describe("theme store SEO — nginx routing", () => {
  const conf = fs.readFileSync(nginxConfPath, "utf8");

  it("no longer lets any /themes/* path fall back to the SPA shell", () => {
    const mapMatch = conf.match(/map \$uri \$spa_allowed \{([\s\S]*?)\n\}/);
    expect(mapMatch).not.toBeNull();
    const mapBody = mapMatch?.[1] || "";
    expect(mapBody).toContain("~^/themes/?$ 1;");
    expect(mapBody).not.toContain("~^/themes(/|$) 1;");
  });

  it("serves prerendered theme shells and falls back to the live catalog shell", () => {
    expect(conf).toContain("location ~ ^/themes(?:/[^/]+)?/?$ {");
    expect(conf).toContain("try_files $uri $uri.seo.html @themes_page;");
    expect(conf).toContain("location @themes_page {");
    expect(conf).toContain("proxy_pass http://maxp_backend;");
    expect(conf).toContain("rewrite ^(/themes(?:/[^/]+)?)/$ $1 permanent;");
  });

  it("registers the backend fallback before the catch-all HTML pipeline", () => {
    const serverSource = fs.readFileSync(
      path.join(repoRoot, "apps/backend/server.js"),
      "utf8",
    );
    const themesRoute = serverSource.indexOf('app.get("/themes"');
    const catchAllMatch = serverSource.match(/app\.get\(\s*"\*"\s*,/);
    expect(themesRoute).toBeGreaterThan(-1);
    expect(catchAllMatch?.index ?? -1).toBeGreaterThan(-1);
    expect(themesRoute).toBeLessThan(catchAllMatch?.index ?? Number.MAX_SAFE_INTEGER);
  });
});
