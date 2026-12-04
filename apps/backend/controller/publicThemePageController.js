'use strict';

/**
 * Server-rendered SEO shell for the public theme store (`/themes`,
 * `/themes/:themeId`) on the MaxP apex domain.
 *
 * Nginx serves the build-time `.seo.html` shells first (see
 * apps/frontend/scripts/prerender-public-routes.mjs). This controller is the
 * fallback for the cases a build snapshot cannot cover:
 *   - a theme published after the last frontend build (no shell on disk yet);
 *   - an unknown/mistyped themeId, which must answer a real 404 instead of
 *     200 + homepage meta.
 * Metadata is resolved from the SAME public catalog the SPA renders
 * (storefrontThemeCatalogService → GET /api/v1/public/themes/catalog).
 */

const { loadIndexHtml } = require('./storefrontHtmlController');
const { storefrontThemeCatalogService } = require('../services/storefrontThemeCatalogService');
const {
  buildThemeNotFoundSeo,
  buildThemePageSeo,
  buildThemeStoreSeo,
  injectThemeShellSeo,
} = require('../services/publicThemePageSeo');

const APEX_HOSTS = new Set(['maxp.online', 'www.maxp.online']);
const CATALOG_TTL_MS = 60 * 1000;

let catalogCache = { at: 0, items: [] };
let catalogInFlight = null;

const requestHost = (req) =>
  String(req.get('host') || '')
    .toLowerCase()
    .split(':')[0];

const isApexRequest = (req) => APEX_HOSTS.has(requestHost(req));

/** Only navigations get the HTML shell; XHR/JSON callers fall through. */
const wantsHtml = (req) => {
  const accept = String(req.headers.accept || '').toLowerCase();
  return !accept || accept.includes('text/html') || accept.includes('*/*');
};

const loadPublicCatalog = async () => {
  const now = Date.now();
  if (catalogCache.items.length > 0 && now - catalogCache.at < CATALOG_TTL_MS) {
    return catalogCache.items;
  }
  if (!catalogInFlight) {
    catalogInFlight = Promise.resolve()
      .then(() =>
        storefrontThemeCatalogService.getCompanyCatalog({
          companyId: '',
          currentThemeId: '',
          includeUnavailable: false,
        }),
      )
      .then((items) => {
        const list = Array.isArray(items) ? items : [];
        if (list.length > 0) {
          catalogCache = { at: Date.now(), items: list };
        }
        return list;
      })
      .finally(() => {
        catalogInFlight = null;
      });
  }
  return catalogInFlight;
};

const sendShell = async (res, seo, { status = 200, cache = true } = {}) => {
  const indexHtml = await loadIndexHtml();
  const html = seo ? injectThemeShellSeo(indexHtml, seo) : indexHtml;

  res.set('Content-Type', 'text/html; charset=utf-8');
  res.set('X-Theme-Shell', seo ? 'MISS' : 'FALLBACK');
  if (status === 200 && cache) {
    res.set(
      'Cache-Control',
      'public, max-age=0, must-revalidate, s-maxage=60, stale-while-revalidate=86400',
    );
  } else {
    res.set('Cache-Control', 'no-store');
  }
  return res.status(status).send(html);
};

exports.renderThemeStore = async (req, res, next) => {
  if (!isApexRequest(req) || !wantsHtml(req)) return next();
  try {
    return await sendShell(res, buildThemeStoreSeo());
  } catch (error) {
    return next(error);
  }
};

exports.renderThemeDetails = async (req, res, next) => {
  if (!isApexRequest(req) || !wantsHtml(req)) return next();

  const raw = String(req.params?.themeId || '').trim();
  let themeId = raw;
  try {
    themeId = decodeURIComponent(raw);
  } catch {
    // keep the raw segment
  }
  if (!themeId) return next();

  try {
    const items = await loadPublicCatalog();
    const theme = items.find(
      (item) => item && (item.themeId === themeId || item.slug === themeId),
    );
    if (!theme) {
      return await sendShell(res, buildThemeNotFoundSeo(), { status: 404, cache: false });
    }
    const seo = buildThemePageSeo(theme);
    if (!seo) {
      return await sendShell(res, buildThemeNotFoundSeo(), { status: 404, cache: false });
    }
    return await sendShell(res, seo);
  } catch (error) {
    // The SPA still boots and renders its own state; never hard-fail a public
    // page because the catalog hiccuped while building meta tags.
    console.error('[THEMES-HTML] catalog lookup failed:', error?.message || error);
    try {
      return await sendShell(res, null, { status: 200, cache: false });
    } catch (shellError) {
      return next(shellError);
    }
  }
};
