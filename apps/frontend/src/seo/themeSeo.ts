/**
 * SEO for the public theme store on the MaxP apex domain (`/themes` and
 * `/themes/:themeId`).
 *
 * The theme store is data-driven: titles/descriptions/canonical URLs are built
 * from the SAME public catalog the page renders
 * (`GET /api/v1/public/themes/catalog`), never from a hand-maintained list, so
 * publishing a theme cannot leave a stale meta entry behind. scripts/
 * prerender-public-routes.mjs and the backend shell fallback mirror these
 * helpers for the raw HTML (non-JS crawlers); the strings live here once for
 * the client.
 */

export const THEME_STORE_PATH = "/themes";
export const THEME_STORE_TITLE =
  "قوالب متجر جاهزة، عربية أولاً وسريعة | MaxP Themes";
export const THEME_STORE_DESCRIPTION =
  "اختر التصميم الذي يناسب نشاطك، عاينه، وابدأ البيع — قوالب متجر عربية أولاً وسريعة من MaxP، وكل قالب يخضع لفحص الجودة والأداء قبل النشر.";
export const THEME_NOT_FOUND_TITLE = "القالب غير موجود | MaxP";

export interface ThemeSeoSource {
  themeId: string;
  name: string;
  description?: string | null;
  preview?: { imageUrl?: string | null } | null;
}

export interface ThemeSeo {
  title: string;
  description: string;
  canonicalPath: string;
  image?: string;
  ogType: "product";
}

const normalizeText = (value: unknown): string =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** `/themes/<encoded id>` — the themeId is the route param (PublicThemeDetails). */
export function buildThemePath(themeId: string): string {
  const id = normalizeText(themeId);
  return id ? `${THEME_STORE_PATH}/${encodeURIComponent(id)}` : THEME_STORE_PATH;
}

/**
 * Per-theme meta from real catalog fields only (name + description + preview).
 * Returns null when the item carries no usable identity, so callers can fall
 * back to the not-found meta instead of emitting an empty title.
 */
export function buildThemeSeo(theme: ThemeSeoSource): ThemeSeo | null {
  if (!theme) return null;
  const themeId = normalizeText(theme.themeId);
  const name = normalizeText(theme.name);
  if (!themeId || !name) return null;

  const description =
    normalizeText(theme.description) || `${name} — قالب متجر جاهز على MaxP`;
  const image = normalizeText(theme.preview?.imageUrl) || undefined;

  return {
    title: `${name} | قوالب متجر MaxP`,
    description,
    canonicalPath: buildThemePath(themeId),
    ...(image ? { image } : {}),
    ogType: "product",
  };
}
