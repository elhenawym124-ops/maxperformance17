#!/usr/bin/env node
/**
 * Build-time SEO shells for the MaxP apex public routes.
 *
 * nginx serves one static shell for every apex path (maxp.online / www.maxp.online)
 * and the backend never sees that HTML, so a crawler that does not execute
 * JavaScript (WhatsApp/Facebook/Telegram link previews, most non-Google bots)
 * used to get the homepage tags for every URL. This script writes, for each
 * public route, a small `dist/<route>.seo.html` — a byte-copy of the built
 * index.html with <title>/description/og/twitter/canonical (and noindex where
 * the route asks for it) plus an sr-only heading/paragraph for text-only
 * crawlers. The SPA boots from it exactly like from index.html.
 *
 * nginx picks these up via `try_files $uri $uri.seo.html /index.html`
 * (nginx_configs/maxp.online.conf) — a missing file simply falls back to the SPA
 * shell, so shipping this script without the nginx rule (or the other way
 * round) is harmless.
 *
 * The route list is NOT duplicated here: it is read from
 * src/seo/public-routes.json — the same file the client module uses.
 *
 * Usage: node scripts/prerender-public-routes.mjs [distDir]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DEFAULT_DIST = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(ROOT, "dist");
const DEFAULT_DATA_FILE = path.join(ROOT, "src", "seo", "public-routes.json");
const DEFAULT_CATALOG_DIR = path.resolve(ROOT, "..", "backend", "catalog", "marketplace");
const DEFAULT_THEME_CATALOG_PATH = "/api/v1/public/themes/catalog";
const THEME_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/i;
const SUFFIX = ".seo.html";

const readJsonIfExists = (filePath) => {
  if (!fs.existsSync(filePath)) return null;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
};

/**
 * Builds SPA fallback SEO shells for active marketplace apps and bundles so nginx
 * keeps serving 200 without exposing them in sitemap.xml or indexable canonicals
 * while /marketplace* redirects unauthenticated visitors to /for-merchants.
 */
export const loadCatalogMarketplaceRoutes = (catalogDir = DEFAULT_CATALOG_DIR) => {
  const routes = [];
  const appsRaw = readJsonIfExists(path.join(catalogDir, "apps.json"));
  const apps = Array.isArray(appsRaw) ? appsRaw : Array.isArray(appsRaw?.apps) ? appsRaw.apps : [];

  for (const app of apps) {
    if (!app || app.isActive === false || app.isPublic === false) continue;
    const slug = typeof app.slug === "string" ? app.slug.trim() : "";
    const name = typeof app.name === "string" ? app.name.trim() : "";
    if (!slug || !name) continue;
    const description =
      (typeof app.description === "string" ? app.description.trim() : "") ||
      `${name} — متجر تطبيقات MaxP`;
    const title = `${name} | متجر تطبيقات MaxP`;

    routes.push({
      path: `/marketplace/${slug}`,
      title,
      description,
      canonicalPath: "/for-merchants",
      ogType: "product",
      noindex: true,
      sitemap: { include: false },
    });

    // Legacy alias /marketplace/apps/:slug shares the same non-indexed fallback shell.
    routes.push({
      path: `/marketplace/apps/${slug}`,
      title,
      description,
      canonicalPath: "/for-merchants",
      ogType: "product",
      noindex: true,
      sitemap: { include: false },
    });
  }

  const bundlesRaw = readJsonIfExists(path.join(catalogDir, "bundles.json"));
  const bundles = Array.isArray(bundlesRaw)
    ? bundlesRaw
    : Array.isArray(bundlesRaw?.bundles)
      ? bundlesRaw.bundles
      : [];

  for (const bundle of bundles) {
    if (!bundle || bundle.isActive === false) continue;
    const slug = typeof bundle.slug === "string" ? bundle.slug.trim() : "";
    const name = typeof bundle.name === "string" ? bundle.name.trim() : "";
    if (!slug || !name) continue;
    const description =
      (typeof bundle.description === "string" ? bundle.description.trim() : "") ||
      `${name} — باقات MaxP`;

    routes.push({
      path: `/marketplace/bundle/${slug}`,
      title: `${name} | باقات MaxP`,
      description,
      canonicalPath: "/for-merchants",
      ogType: "product",
      noindex: true,
      sitemap: { include: false },
    });
  }

  return routes;
};

const normalizeText = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * SEO routes for the public theme store detail pages (`/themes/<themeId>`).
 *
 * Built from the SAME live catalog the page renders
 * (`GET /api/v1/public/themes/catalog`) — no hand-maintained list, so a theme
 * published after this build is never silently dropped from the site: nginx
 * falls through to the backend shell, which resolves the catalog at request
 * time. Only identity-bearing, public, path-safe items become routes.
 */
export const buildThemeCatalogRoutes = (items) => {
  const routes = [];
  const seen = new Set();

  for (const item of Array.isArray(items) ? items : []) {
    if (!item || item.isActive === false || item.isPublic === false) continue;
    const themeId = normalizeText(item.themeId || item.slug);
    const name = normalizeText(item.name);
    if (!THEME_ID_PATTERN.test(themeId) || !name || seen.has(themeId)) continue;
    seen.add(themeId);

    const description =
      normalizeText(item.description) ||
      `${name} — قالب متجر جاهز على MaxP`;
    const image = normalizeText(item.preview?.imageUrl);

    routes.push({
      path: `/themes/${themeId}`,
      title: `${name} | قوالب متجر MaxP`,
      description,
      canonicalPath: `/themes/${themeId}`,
      ...(image ? { image } : {}),
      ogType: "product",
      sitemap: { include: false },
    });
  }

  return routes;
};

/** Fetches the public theme catalog at build time (same endpoint the page uses). */
export const loadThemeCatalog = async ({
  url,
  file,
  fetchImpl = globalThis.fetch,
  timeoutMs = 20_000,
} = {}) => {
  if (file) {
    const payload = JSON.parse(fs.readFileSync(file, "utf8"));
    const items = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload)
        ? payload
        : [];
    if (items.length === 0) {
      throw new Error(`catalog file has no themes: ${file}`);
    }
    return items;
  }
  if (typeof fetchImpl !== "function") {
    throw new Error("fetch is not available in this Node runtime");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, {
      headers: { accept: "application/json" },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`catalog responded HTTP ${response.status}`);
    }
    const payload = await response.json();
    const items = Array.isArray(payload?.data) ? payload.data : [];
    if (items.length === 0) {
      throw new Error("catalog returned no themes");
    }
    return items;
  } finally {
    clearTimeout(timer);
  }
};

const themeCatalogUrlFor = (origin) =>
  normalizeText(process.env.MAXP_THEMES_CATALOG_URL) ||
  `${origin}${DEFAULT_THEME_CATALOG_PATH}`;

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const upsertTitle = (html, title) =>
  html.replace(
    /<title>[^<]*<\/title>/i,
    `<title>${escapeHtml(title)}</title>`,
  );

const upsertMeta = (html, attr, key, value) => {
  if (!value) return html;
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `<meta[^>]+${attr}=["']${escapedKey}["'][^>]*>`,
    "i",
  );
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(value)}" />`;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : html.replace("</head>", `  ${tag}\n</head>`);
};

const upsertCanonical = (html, url) => {
  const tag = `<link rel="canonical" href="${escapeHtml(url)}" />`;
  const pattern = /<link[^>]+rel=["']canonical["'][^>]*>/i;
  return pattern.test(html)
    ? html.replace(pattern, tag)
    : html.replace("</head>", `  ${tag}\n</head>`);
};

// Text-only crawlers (and any scraper that ignores JS) see this instead of an
// empty <div id="root">; React replaces the node on mount. Same pattern the
// tenant storefronts already ship (storefrontHtmlController).
//
// index.html ships the homepage snippet inside #root, so the built shell is
// never empty: the route's own snippet must REPLACE that block, otherwise every
// prerendered route keeps the homepage <h1>/<p> (duplicate H1 on all routes).
const EMPTY_ROOT_RE = /<div id="root"\s*><\/div>/i;
const SR_ONLY_ROOT_RE =
  /<div id="root">\s*<div class="sr-only"[^>]*>[\s\S]*?<\/div>\s*<\/div>/i;

// True when the shell has a root we know how to fill (empty or snippet-only).
const hasInjectableRoot = (html) =>
  EMPTY_ROOT_RE.test(html) || SR_ONLY_ROOT_RE.test(html);

const injectSemanticSnippet = (html, title, description) => {
  const snippet =
    `<div class="sr-only" style="position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0" aria-hidden="true">` +
    `<h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div>`;
  if (EMPTY_ROOT_RE.test(html)) {
    return html.replace(
      EMPTY_ROOT_RE,
      `<div id="root">${snippet}</div>`,
    );
  }
  if (SR_ONLY_ROOT_RE.test(html)) {
    return html.replace(
      SR_ONLY_ROOT_RE,
      `<div id="root">${snippet}</div>`,
    );
  }
  return html;
};

export const prerenderPublicRoutes = async ({
  distDir = DEFAULT_DIST,
  dataFile = DEFAULT_DATA_FILE,
  catalogDir = DEFAULT_CATALOG_DIR,
  themeCatalog = null,
  themeCatalogUrl = null,
} = {}) => {
  if (!fs.existsSync(dataFile)) {
    console.error(`[prerender] ✗ route data missing: ${dataFile}`);
    process.exit(1);
  }

  const indexHtmlPath = path.join(distDir, "index.html");
  if (!fs.existsSync(indexHtmlPath)) {
    console.error(
      `[prerender] ✗ ${indexHtmlPath} not found — run the vite build first`,
    );
    process.exit(1);
  }

  const data = JSON.parse(fs.readFileSync(dataFile, "utf8"));
  const origin = String(data._origin || "").replace(/\/+$/, "");
  const staticRoutes = Array.isArray(data.routes) ? data.routes : [];
  const seenPaths = new Set(staticRoutes.map((route) => route.path));
  const catalogRoutes = loadCatalogMarketplaceRoutes(catalogDir).filter(
    (route) => !seenPaths.has(route.path),
  );

  // Theme detail pages: generated from the same public catalog the SPA renders.
  // `themeCatalog` is injectable for tests; production fetches the live endpoint.
  let themeCatalogItems = themeCatalog;
  if (!Array.isArray(themeCatalogItems)) {
    try {
      themeCatalogItems = await loadThemeCatalog({
        url: themeCatalogUrl || themeCatalogUrlFor(origin),
        file: normalizeText(process.env.MAXP_THEMES_CATALOG_FILE) || null,
      });
    } catch (error) {
      console.warn(
        `[prerender] ⚠ theme catalog unavailable (${error?.message || error}) — ` +
          "/themes/:id is served by the backend shell from the live catalog instead",
      );
      themeCatalogItems = [];
    }
  }
  const themeRoutes = buildThemeCatalogRoutes(themeCatalogItems).filter(
    (route) => !seenPaths.has(route.path),
  );

  const routes = [...staticRoutes, ...catalogRoutes, ...themeRoutes];
  const shell = fs.readFileSync(indexHtmlPath, "utf8");

  if (!hasInjectableRoot(shell)) {
    console.warn(
      "[prerender] ⚠ neither an empty <div id=\"root\"></div> nor the sr-only shell snippet was found in the built shell — semantic snippet skipped",
    );
  }

  let written = 0;
  const writtenPaths = [];

  for (const route of routes) {
    if (route.prerender === false) continue;
    if (!route.path || !route.title || !route.description) {
      console.warn(`[prerender] ⚠ skipping incomplete route: ${route.path}`);
      continue;
    }

    const canonicalPath = route.canonicalPath || route.path;
    const canonicalUrl =
      route.canonicalUrl ||
      `${origin}${canonicalPath === "/" ? "/" : canonicalPath}`;

    let html = shell;
    html = upsertTitle(html, route.title);
    html = upsertMeta(html, "name", "description", route.description);
    html = upsertMeta(html, "property", "og:title", route.title);
    html = upsertMeta(html, "property", "og:description", route.description);
    html = upsertMeta(html, "property", "og:url", canonicalUrl);
    html = upsertMeta(html, "name", "twitter:title", route.title);
    html = upsertMeta(html, "name", "twitter:description", route.description);
    html = upsertCanonical(html, canonicalUrl);

    if (route.image) {
      const imageUrl = route.image.startsWith("http")
        ? route.image
        : `${origin}${route.image.startsWith("/") ? "" : "/"}${route.image}`;
      html = upsertMeta(html, "property", "og:image", imageUrl);
      html = upsertMeta(html, "name", "twitter:image", imageUrl);
    }
    if (route.ogType) {
      html = upsertMeta(html, "property", "og:type", route.ogType);
    }
    if (route.twitterCard) {
      html = upsertMeta(html, "name", "twitter:card", route.twitterCard);
    }
    if (route.robots) {
      html = upsertMeta(html, "name", "robots", route.robots);
    } else if (route.noindex === true) {
      html = upsertMeta(html, "name", "robots", "noindex, follow");
    }

    html = injectSemanticSnippet(html, route.title, route.description);

    const outFile = path.join(
      distDir,
      `${String(route.path).replace(/^\/+/, "")}${SUFFIX}`,
    );
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, html, "utf8");
    written += 1;
    writtenPaths.push(outFile);
  }

  // sitemap.xml from the same data (aliases/auth/ad-only routes excluded)
  const sitemapRoutes = routes.filter(
    (route) => route.sitemap && route.sitemap.include !== false,
  );
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
  xml += '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
  for (const route of sitemapRoutes) {
    let loc =
      route.sitemap?.loc ||
      route.canonicalUrl ||
      `${origin}${route.path === "/" ? "/" : route.path}`;

    // Zero-redirect guard: apex course URLs 302 to company subdomain (قرار مختار 18-10).
    // Any course URL advertised in sitemap must use the canonical 200 destination.
    if (
      loc.startsWith(`${origin}/portal/course/`) ||
      loc.startsWith(`${origin}/academy/course/`)
    ) {
      loc = loc.replace(origin, "https://max-p.maxp.online");
    }

    xml += "  <url>\n";
    xml += `    <loc>${escapeHtml(loc)}</loc>\n`;
    if (route.sitemap.changefreq) {
      xml += `    <changefreq>${escapeHtml(route.sitemap.changefreq)}</changefreq>\n`;
    }
    if (route.sitemap.priority) {
      xml += `    <priority>${escapeHtml(route.sitemap.priority)}</priority>\n`;
    }
    xml += "  </url>\n";
  }
  xml += "</urlset>\n";
  const sitemapPath = path.join(distDir, "sitemap.xml");
  fs.writeFileSync(sitemapPath, xml, "utf8");

  console.log(
    `[prerender] ✓ ${written} SEO shell(s) + sitemap.xml (${sitemapRoutes.length} urls) written to ${distDir}`,
  );
  for (const file of writtenPaths) {
    console.log(`[prerender]   · ${path.relative(distDir, file)}`);
  }

  return { written, writtenPaths, sitemapCount: sitemapRoutes.length };
};

const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  prerenderPublicRoutes().catch((error) => {
    console.error("[prerender] ✗ failed:", error);
    process.exitCode = 1;
  });
}
